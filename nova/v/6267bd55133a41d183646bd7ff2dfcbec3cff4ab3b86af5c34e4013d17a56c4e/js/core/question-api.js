// Guest question API client for Nova v2 (US10 #175, epic #165).
//
// Strict, cancellable client for /api/v2/nova (contract: docs/nova-api-v2.md,
// US02). It never falls back to a local bank or answer key: any failure is
// reported to the caller, which keeps the previous save untouched. Responses
// are validated before use and any reply from a superseded request is dropped.
// Story Only and score views must not call this module.

import { focusFields, plannedSkills, validFocus, chapterSize, gradeByWorld, levels, questionCount, savedTotal, skills } from "./catalog.js";
export const PROTOCOL = "nova-guest-2";
const CHOICES = ["c01", "c02", "c03", "c04"];
const HEX64 = /^[a-f0-9]{64}$/;
const RECEIPT = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;
const ITEM = /^nq-[a-zA-Z0-9-]{1,73}$/;
const FAMILY = /^[a-z0-9][a-z0-9-]{0,79}$/;
const UUID = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
const SETUP = ["grade","mode","challenge","worldId","timed"];
const setupKeys = setup => setup?.focus === undefined ? SETUP : [...SETUP,"focus"];
const RELEASE = ["releaseId","digest"];
const errorStatus = {
  INVALID_REQUEST:400, PAYLOAD_TOO_LARGE:413, UNSUPPORTED_MEDIA_TYPE:415,
  INVALID_CHOICE:422, ORIGIN_NOT_ALLOWED:403, INVALID_RECEIPT:403,
  STALE_RELEASE:409, SLOT_MISMATCH:409, RUN_TERMINAL:409,
  RELEASE_REVOKED:410, UNSUPPORTED_CHECKPOINT:410,
  RATE_LIMITED:429, NOT_READY:503, INTERNAL:500,
};
const canRetry = code => ["NOT_READY","INTERNAL","RATE_LIMITED"].includes(code);

/** Failure kinds the UI maps to localized recovery messages. */
export class QuestionApiError extends Error {
  constructor(kind, code = null, retryAfter = null) {
    super(kind);
    this.name = "QuestionApiError";
    this.kind = kind; // "aborted" | "stale" | "offline" | "http" | "invalid"
    this.code = code;
    this.retryAfter = retryAfter;
  }
  get retryable() {
    return this.kind === "offline" || (this.kind === "http" && canRetry(this.code));
  }
}

const isObject = value => value !== null && typeof value === "object" && !Array.isArray(value);
const fail = () => { throw new QuestionApiError("invalid"); };
const exact = (value, keys) => isObject(value) && Object.keys(value).length === keys.length &&
  keys.every(key => Object.hasOwn(value, key));
const same = (value, expected, keys) => exact(value, keys) && keys.every(key => value[key] === expected[key]);
const matches = (value, pattern) => typeof value === "string" && pattern.test(value);
const label = (value, limit) => typeof value === "string" && value.length <= limit && value.trim().length > 0;
const distinct = (list, valid) => Array.isArray(list) && list.every(id => valid(id)) && new Set(list).size === list.length;
const receiptOK = value => matches(value, RECEIPT) && value.length <= 8192;
const familiesOK = ids => distinct(ids, id => matches(id, FAMILY)) && ids.length <= 336;

// Device history is optional and can outlive the version that wrote it.
// Keep the last occurrence of each family, in chronological order.
export function rotationHints(history) {
  return Object.fromEntries(["quick","full"].map(mode => {
    const ids = Array.isArray(history?.[mode]) ? history[mode].filter(id => matches(id, FAMILY)) : [];
    ids.reverse();
    const recent = [...new Set(ids)].slice(0,336);
    recent.reverse();
    return [mode,recent];
  }));
}

function responseError(res, body) {
  const error = body?.error;
  if (!exact(body,["error"]) || !exact(error,["code","retryable","traceId"]) ||
      typeof error.code !== "string" || !Object.hasOwn(errorStatus,error.code) ||
      errorStatus[error.code] !== res.status || error.retryable !== canRetry(error.code) ||
      !matches(error.traceId,/^[A-Za-z0-9-]{8,64}$/)) return new QuestionApiError("http");
  const delay = res.headers.get("Retry-After");
  // Nova uses delta seconds. Never let a large delay wrap to a 1 ms timer.
  const seconds = matches(delay,/^\d+$/) ? Math.min(Number(delay),2147483) : null;
  return new QuestionApiError("http", error.code, seconds);
}

