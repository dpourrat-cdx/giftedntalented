// Nova Quest anonymous guest API contract, /api/v2/nova (US02, epic #165).
//
// Strict request and response schemas shared by the server and contract
// tests. Requests never carry a child identifier, client total, verdict or
// answer key. Responses expose answers only by phase: never in an unanswered
// question, the chosen slot's feedback after acceptance, and remaining
// solutions only on a terminal timeout. A signed receipt is practice state,
// not authentication or cross-device first-answer enforcement.
import { z } from "zod";

export const NOVA_PROTOCOL = "nova-guest-2" as const;
export const NOVA_BASE_PATH = "/api/v2/nova" as const;
export const NOVA_MAX_BODY_BYTES = 128 * 1024;

export const NOVA_SKILLS = [
  "Verbal", "Math", "Nonverbal", "Spatial", "Patterns", "Analogies", "Categories", "Logic",
] as const;
export const NOVA_CHALLENGES = ["standard", "advanced", "gifted-challenge"] as const;
/** Known locale codes. `/ready` reports which ones the active release enables. */
export const NOVA_LOCALES = ["en", "fr", "es"] as const;
/** Defaults for starts without chapterSize and the only lengths for legacy imports. */
export const NOVA_QUESTION_COUNT = { quick: 8, full: 64 } as const;
const fullTotals = [32, NOVA_QUESTION_COUNT.full] as const;
const runTotals = [NOVA_QUESTION_COUNT.quick, ...fullTotals] as const;
const runTotal = z.literal(runTotals);
export const NOVA_TIMED_FULL_MS = 1_920_000;
export const NOVA_MAX_FAMILY_HINTS = 336;

/** Versioned world map. Must equal the public `shelves.js` order (tested). */
export const NOVA_WORLD_MAP_VERSION = "worlds-2026-12" as const;
export const NOVA_WORLDS_BY_GRADE: Readonly<Record<number, readonly string[]>> = Object.freeze({
  1: ["enchanted-forest", "dinosaur-island", "runaway-sock", "pancake-mountain", "moon-under-my-bed"],
  2: ["underwater-kingdom", "pirate-treasure", "snow-globe-express", "desk-drawer-grand-prix", "midnight-mammoth"],
  3: ["space-mission", "egyptian-pyramid", "sky-buffalo", "fold-mountain", "monster-hotel"],
  4: ["dragon-academy", "lost-civilization", "eleven-minute-final", "sunday-vanishing", "glassback-whale"],
  5: ["time-machine", "cyber-city", "missing-reel", "signal-under-ice", "two-skies"],
});
export function novaGradeForWorld(worldId: string): number | undefined {
  const entry = Object.entries(NOVA_WORLDS_BY_GRADE).find(([, worlds]) => worlds.includes(worldId));
  return entry ? Number(entry[0]) : undefined;
}

/** Historical editions accepted by /resume-legacy only. Never a new-run source. */
export const NOVA_LEGACY_EDITIONS = Object.freeze([
  { releaseId: "practice-2026-12-v2", digest: "cdf034dba2d7225fd35f80aa7426ac0b5c0d6e67e80b8c729ef2b986908aa36d", scopes: "guest-and-sibling" },
  { releaseId: "family-2026-12", digest: "fb04676ff0ac7e838eae08ed16c3f25ffa7bab1eef89c4cf597804df38bede1a", scopes: "original-guest-only" },
] as const);

// ---------- primitives ----------

const hex64 = z.string().regex(/^[a-f0-9]{64}$/);
export const novaRequestId = z.uuid();
export const novaRunId = z.uuid();
export const novaItemId = z.string().regex(/^nq-[a-zA-Z0-9-]{1,73}$/);
export const novaChoiceId = z.enum(["c01", "c02", "c03", "c04"]);
export const novaRevision = z.number().int().min(1).max(1_000_000);
export const novaFamilyId = z.string().regex(/^[a-z0-9][a-z0-9-]{0,79}$/);
export const novaSlot = z.number().int().min(0).max(NOVA_QUESTION_COUNT.full - 1);
export const novaSkill = z.enum(NOVA_SKILLS);
export const novaChallenge = z.enum(NOVA_CHALLENGES);
export const novaLocale = z.enum(NOVA_LOCALES);
export const novaGrade = z.number().int().min(1).max(5);
/** Compact JWS (header.payload.signature), opaque to the client. */
export const novaReceipt = z.string().max(8192).regex(/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/);
export const novaRelease = z.strictObject({
  releaseId: z.string().regex(/^[a-z0-9][a-z0-9.-]{2,63}$/),
  digest: hex64,
});
const protocol = z.literal(NOVA_PROTOCOL);
const choiceIdList = z.array(novaChoiceId).length(4)
  .refine(ids => new Set(ids).size === 4, "choice IDs must be distinct");

