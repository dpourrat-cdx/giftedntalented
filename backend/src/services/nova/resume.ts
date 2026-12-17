// Resume a verified run and finish a timed-out Full Adventure (US08, epic #165).
//
// Both operations are pure over verified state and the pinned release, so a
// repeated resume or the same timeout request returns the same result after
// a lost response or a restart. The 32-minute clock is a client practice
// rule; the server never accepts elapsed time or scores.
import type { LoadedRelease } from "./catalog-provider.js";
import { GradeError, feedbackFor, totalsFor } from "./grading.js";
import type { Locale } from "./catalog-release.js";
import { layoutOf, publicQuestion, type RunState } from "./selection.js";

/** Accepted rows for every pick: the presented question joined with its feedback. */
export function reviewRows(release: LoadedRelease, state: RunState) {
  return state.picks.map((choiceId, slot) => ({
    question: publicQuestion(release, slot, state.slots[slot]),
    feedback: feedbackFor(release, slot, state.slots[slot], choiceId),
  }));
}

/** Remaining slots with solutions: only ever returned for a timed-out run. */
export function unansweredRows(release: LoadedRelease, state: RunState) {
  if (state.status !== "timed-out") throw new GradeError("STATE_MISMATCH");
  return state.slots.slice(state.picks.length).map((planned, i) => {
    const slot = state.picks.length + i;
    const item = release.items.get(planned.itemId)!;
    const explanations: Partial<Record<Locale, string>> = {};
    for (const locale of release.manifest.locales) explanations[locale] = item.locales[locale]!.explanation;
    return { question: publicQuestion(release, slot, planned), answered: false as const, solutionId: item.answerId, explanations };
  });
}

export function resumeView(release: LoadedRelease, state: RunState) {
  const terminal = state.status !== "active";
  return {
    runId: state.runId,
    release: { releaseId: state.release.releaseId, digest: state.release.manifestHash },
    setup: state.setup,
    status: state.status,
    total: state.slots.length as 8 | 64,
    layout: layoutOf(state.setup),
    families: state.slots.map(s => s.familyId),
    cursor: state.picks.length,
    review: reviewRows(release, state),
    question: terminal ? null : publicQuestion(release, state.picks.length, state.slots[state.picks.length]),
    ...(state.status === "timed-out" ? { unanswered: unansweredRows(release, state) } : {}),
    ...(terminal ? { totals: totalsFor(release, state) } : {}),
  };
}

/**
 * Conclude a timed Full run. Only an active, timed Full run with at least one
 * unanswered slot can time out; repeating the request on the resulting
 * timed-out receipt returns the same terminal view.
 */
export function timeoutRun(release: LoadedRelease, state: RunState) {
  if (state.status === "timed-out") return { state, view: resumeView(release, state) };
  // An active run always has an unanswered slot (completion is a separate status).
  if (state.status !== "active") throw new GradeError("RUN_TERMINAL");
  if (state.setup.mode !== "full" || !state.setup.timed) throw new GradeError("NOT_TIMED");
  const next: RunState = { ...state, status: "timed-out" };
  return { state: next, view: resumeView(release, next) };
}