function waitForCatalog(signal, delay) {
  return new Promise((resolve, reject) => {
    const abort = () => {
      clearTimeout(timer);
      reject(new QuestionApiError("aborted"));
    };
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", abort);
      resolve();
    }, delay);
    if (signal.aborted) abort();
    else signal.addEventListener("abort", abort, { once:true });
  });
}

function checkOptions(release, setup, locales) {
  if (!exact(release, RELEASE) || !matches(release.releaseId, /^[a-z0-9][a-z0-9.-]{2,63}$/) ||
      !matches(release.digest, HEX64)) fail();
  if (!exact(setup, setupKeys(setup)) || !validFocus(setup) || !Number.isInteger(setup.grade) || setup.grade < 1 || setup.grade > 5 ||
      !Object.hasOwn(levels, setup.challenge) || typeof setup.challenge !== "string" || typeof setup.timed !== "boolean") fail();
  if (setup.mode === "quick" ? (setup.worldId !== null || setup.timed) :
      (setup.mode !== "full" || typeof setup.worldId !== "string" || gradeByWorld[setup.worldId] !== setup.grade)) fail();
  if (!distinct(locales, lang => ["en","fr","es"].includes(lang)) || !locales.length) fail();
}

export function checkQuestion(q, slot, locales, total, focus) {
  // Allow only public fields, including at each localized level.
  if (!exact(q, ["slot","itemId","revision","skill","choiceIds","locales"]) ||
      q.slot !== slot || !matches(q.itemId, ITEM) || !Number.isInteger(q.revision) || q.revision < 1 ||
      q.revision > 1000000 || q.skill !== (focus ?? skills[Math.floor(slot * skills.length / total)])) fail();
  if (!distinct(q.choiceIds, id => CHOICES.includes(id)) || q.choiceIds.length !== 4 || !exact(q.locales, locales)) fail();
  for (const locale of locales) {
    const text = q.locales[locale];
    if (!exact(text, ["prompt","stimulus","choices"]) || !label(text.prompt, 1000) ||
        !(text.stimulus === null || (typeof text.stimulus === "string" && text.stimulus.length <= 2000))) fail();
    if (!exact(text.choices, CHOICES) || !CHOICES.every(id => label(text.choices[id], 200)) ||
        new Set(CHOICES.map(id => text.choices[id].trim().normalize("NFC"))).size !== 4) fail();
  }
  return q;
}

const planKeys = ["protocol","runId","release","setup","total","families","layout","receipt","cursor","status","question"];
function checkPlan(body, request, locales, total) {
  checkOptions(request.release, request.setup, locales);
  const plan = plannedSkills(request.setup);
  if (body.protocol !== PROTOCOL || !matches(body.runId, UUID) || body.runId !== request.runId ||
      !same(body.release, request.release, RELEASE) || !same(body.setup, request.setup, setupKeys(request.setup)) ||
      body.total !== total || !receiptOK(body.receipt)) fail();
  if (!familiesOK(body.families) || body.families.length !== total || !Array.isArray(body.layout) ||
      body.layout.length !== plan.length || !body.layout.every((row, i) => exact(row, ["skill","count"]) &&
        row.skill === plan[i] && row.count === total / plan.length)) fail();
}

export function checkStart(body, request, locales) {
  if (!exact(body, planKeys) || body.status !== "active" || body.cursor !== 0) fail();
  checkPlan(body, request, locales, questionCount[request.setup.mode]);
  checkQuestion(body.question, 0, locales, body.total, request.setup.focus);
  return body;
}

function checkSolution(value, locales) {
  if (!CHOICES.includes(value.solutionId) || !exact(value.explanations, locales) ||
      !locales.every(lang => label(value.explanations[lang], 2000))) fail();
}

function checkFeedback(feedback, q, pick, locales) {
  if (!exact(feedback, ["slot","itemId","revision","choiceId","correct","solutionId","explanations"]) ||
      feedback.slot !== q.slot || feedback.itemId !== q.itemId || feedback.revision !== q.revision ||
      !CHOICES.includes(pick) || feedback.choiceId !== pick || feedback.correct !== (pick === feedback.solutionId)) fail();
  checkSolution(feedback, locales);
}