// ---------- setup ----------

const legacySetup = z.strictObject({
  grade: novaGrade,
  mode: z.enum(["quick", "full"]),
  challenge: novaChallenge,
  worldId: z.string().regex(/^[a-z0-9-]{1,40}$/).nullable(),
  timed: z.boolean(),
}).superRefine((setup, ctx) => {
  if (setup.mode === "quick") {
    if (setup.worldId !== null) ctx.addIssue({ code: "custom", path: ["worldId"], message: "Quick Practice has no world" });
    if (setup.timed) ctx.addIssue({ code: "custom", path: ["timed"], message: "Quick Practice is untimed" });
    return;
  }
  if (setup.worldId === null || novaGradeForWorld(setup.worldId) !== setup.grade) {
    ctx.addIssue({ code: "custom", path: ["worldId"], message: "world does not belong to this grade" });
  }
});
export const novaSetup = legacySetup.safeExtend({
  focus: novaSkill.describe("Quick only: eight distinct questions in this skill. Omit for mixed practice.").optional(),
}).refine(s => s.focus === undefined || s.mode === "quick", {
  path: ["focus"], message: "Focus requires Quick Practice",
}).meta({ not: { required: ["focus"], properties: { mode: { enum: ["full"] } } } });
export type NovaSetup = z.infer<typeof novaSetup>;

export function novaSkillAt(total: number, slot: number, focus?: NovaSetup["focus"]) {
  if (slot >= total) return undefined;
  return focus ?? NOVA_SKILLS[Math.floor(slot * NOVA_SKILLS.length / total)];
}

export function novaLayout(total: number, focus?: NovaSetup["focus"]) {
  const skills = focus === undefined ? NOVA_SKILLS : [focus];
  return skills.map(skill => ({ skill, count: total / skills.length }));
}

export function validNovaTotal(mode: NovaSetup["mode"], total: number) {
  const allowed: readonly number[] = mode === "quick" ? [NOVA_QUESTION_COUNT.quick] : fullTotals;
  return allowed.includes(total);
}

const familyHints = z.array(novaFamilyId).max(NOVA_MAX_FAMILY_HINTS)
  .refine(ids => new Set(ids).size === ids.length, "hints must be unique");

// ---------- requests ----------

export const novaStartRunRequest = z.strictObject({
  protocol,
  requestId: novaRequestId,
  runId: novaRunId,
  release: novaRelease,
  setup: novaSetup,
  chapterSize: z.literal(4).describe("Timed Full only: four questions per skill (32 total). Omit for legacy 64-question Full or untimed 8-question Quick.").optional(),
  /** Oldest first; affect freshness only, never grade, item, revision or key. */
  hints: z.strictObject({ quick: familyHints, full: familyHints }).partial().optional(),
}).refine(body => body.chapterSize === undefined || (body.setup.mode === "full" && body.setup.timed), {
  path: ["chapterSize"], message: "chapterSize requires a timed Full Adventure",
}).meta({
  // OpenAPI 3.0 cannot infer the cross-field refinement above.
  not: { required: ["chapterSize"], properties: { setup: { anyOf: [
    { properties: { mode: { enum: ["quick"] } } },
    { properties: { timed: { enum: [false] } } },
  ] } } },
});
export type NovaChapterSize = z.infer<typeof novaStartRunRequest>["chapterSize"];

export const novaAnswerRequest = z.strictObject({
  protocol,
  requestId: novaRequestId,
  runId: novaRunId,
  receipt: novaReceipt,
  slot: novaSlot,
  itemId: novaItemId,
  revision: novaRevision,
  choiceId: novaChoiceId,
});

export const novaResumeRequest = z.strictObject({ protocol, requestId: novaRequestId, receipt: novaReceipt });
export const novaTimeoutRequest = z.strictObject({ protocol, requestId: novaRequestId, receipt: novaReceipt });

const legacyRow = z.tuple([novaItemId, novaChoiceId, novaChoiceId, novaChoiceId, novaChoiceId])
  .refine(([, ...ids]) => new Set(ids).size === 4, "choice order must be a permutation");

