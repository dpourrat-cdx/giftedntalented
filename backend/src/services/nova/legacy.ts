// Temporary import of unfinished v33/v32 games (US09, epic #165).
//
// Accepts only an allowlisted historical edition, the validated setup, the
// original item/choice order and the picked prefix. Every row is checked
// against the pinned release before any grading: the edition must be served
// by this release (v33 by its source digest, v32 by its verified-unchanged
// item list), items must sit in the right grade, difficulty and skill
// position, families must be unique and choices must be a permutation.
// Verdicts are recomputed from the release key; client totals, scores and
// profiles are never accepted. No completed score is imported.
import type { LoadedRelease } from "./catalog-provider.js";
import { assertConsistent, GradeError } from "./grading.js";
import type { ChoiceId, PlannedSlot, RunState } from "./selection.js";
import { NOVA_QUESTION_COUNT, NOVA_SKILLS, type NovaSetup } from "../../validators/nova.validators.js";

export type LegacyCode = "UNSUPPORTED_CHECKPOINT" | "INVALID_REQUEST";
export class LegacyError extends Error {
  constructor(readonly code: LegacyCode) {
    super(code);
    this.name = "LegacyError";
  }
}

export type LegacyImport = {
  runId: string;
  legacy: { releaseId: string; digest: string };
  setup: NovaSetup;
  order: [string, ChoiceId, ChoiceId, ChoiceId, ChoiceId][];
  picks: ChoiceId[];
};

/** Items this release can resume for a historical edition, or null if unsupported. */
export function legacyItems(release: LoadedRelease, edition: { releaseId: string; digest: string }): ReadonlySet<string> | null {
  if (release.manifest.sourceDigest === edition.digest && release.manifest.releaseId === edition.releaseId) {
    return new Set(release.items.keys());
  }
  const listed = release.manifest.legacy?.find(e => e.digest === edition.digest && e.releaseId === edition.releaseId);
  return listed ? new Set(listed.items) : null;
}

export function importLegacy(release: LoadedRelease, input: LegacyImport): RunState {
  if (input.setup.focus !== undefined) throw new LegacyError("INVALID_REQUEST");
  const allowed = legacyItems(release, input.legacy);
  if (!allowed) throw new LegacyError("UNSUPPORTED_CHECKPOINT");
  const total = NOVA_QUESTION_COUNT[input.setup.mode];
  if (input.order.length !== total || input.picks.length > total) throw new LegacyError("INVALID_REQUEST");
  const families = new Set<string>();
  const slots: PlannedSlot[] = input.order.map(([itemId, ...choiceIds], i) => {
    if (!allowed.has(itemId)) throw new LegacyError("UNSUPPORTED_CHECKPOINT");
    const item = release.items.get(itemId);
    if (!item) throw new LegacyError("UNSUPPORTED_CHECKPOINT");
    const skill = NOVA_SKILLS[Math.floor((i * NOVA_SKILLS.length) / total)];
    if (item.grade !== input.setup.grade || item.challenge !== input.setup.challenge || item.skill !== skill) {
      throw new LegacyError("INVALID_REQUEST");
    }
    if (families.has(item.familyId) || new Set(choiceIds).size !== 4) throw new LegacyError("INVALID_REQUEST");
    families.add(item.familyId);
    return { itemId, revision: item.revision, familyId: item.familyId, skill, choiceIds };
  });
  if (input.picks.some((pick, i) => !slots[i].choiceIds.includes(pick))) throw new LegacyError("INVALID_REQUEST");
  const state: RunState = {
    v: 1,
    runId: input.runId,
    release: { releaseId: release.ref.releaseId, manifestHash: release.ref.manifestHash },
    setup: input.setup,
    slots,
    picks: [...input.picks],
    status: input.picks.length === total ? "completed" : "active",
  };
  try {
    assertConsistent(release, state);
  } catch (error) {
    if (error instanceof GradeError) throw new LegacyError("INVALID_REQUEST");
    throw error;
  }
  return state;
}