// Verify server tallies against accepted verdicts, never against a browser key.
function checkTotals(totals, answers, total, focus) {
  const keys = ["total","answered","correct","unanswered"];
  function tally(row, count, accepted, fields) {
    if (!exact(row, fields) || row.total !== count || row.answered !== accepted.length ||
        row.unanswered !== count - accepted.length || row.correct !== accepted.filter(a => a.correct).length) fail();
  }
  tally(totals, total, answers, [...keys,"bySkill"]);
  if (!exact(totals.bySkill, skills)) fail();
  if (focus) {
    for (const skill of skills) {
      tally(totals.bySkill[skill], skill === focus ? total : 0, skill === focus ? answers : [], keys);
    }
    return;
  }
  const count = total / skills.length;
  skills.forEach((skill,i) => tally(totals.bySkill[skill], count, answers.slice(i*count,(i+1)*count), keys));
}

function checkAnswer(body, run, choiceId) {
  const {slot,questions,total,locales} = run;
  const cursor = slot + 1;
  const done = cursor === total;
  const fields = ["protocol","runId","status","receipt","cursor","accepted","next"];
  if (run.focus) {
    fields.push("setup");
    if (!same(body?.setup, run, setupKeys(run))) fail();
  }
  if (done) fields.push("totals");
  if (!exact(body, fields) || body.protocol !== PROTOCOL || body.runId !== run.id ||
      body.status !== (done ? "completed" : "active") || body.cursor !== cursor ||
      !receiptOK(body.receipt) || body.receipt === run.receipt) fail();
  checkFeedback(body.accepted, questions[slot], choiceId, locales);
  if (done) {
    if (body.next !== null) fail();
    checkTotals(body.totals, [...run.answers,body.accepted], total, run.focus);
  } else {
    checkQuestion(body.next, cursor, locales, total, run.focus);
    if (questions.some(q => q.itemId === body.next.itemId)) fail();
  }
  return body;
}

function resumeStatus(timeout, done) {
  if (timeout) return "timed-out";
  return done ? "completed" : "active";
}

function checkResume(body, request, locales, pending, recovery) {
  const timeout = recovery?.pendingAction.type === "timeout";
  const picks = recovery && !timeout ? [...pending.picks,recovery.pendingAction.choiceId] : pending.picks;
  const total = savedTotal(request.setup.mode, recovery?.total ?? pending.total);
  const done = picks.length === total;
  const keys = [...planKeys,"review"];
  if (done || timeout) keys.push("totals");
  if (timeout) keys.push("unanswered");
  const status = resumeStatus(timeout, done);
  if (!exact(body, keys) || body.status !== status ||
      !Array.isArray(body.review) || body.cursor !== picks.length || body.review.length !== body.cursor) fail();
  checkPlan(body, request, locales, total);
  if (recovery && (body.receipt === recovery.receipt ||
      body.families.some((id,i) => id !== recovery.families[i]))) fail();
  const seen = new Set();
  function verify(q, i) {
    checkQuestion(q, i, locales, body.total, request.setup.focus);
    if (seen.has(q.itemId)) fail();
    seen.add(q.itemId);
    const original = pending.order?.[i];
    if (original && (original[0] !== q.itemId || q.choiceIds.some((id, j) => id !== original[j+1]))) fail();
  }
  const answers = body.review.map((row,i) => {
    if (!exact(row, ["question","feedback"])) fail();
    verify(row.question,i);
    checkFeedback(row.feedback, row.question, picks[i], locales);
    if (recovery) {
      const prior = recovery.questions[i];
      if (prior.itemId !== row.question.itemId || prior.revision !== row.question.revision ||
          prior.choiceIds.some((id,j) => id !== row.question.choiceIds[j]) ||
          (i < recovery.slot && recovery.answers[i].solutionId !== row.feedback.solutionId)) fail();
    }
    return row.feedback;
  });
  if (answers.slice(0,pending.picks.length).filter(a => a.correct).length !== pending.correct) fail();
  if (done || timeout) {
    if (body.question !== null) fail();
    if (timeout) checkUnanswered(body,recovery);
    checkTotals(body.totals, answers, body.total, request.setup.focus);
  } else verify(body.question, body.cursor);
  return body;
}

function checkTimeout(body, run) {
  if (!exact(body, ["protocol","runId","status","receipt","cursor","unanswered","totals"]) ||
      body.protocol !== PROTOCOL || body.runId !== run.id || body.status !== "timed-out" ||
      body.cursor !== run.slot || !receiptOK(body.receipt) || body.receipt === run.receipt) fail();
  checkUnanswered(body,run);
  checkTotals(body.totals, run.answers, run.total);
  return body;
}