export const novaLegacyResumeRequest = z.strictObject({
  protocol,
  requestId: novaRequestId,
  runId: novaRunId,
  legacy: novaRelease,
  setup: legacySetup,
  order: z.array(legacyRow).min(NOVA_QUESTION_COUNT.quick).max(NOVA_QUESTION_COUNT.full),
  picks: z.array(novaChoiceId).max(NOVA_QUESTION_COUNT.full),
  state: z.enum(["intro", "question", "feedback", "chapter"]),
  slot: novaSlot,
  // v32 and v33 persist performance.now() deltas, including fractional milliseconds.
  remaining: z.number().positive().max(NOVA_TIMED_FULL_MS).nullable(),
}).superRefine((body, ctx) => {
  const issue = (path: string, message: string) => ctx.addIssue({ code: "custom", path: [path], message });
  if (!NOVA_LEGACY_EDITIONS.some(e => e.releaseId === body.legacy.releaseId && e.digest === body.legacy.digest)) {
    issue("legacy", "not an allowlisted historical edition");
  }
  const total = NOVA_QUESTION_COUNT[body.setup.mode];
  if (body.order.length !== total) issue("order", "order length must match the mode");
  if (new Set(body.order.map(row => row[0])).size !== body.order.length) issue("order", "items must be unique");
  if (body.slot >= total) issue("slot", "slot out of range");
  const answered = ["feedback", "chapter"].includes(body.state) ? 1 : 0;
  if (body.picks.length !== body.slot + answered) issue("picks", "picks must equal the accepted prefix");
  if (body.picks.some((pick, i) => !body.order[i]?.slice(1).includes(pick))) issue("picks", "pick is not an offered choice");
  if (body.state === "intro" && (body.setup.mode !== "full" || body.slot % 8 !== 0)) issue("state", "intro only opens a Full chapter");
  if (body.state === "chapter" && (body.setup.mode !== "full" || body.slot % 8 !== 7)) issue("state", "chapter map only closes a Full chapter");
  if ((body.remaining !== null) !== (body.setup.mode === "full" && body.setup.timed)) issue("remaining", "remaining time only for timed Full");
});

// ---------- responses ----------

const label = z.string().min(1).max(200);
export const novaLocalizedQuestion = z.strictObject({
  prompt: z.string().min(1).max(1000),
  stimulus: z.string().max(2000).nullable(),
  choices: z.strictObject({ c01: label, c02: label, c03: label, c04: label }),
});
export const novaExplanation = z.string().min(1).max(2000);

/** An unanswered question. Never contains a key, verdict or explanation. */
export const novaPublicQuestion = z.strictObject({
  slot: novaSlot,
  itemId: novaItemId,
  revision: novaRevision,
  skill: novaSkill,
  choiceIds: choiceIdList,
  locales: z.partialRecord(novaLocale, novaLocalizedQuestion)
    .refine(map => Object.keys(map).length > 0, "at least one locale"),
});

const explanationMap = z.partialRecord(novaLocale, novaExplanation)
  .refine(map => Object.keys(map).length > 0, "at least one explanation");

function sameLocales(a: object, b: object) {
  return NOVA_LOCALES.every(lang => Object.hasOwn(a, lang) === Object.hasOwn(b, lang));
}

/** Feedback for one accepted choice. `correct` is the server verdict. */
export const novaAcceptedFeedback = z.strictObject({
  slot: novaSlot,
  itemId: novaItemId,
  revision: novaRevision,
  choiceId: novaChoiceId,
  correct: z.boolean(),
  solutionId: novaChoiceId,
  explanations: explanationMap,
}).refine(f => f.correct === (f.choiceId === f.solutionId), "verdict must match the solution");

const count = z.number().int().min(0).max(NOVA_QUESTION_COUNT.full);
const tally = z.strictObject({ total: count, answered: count, correct: count, unanswered: count })
  .refine(t => t.answered + t.unanswered === t.total && t.correct <= t.answered, "inconsistent tally");
