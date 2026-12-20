// Grade one submitted choice for a Nova v2 run (US06, epic #165).
//
// Pure functions over a verified release and validated run state. The
// verdict compares stable choice IDs with the pinned item's key; labels,
// positions and client totals are never used. Totals are derived from the
// accepted prefix. No v1 persistence path is called.
import type { CatalogItem, Locale } from "./catalog-release.js";
import type { LoadedRelease } from "./catalog-provider.js";
import { type ChoiceId, type PlannedSlot, type RunState, publicQuestion } from "./selection.js";
import { NOVA_SKILLS, novaSkillAt, validNovaTotal } from "../../validators/nova.validators.js";

export type GradeCode = "SLOT_MISMATCH" | "RUN_TERMINAL" | "INVALID_CHOICE" | "STATE_MISMATCH" | "NOT_TIMED";
export class GradeError extends Error {
  constructor(readonly code: GradeCode) {
    super(code);
    this.name = "GradeError";
  }
}

export type Submission = { slot: number; itemId: string; revision: number; choiceId: ChoiceId };
type Tally = { total: number; answered: number; correct: number; unanswered: number };
export type Totals = Tally & { bySkill: Record<string, Tally> };

function pinnedItem(release: LoadedRelease, planned: PlannedSlot): CatalogItem {
  const item = release.items.get(planned.itemId);
  // A pinned item must exist with the exact revision; otherwise the state does not belong to this release.
  if (item?.revision !== planned.revision || item.skill !== planned.skill) throw new GradeError("STATE_MISMATCH");
  return item;
}

export function isCorrect(item: CatalogItem, choiceId: ChoiceId): boolean {
  return item.answerId === choiceId;
}

/** Feedback for one accepted slot, with explanations in every release locale. */
export function feedbackFor(release: LoadedRelease, slot: number, planned: PlannedSlot, choiceId: ChoiceId) {
  const item = pinnedItem(release, planned);
  const explanations: Partial<Record<Locale, string>> = {};
  for (const locale of release.manifest.locales) explanations[locale] = item.locales[locale]!.explanation;
  return { slot, itemId: item.itemId, revision: item.revision, choiceId, correct: isCorrect(item, choiceId), solutionId: item.answerId, explanations };
}

/** Totals from the pinned plan and accepted picks; unanswered slots count in the total. */
export function totalsFor(release: LoadedRelease, state: RunState): Totals {
  const empty = (): Tally => ({ total: 0, answered: 0, correct: 0, unanswered: 0 });
  const bySkill: Record<string, Tally> = Object.fromEntries(NOVA_SKILLS.map(skill => [skill, empty()]));
  const all = empty();
  state.slots.forEach((planned, slot) => {
    const row = bySkill[planned.skill];
    row.total++; all.total++;
    const pick = state.picks[slot];
    if (pick === undefined) { row.unanswered++; all.unanswered++; return; }
    row.answered++; all.answered++;
    if (isCorrect(pinnedItem(release, planned), pick)) { row.correct++; all.correct++; }
  });
  return { ...all, bySkill };
}

/** Structural checks shared by every operation on a verified receipt. */
export function assertConsistent(release: LoadedRelease, state: RunState) {
  if (state.release.manifestHash !== release.ref.manifestHash) throw new GradeError("STATE_MISMATCH");
  const total = state.slots.length;
  if (!validNovaTotal(state.setup.mode, total) || state.picks.length > total) throw new GradeError("STATE_MISMATCH");
  if (state.setup.focus !== undefined && state.setup.mode !== "quick") throw new GradeError("STATE_MISMATCH");
  if (state.status === "completed" && state.picks.length !== total) throw new GradeError("STATE_MISMATCH");
  if (state.status === "active" && state.picks.length === total) throw new GradeError("STATE_MISMATCH");
  const families = new Set<string>();
  state.slots.forEach((planned, i) => {
    const item = pinnedItem(release, planned);
    if (planned.skill !== novaSkillAt(total, i, state.setup.focus) || families.has(item.familyId)) {
      throw new GradeError("STATE_MISMATCH");
    }
    families.add(item.familyId);
  });
}

export function gradeAnswer(release: LoadedRelease, state: RunState, submission: Submission) {
  assertConsistent(release, state);
  if (state.status !== "active") throw new GradeError("RUN_TERMINAL");
  const cursor = state.picks.length;
  const planned = state.slots[cursor];
  // Bind to the exact presented slot, item and revision; a repeat on an advanced cursor fails here.
  if (submission.slot !== cursor || submission.itemId !== planned.itemId || submission.revision !== planned.revision) {
    throw new GradeError("SLOT_MISMATCH");
  }
  if (!planned.choiceIds.includes(submission.choiceId)) throw new GradeError("INVALID_CHOICE");
  const picks = [...state.picks, submission.choiceId];
  const completed = picks.length === state.slots.length;
  const next: RunState = { ...state, picks, status: completed ? "completed" : "active" };
  return {
    state: next,
    cursor: picks.length,
    accepted: feedbackFor(release, cursor, planned, submission.choiceId),
    next: completed ? null : publicQuestion(release, picks.length, state.slots[picks.length]),
    totals: completed ? totalsFor(release, next) : undefined,
    status: next.status as "active" | "completed",
  };
}