function checkUnanswered(body,run) {
  if (!Array.isArray(body.unanswered) || body.unanswered.length !== run.total - run.slot) fail();
  const seen = new Set(run.questions.slice(0,run.slot).map(q => q.itemId));
  body.unanswered.forEach((row,i) => {
    if (!exact(row, ["question","answered","solutionId","explanations"]) || row.answered !== false) fail();
    const q = checkQuestion(row.question, run.slot+i, run.locales, run.total);
    checkSolution(row, run.locales);
    if (seen.has(q.itemId)) fail();
    seen.add(q.itemId);
    const current = run.questions[run.slot];
    if (i === 0 && (q.itemId !== current.itemId || q.revision !== current.revision ||
        q.choiceIds.some((id,j) => id !== current.choiceIds[j]))) fail();
  });
}

// Count decoded stream bytes too: Content-Length can be absent or compressed.
export async function boundedJson(res, limit = 128 * 1024) {
  if (!/^application\/json(?:\s*;|$)/i.test(res.headers.get("Content-Type") || "") ||
      Number(res.headers.get("Content-Length")) > limit || !res.body) {
    await res.body?.cancel().catch(() => {});
    fail();
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder("utf-8", {fatal:true});
  let size = 0, data = "";
  try {
    for (;;) {
      const {done, value} = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) fail();
      data += decoder.decode(value, {stream:true});
    }
    return JSON.parse(data + decoder.decode());
  } catch {
    await reader.cancel().catch(() => {});
    fail();
  } finally {
    reader.releaseLock();
  }
}

/**
 * Create a client bound to one fixed API base. `fetchImpl` and `uuid` are
 * injectable for tests. Each operation supersedes the previous one;
 * a superseded or aborted call rejects with kind "aborted"/"stale"
 * and its late reply is ignored.
 */