function totalsFocus(t: { total: number; bySkill: Record<string, { total: number }> }) {
  return t.total === NOVA_QUESTION_COUNT.quick
    ? NOVA_SKILLS.find(skill => t.bySkill[skill].total === t.total) : undefined;
}
export const novaTotals = z.strictObject({
  total: runTotal, answered: count, correct: count, unanswered: count,
  bySkill: z.record(novaSkill, tally),
}).refine(t => t.answered + t.unanswered === t.total && t.correct <= t.answered, "inconsistent totals")
  .refine(t => {
    const rows = Object.values(t.bySkill);
    const sum = (key: "total" | "answered" | "correct" | "unanswered") => rows.reduce((n, row) => n + row[key], 0);
    return sum("total") === t.total && sum("answered") === t.answered && sum("correct") === t.correct;
  }, "skill totals must add up")
  .refine(t => {
    // With one row holding all eight, the sum and tally checks force every other row to zero.
    if (totalsFocus(t)) return true;
    const perSkill = t.total / NOVA_SKILLS.length;
    return NOVA_SKILLS.every((skill, i) =>
      t.bySkill[skill].total === perSkill &&
      t.bySkill[skill].answered === Math.max(0, Math.min(perSkill, t.answered - i * perSkill)));
  }, "skill counts must match the answered prefix");

export const novaRunStatus = z.enum(["active", "completed", "timed-out"]);
const layout = z.union([
  z.array(z.strictObject({ skill: novaSkill, count: z.literal([1, 4, 8]) })).length(NOVA_SKILLS.length),
  z.array(z.strictObject({ skill: novaSkill, count: z.literal(8) })).length(1),
]);

type Question = z.infer<typeof novaPublicQuestion>;
type Plan = { setup: NovaSetup; total: number; layout: z.infer<typeof layout>; families: string[] };
function validPlan(plan: Plan) {
  const expected = novaLayout(plan.total, plan.setup.focus);
  return validNovaTotal(plan.setup.mode, plan.total) &&
    plan.families.length === plan.total && new Set(plan.families).size === plan.total &&
    plan.layout.length === expected.length &&
    plan.layout.every((row, i) => row.skill === expected[i].skill && row.count === expected[i].count);
}

function validSequence(rows: Question[], total: number, offset = 0, focus?: NovaSetup["focus"]) {
  return new Set(rows.map(q => q.itemId)).size === rows.length &&
    rows.every((q, i) => q.slot === offset + i && q.skill === novaSkillAt(total, q.slot, focus) &&
      sameLocales(q.locales, rows[0].locales));
}

export const novaStartRunResponse = z.strictObject({
  protocol, runId: novaRunId, release: novaRelease, setup: novaSetup,
  status: z.literal("active"),
  total: runTotal,
  layout,
  /** Assigned family IDs in slot order, for local rotation history. */
  families: z.array(novaFamilyId).min(8).max(64),
  receipt: novaReceipt,
  cursor: z.literal(0),
  question: novaPublicQuestion,
}).refine(validPlan, "inconsistent start layout")
  .refine(r => validSequence([r.question], r.total, 0, r.setup.focus), "expected the first question");

export const novaAnswerResponse = z.strictObject({
  protocol, runId: novaRunId,
  setup: novaSetup.safeExtend({ mode: z.literal("quick"), focus: novaSkill }).optional(),
  status: novaRunStatus.exclude(["timed-out"]),
  receipt: novaReceipt,
  /** Accepted answers after this one, i.e. slot + 1. */
  cursor: z.number().int().min(1).max(64),
  accepted: novaAcceptedFeedback,
  next: novaPublicQuestion.nullable(),
  totals: novaTotals.optional(),
}).superRefine((r, ctx) => {
  const terminal = r.status === "completed";
  if (terminal !== (r.next === null)) ctx.addIssue({ code: "custom", path: ["next"], message: "next is null only when completed" });
  if (terminal !== (r.totals !== undefined)) ctx.addIssue({ code: "custom", path: ["totals"], message: "totals only on completion" });
  if (r.cursor !== r.accepted.slot + 1) ctx.addIssue({ code: "custom", path: ["cursor"], message: "cursor must follow the accepted slot" });
  // Only focused answers repeat setup. Older responses must still fit a mixed plan.
  const focus = r.setup?.focus;
  const next = r.next;
  const possibleTotals = focus ? [NOVA_QUESTION_COUNT.quick] : runTotals;
  if (next && !possibleTotals.some(total => validSequence([next], total, r.cursor, focus))) {
    ctx.addIssue({ code: "custom", path: ["next"], message: "next slot or skill does not fit the cursor" });
  }
  if (r.next && (r.next.itemId === r.accepted.itemId || !sameLocales(r.next.locales, r.accepted.explanations))) {
    ctx.addIssue({ code: "custom", path: ["next"], message: "repeated item or inconsistent languages" });
  }
  if (r.totals) {
    const last = r.totals.bySkill[focus ?? NOVA_SKILLS.at(-1)!];
    const verdictPossible = r.accepted.correct ? last.correct > 0 : last.correct < last.answered;
    if (totalsFocus(r.totals) !== focus || r.totals.total !== r.cursor || r.totals.answered !== r.cursor || !verdictPossible) {
      ctx.addIssue({ code: "custom", path: ["totals"], message: "completion must count every slot and include the last verdict" });
    }
  }
});

export const novaReviewRow = z.strictObject({ question: novaPublicQuestion, feedback: novaAcceptedFeedback })
  .refine(({ question, feedback }) => question.slot === feedback.slot && question.itemId === feedback.itemId &&
    question.revision === feedback.revision && sameLocales(question.locales, feedback.explanations), "row mismatch");

export const novaUnansweredRow = z.strictObject({
  question: novaPublicQuestion,
  answered: z.literal(false),
  solutionId: novaChoiceId,
  explanations: explanationMap,
}).refine(row => sameLocales(row.question.locales, row.explanations), "incomplete timeout explanations");

function reviewMatchesTotals(review: z.infer<typeof novaReviewRow>[], totals: z.infer<typeof novaTotals>) {
  return NOVA_SKILLS.every(skill =>
    review.filter(row => row.question.skill === skill && row.feedback.correct).length === totals.bySkill[skill].correct);
}

export const novaResumeResponse = z.strictObject({
  protocol, runId: novaRunId, release: novaRelease, setup: novaSetup,
  status: novaRunStatus,
  total: runTotal,
  layout,
  families: z.array(novaFamilyId).min(8).max(64),
  receipt: novaReceipt,
  cursor: z.number().int().min(0).max(64),
  /** Every accepted row; the last one is the latest feedback. */
  review: z.array(novaReviewRow).max(64),
  question: novaPublicQuestion.nullable(),
  unanswered: z.array(novaUnansweredRow).max(64).optional(),
  totals: novaTotals.optional(),
}).refine(validPlan, "inconsistent resume layout").superRefine((r, ctx) => {
  const issue = (path: string, message: string) => ctx.addIssue({ code: "custom", path: [path], message });
  if (r.review.length !== r.cursor) issue("review", "review rows must equal the cursor");
  if ((r.status === "active") !== (r.question !== null)) issue("question", "only an active run has a question");
  if ((r.status === "active") === (r.totals !== undefined)) issue("totals", "totals only for terminal runs");
  if ((r.status === "timed-out") !== (r.unanswered !== undefined)) issue("unanswered", "unanswered rows only after timeout");
  if (r.question && r.question.slot !== r.cursor) issue("question", "question must be the cursor slot");
  if ((r.status === "completed") !== (r.cursor === r.total) || r.cursor > r.total) issue("cursor", "invalid terminal cursor");
  if (r.unanswered && (!r.setup.timed || r.unanswered.length !== r.total - r.cursor)) issue("unanswered", "invalid timeout tail");
  const rows = r.review.map(row => row.question);
  if (r.question) rows.push(r.question);
  if (r.unanswered) rows.push(...r.unanswered.map(row => row.question));
  if (!validSequence(rows, r.total, 0, r.setup.focus)) issue("review", "invalid question order or languages");
  if (r.totals && (totalsFocus(r.totals) !== r.setup.focus || r.totals.total !== r.total ||
    r.totals.answered !== r.cursor || !reviewMatchesTotals(r.review, r.totals))) {
    issue("totals", "terminal score must match the review");
  }
});

const legacyTotal = z.literal([NOVA_QUESTION_COUNT.quick, NOVA_QUESTION_COUNT.full]);
export const novaLegacyResumeResponse = novaResumeResponse.safeExtend({
  setup: legacySetup,
  total: legacyTotal,
  layout: z.array(z.strictObject({ skill: novaSkill, count: z.literal([1, 8]) })).length(NOVA_SKILLS.length),
  totals: novaTotals.safeExtend({ total: legacyTotal }).optional(),
});

export const novaTimeoutResponse = z.strictObject({
  protocol, runId: novaRunId,
  status: z.literal("timed-out"),
  receipt: novaReceipt,
  cursor: z.number().int().min(0).max(63),
  unanswered: z.array(novaUnansweredRow).min(1).max(64),
  totals: novaTotals.safeExtend({ total: z.literal(fullTotals) }),
}).refine(r => r.totals.unanswered === r.unanswered.length &&
  r.totals.answered === r.cursor, "timeout totals mismatch")
  .refine(r => validSequence(r.unanswered.map(row => row.question), r.totals.total, r.cursor), "invalid timeout order");