export function createQuestionApi({ base, fetchImpl = globalThis.fetch, uuid = () => crypto.randomUUID(), timeoutMs = 15000, launchTimeoutMs = 75000 }) {
  const root = new URL(base);
  if (root.origin !== "https://giftedntalented.onrender.com" || root.username || root.password || root.search || root.hash ||
      !/^\/api\/v2\/nova\/?$/.test(root.pathname)) throw new Error("Guest API must use HTTPS and the fixed Nova path");
  root.pathname = "/api/v2/nova/";
  let generation = 0;
  let controller = null;

  function cancel() {
    generation++;
    controller?.abort();
    controller = null;
  }

  async function send(path, init) {
    let res;
    try {
      res = await fetchImpl(new URL(path, root), init);
    } catch {
      throw new QuestionApiError("offline");
    }
    if (!res.ok) {
      const body = await boundedJson(res, 4096).catch(() => null);
      throw responseError(res, body);
    }
    if (res.status !== 200 || res.redirected) fail();
    return res;
  }

  // One explicit cold-boot refusal, not an ambiguous network failure.
  // Both attempts share one deadline, request ID, serialized body and signal.
  async function sendLaunch(path, init, deadline) {
    const end = performance.now() + deadline;
    try {
      return await send(path, init);
    } catch (error) {
      const wait = error.retryAfter * 1000;
      if (error.code !== "NOT_READY" || !Number.isFinite(wait) || wait <= 0 || performance.now() + wait >= end) throw error;
      await waitForCatalog(init.signal, wait);
      if (init.signal.aborted || performance.now() >= end) throw error;
      return send(path, init);
    }
  }

  async function post(path, payload, signal, limit, deadline = timeoutMs, waitForBoot = false) {
    if (signal?.aborted) throw new QuestionApiError("aborted");
    cancel();
    const mine = generation;
    const active = new AbortController();
    controller = active;
    const timeout = setTimeout(() => active.abort(), deadline);
    const abort = () => active.abort();
    signal?.addEventListener("abort", abort, { once: true });
    try {
      const init = {
        method: "POST", body: JSON.stringify(payload), signal: active.signal,
        headers: { "Content-Type": "application/json" },
        credentials: "omit", referrerPolicy: "no-referrer", redirect: "error", cache: "no-store",
      };
      const res = waitForBoot ? await sendLaunch(path, init, deadline) : await send(path, init);
      const body = await boundedJson(res, limit);
      if (active.signal.aborted) fail();
      return body;
    } catch (error) {
      if (signal?.aborted) throw new QuestionApiError("aborted");
      if (mine !== generation) throw new QuestionApiError("stale");
      if (active.signal.aborted) throw new QuestionApiError("offline");
      active.abort();
      throw error;
    } finally {
      if (controller === active) controller = null;
      clearTimeout(timeout);
      signal?.removeEventListener("abort", abort);
    }
  }

  return {
    /** Cancel any in-flight start (navigation, player switch, reset). */
    cancel,
    /**
     * Start a run. Resolves with a validated response, or rejects; on any
     * rejection the caller must leave the existing save untouched.
     */
    async start({ release, setup, hints, locales, signal, waitForBoot }) {
      checkOptions(release, setup, locales);
      if (hints !== undefined && (!isObject(hints) || !Object.keys(hints).every(mode =>
        ["quick","full"].includes(mode) && familiesOK(hints[mode])))) fail();
      const request = { protocol: PROTOCOL, requestId: uuid(), runId: uuid(), release:{...release}, setup:{...setup} };
      if (setup.mode === "full") request.chapterSize = chapterSize;
      if (hints) request.hints = Object.fromEntries(Object.entries(hints).map(([mode, ids]) => [mode, [...ids]]));
      const enabled = [...locales];
      const body = await post("runs", request, signal, undefined, launchTimeoutMs, waitForBoot);
      return checkStart(body, request, enabled);
    },
    async answer(run, choiceId, signal, requestId = uuid()) {
      const {id:runId,receipt,slot} = run;
      const q = run.questions[slot];
      if (run.state !== "question" || slot !== run.answers.length || !q?.choiceIds.includes(choiceId) ||
          !receiptOK(receipt) || !matches(runId, UUID) || !matches(requestId, UUID)) fail();
      const request = {protocol:PROTOCOL, requestId, runId, receipt, slot, itemId:q.itemId, revision:q.revision, choiceId};
      return checkAnswer(await post("answers", request, signal), run, choiceId);
    },
    // A conflict may advance exactly the pending operation. Ordinary
    // restore still requires an exact match to the saved cursor and score.
    async reconcile(run, release, signal) {
      const {grade,mode,challenge,worldId,timed,id:runId,receipt,locales,pendingAction} = run;
      const setup = {grade,mode,challenge,worldId,timed,...focusFields(run)};
      checkOptions(release,setup,locales);
      if (!receiptOK(receipt) || !matches(runId,UUID) || run.state !== "question" ||
          run.slot !== run.answers.length || !pendingAction?.conflicted ||
          (pendingAction.type === "timeout" ? !timed || run.remaining !== 0 : pendingAction.type !== "answer")) fail();
      const pending = {picks:run.answers.map(a=>a.choiceId),correct:run.answers.filter(a=>a.correct).length};
      const body = await post("resume",{protocol:PROTOCOL,requestId:uuid(),receipt},signal,2*1024*1024);
      return checkResume(body,{release,setup,runId},locales,pending,run);
    },
    async resume({release, setup, locales, game, signal, waitForBoot}) {
      checkOptions(release, setup, locales);
      const p = game.pending;
      const request = {protocol:PROTOCOL, requestId:uuid()};
      let path, runId;
      if (p.receipt) {
        if (!receiptOK(p.receipt) || !matches(p.runId, UUID)) fail();
        path = "resume";
        runId = p.runId;
        request.receipt = p.receipt;
      } else {
        const legacy = {releaseId:game.releaseId, digest:game.digest};
        checkOptions(legacy, setup, locales);
        if (!Array.isArray(p.order) || p.order.length !== savedTotal(setup.mode) ||
            !p.order.every(row => Array.isArray(row) && row.length === 5 && matches(row[0],ITEM) &&
              distinct(row.slice(1),id => CHOICES.includes(id))) || !p.picks.every(id => CHOICES.includes(id))) fail();
        path = "resume-legacy";
        runId = uuid();
        Object.assign(request, {runId, legacy, setup, order:p.order, picks:p.picks, state:p.state, slot:p.slot, remaining:p.remaining});
      }
      const body = await post(path, request, signal, 2 * 1024 * 1024, launchTimeoutMs, waitForBoot);
      return checkResume(body, {release,setup,runId}, locales, p);
    },
    async timeout(run, signal, requestId = uuid()) {
      if (!run.timed || run.remaining !== 0 || run.state !== "question" || !receiptOK(run.receipt) ||
          !matches(requestId, UUID)) fail();
      const body = await post("timeout", {protocol:PROTOCOL,requestId,receipt:run.receipt}, signal, 2 * 1024 * 1024);
      return checkTimeout(body,run);
    },
  };
}