export const novaReadyResponse = z.strictObject({
  protocol,
  status: z.enum(["ready", "drain"]),
  start: z.boolean(),
  resume: z.boolean(),
  worldMap: z.literal(NOVA_WORLD_MAP_VERSION),
  locales: z.array(novaLocale).min(1),
  releases: z.array(z.strictObject({ ...novaRelease.shape, state: z.enum(["active", "resume-only"]) })).min(1),
}).refine(r => r.start === (r.status === "ready") && r.resume, "inconsistent readiness")
  .refine(r => new Set(r.locales).size === r.locales.length &&
    new Set(r.releases.map(entry => entry.digest)).size === r.releases.length &&
    r.releases.filter(entry => entry.state === "active").length === 1, "inconsistent release capabilities");

// ---------- errors ----------

export const NOVA_ERRORS = {
  INVALID_REQUEST: { status: 400, retryable: false },
  PAYLOAD_TOO_LARGE: { status: 413, retryable: false },
  UNSUPPORTED_MEDIA_TYPE: { status: 415, retryable: false },
  INVALID_CHOICE: { status: 422, retryable: false },
  ORIGIN_NOT_ALLOWED: { status: 403, retryable: false },
  INVALID_RECEIPT: { status: 403, retryable: false },
  STALE_RELEASE: { status: 409, retryable: false },
  SLOT_MISMATCH: { status: 409, retryable: false },
  RUN_TERMINAL: { status: 409, retryable: false },
  RELEASE_REVOKED: { status: 410, retryable: false },
  UNSUPPORTED_CHECKPOINT: { status: 410, retryable: false },
  RATE_LIMITED: { status: 429, retryable: true },
  NOT_READY: { status: 503, retryable: true },
  INTERNAL: { status: 500, retryable: true },
} as const;
export type NovaErrorCode = keyof typeof NOVA_ERRORS;
const errorCodes = Object.keys(NOVA_ERRORS) as [NovaErrorCode, ...NovaErrorCode[]];

/** No message, stack, request echo or verification detail; the client localizes. */
export const novaErrorResponse = z.strictObject({
  error: z.strictObject({
    code: z.enum(errorCodes),
    traceId: z.string().regex(/^[A-Za-z0-9-]{8,64}$/),
    retryable: z.boolean(),
  }),
}).refine(body => NOVA_ERRORS[body.error.code].retryable === body.error.retryable, "retryable must match the code");

export function novaError(code: NovaErrorCode, traceId: string) {
  return { status: NOVA_ERRORS[code].status, body: { error: { code, traceId, retryable: NOVA_ERRORS[code].retryable } } };
}

// ---------- disclosure guard ----------

const SOLUTION_KEYS = new Set(["answerId", "solutionId", "correct", "explanation", "explanations", "answers", "key"]);
const CLIENT_FORBIDDEN = new Set([
  "name", "playerName", "playerId", "profileId", "email", "score", "total", "totals",
  "correct", "answerId", "solutionId", "elapsed",
]);

function collectKeys(value: unknown, keys: Set<string>, path = ""): string[] {
  if (Array.isArray(value)) return value.flatMap((item, i) => collectKeys(item, keys, path + "[" + i + "]"));
  if (!value || typeof value !== "object") return [];
  return Object.entries(value).flatMap(([key, child]) => [
    ...(keys.has(key) ? [path ? path + "." + key : key] : []),
    ...collectKeys(child, keys, path ? path + "." + key : key),
  ]);
}

/** Paths that would disclose a solution in an unanswered question payload. */
export const findSolutionDisclosure = (value: unknown) => collectKeys(value, SOLUTION_KEYS);
/** Paths of fields a client must never send (identity, totals, verdicts, keys). */
export const findForbiddenClientFields = (value: unknown) => collectKeys(value, CLIENT_FORBIDDEN);

export const NOVA_OPERATIONS = {
  "GET /ready": { response: novaReadyResponse },
  "POST /runs": { request: novaStartRunRequest, response: novaStartRunResponse },
  "POST /answers": { request: novaAnswerRequest, response: novaAnswerResponse },
  "POST /resume": { request: novaResumeRequest, response: novaResumeResponse },
  "POST /timeout": { request: novaTimeoutRequest, response: novaTimeoutResponse },
  "POST /resume-legacy": { request: novaLegacyResumeRequest, response: novaLegacyResumeResponse },
} as const;
