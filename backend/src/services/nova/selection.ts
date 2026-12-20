// Server-side question selection for Nova v2 runs (US05, epic #165).
//
// Eight skills in catalog order or one focused Quick skill, one
// cell per skill, unseen families first, then the oldest in the requested
// mode, then in the other mode; unique family and item per run; each set of
// four choices shuffled independently. Randomness is a deterministic, keyed
// stream so an identical start (same run UUID, setup, chapter size, hints and release)
// returns the identical plan. History is a preference, never authority.
import { createHmac } from "node:crypto";
import type { CatalogItem, Locale } from "./catalog-release.js";
import type { LoadedRelease } from "./catalog-provider.js";
import {
  NOVA_MAX_FAMILY_HINTS,
  NOVA_QUESTION_COUNT,
  NOVA_SKILLS,
  novaLayout,
  type NovaChapterSize,
  type NovaSetup,
} from "../../validators/nova.validators.js";

export type ChoiceId = "c01" | "c02" | "c03" | "c04";
export type Hints = { quick?: string[]; full?: string[] };

/** One planned slot. Contains no key, verdict or explanation. */
export type PlannedSlot = { itemId: string; revision: number; familyId: string; skill: string; choiceIds: ChoiceId[] };

/** Answer-key-free run state; US07 signs it into the receipt. */
export type RunState = {
  v: 1;
  runId: string;
  release: { releaseId: string; manifestHash: string };
  setup: NovaSetup;
  slots: PlannedSlot[];
  picks: ChoiceId[];
  status: "active" | "completed" | "timed-out";
  /** Server time (milliseconds) when the run started; bounds early timeouts (US18). */
  startedAt?: number;
};

export class ShortPoolError extends Error {
  constructor(readonly cell: string) {
    super("Short question pool");
    this.name = "ShortPoolError";
  }
}

/**
 * Deterministic random stream: HMAC-SHA256(seedKey, seed || counter).
 * `int(n)` uses rejection sampling, so every value in [0, n) is equally likely.
 */
export class KeyedRandom {
  private buffer = Buffer.alloc(0);
  private offset = 0;
  private counter = 0;
  constructor(private readonly key: Buffer, private readonly seed: string) {}

  private next32(): number {
    if (this.offset + 4 > this.buffer.length) {
      this.buffer = createHmac("sha256", this.key).update(this.seed + "\u0000" + this.counter++).digest();
      this.offset = 0;
    }
    const value = this.buffer.readUInt32BE(this.offset);
    this.offset += 4;
    return value;
  }

  int(n: number): number {
    if (!Number.isInteger(n) || n < 1 || n > 2 ** 32) throw new RangeError("Invalid range");
    const limit = Math.floor(2 ** 32 / n) * n;
    for (;;) {
      const value = this.next32();
      if (value < limit) return value % n;
    }
  }

  shuffle<T>(items: readonly T[]): T[] {
    const copy = items.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = this.int(i + 1);
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }
}

/** Seed binds every input that may change the plan, in a canonical order. */
export function startSeed(runId: string, setup: NovaSetup, hints: Hints | undefined, manifestHash: string, chapterSize?: NovaChapterSize): string {
  return JSON.stringify([
    "nova-start-1", runId, manifestHash,
    setup.grade, setup.mode, setup.challenge, setup.worldId, setup.timed,
    hints?.quick ?? [], hints?.full ?? [],
    // Keep prior seeds byte-for-byte when optional inputs are absent.
    ...(chapterSize === undefined ? [] : [chapterSize]),
    ...(setup.focus === undefined ? [] : [setup.focus]),
  ]);
}

/** Keep only bounded hints that name families of this grade and difficulty. */
export function relevantHints(release: LoadedRelease, setup: NovaSetup, hints: Hints | undefined): Required<Hints> {
  const known = new Set<string>();
  for (const skill of NOVA_SKILLS) for (const item of release.cells.get(`${setup.grade}/${setup.challenge}/${skill}`) ?? []) known.add(item.familyId);
  const keep = (ids: string[] | undefined) => (ids ?? []).filter(id => known.has(id)).slice(-NOVA_MAX_FAMILY_HINTS);
  return { quick: keep(hints?.quick), full: keep(hints?.full) };
}

export function selectPlan(release: LoadedRelease, setup: NovaSetup, hints: Hints | undefined, random: KeyedRandom, chapterSize?: NovaChapterSize): PlannedSlot[] {
  const history = relevantHints(release, setup, hints);
  const rankMap = (ids: string[]) => new Map(ids.map((id, i) => [id, i + 1]));
  const own = rankMap(history[setup.mode]);
  const other = rankMap(history[setup.mode === "quick" ? "full" : "quick"]);
  const rank = (map: Map<string, number>, item: CatalogItem) => map.get(item.familyId) ?? 0;
  const compare = (a: CatalogItem, b: CatalogItem) => rank(own, a) - rank(own, b) || rank(other, a) - rank(other, b);
  const total = setup.mode === "full" && chapterSize !== undefined
    ? chapterSize * NOVA_SKILLS.length : NOVA_QUESTION_COUNT[setup.mode];
  const used = new Set<string>();
  const plan: PlannedSlot[] = [];
  for (const { skill, count: perSkill } of novaLayout(total, setup.focus)) {
    const cell = `${setup.grade}/${setup.challenge}/${skill}`;
    // Shuffle first, then a stable sort: equal ranks keep their random order.
    const ordered = random.shuffle(release.cells.get(cell) ?? []).sort(compare);
    let taken = 0;
    for (const item of ordered) {
      if (used.has("f:" + item.familyId) || used.has("i:" + item.itemId)) continue;
      used.add("f:" + item.familyId);
      used.add("i:" + item.itemId);
      plan.push({
        itemId: item.itemId, revision: item.revision, familyId: item.familyId, skill,
        choiceIds: random.shuffle(["c01", "c02", "c03", "c04"] as ChoiceId[]),
      });
      if (++taken === perSkill) break;
    }
    // A short pool is a catalog error, never a reason to repeat, drop a skill or change level.
    if (taken < perSkill) throw new ShortPoolError(cell);
  }
  return plan;
}

/** Build an unanswered question with an explicit allowlist: no key, verdict or explanation. */
export function publicQuestion(release: LoadedRelease, slot: number, planned: PlannedSlot) {
  const item = release.items.get(planned.itemId);
  if (item?.revision !== planned.revision) throw new Error("Planned item is not in the pinned release");
  const locales: Partial<Record<Locale, { prompt: string; stimulus: string | null; choices: Record<ChoiceId, string> }>> = {};
  for (const locale of release.manifest.locales) {
    const text = item.locales[locale];
    if (!text) throw new Error("Missing locale in the pinned release");
    locales[locale] = {
      prompt: text.prompt,
      stimulus: text.stimulus,
      choices: { c01: text.choices.c01, c02: text.choices.c02, c03: text.choices.c03, c04: text.choices.c04 },
    };
  }
  return { slot, itemId: item.itemId, revision: item.revision, skill: item.skill, choiceIds: [...planned.choiceIds], locales };
}

export function createRunState(release: LoadedRelease, runId: string, setup: NovaSetup, hints: Hints | undefined, seedKey: Buffer, chapterSize?: NovaChapterSize): RunState {
  const random = new KeyedRandom(seedKey, startSeed(runId, setup, hints, release.ref.manifestHash, chapterSize));
  return {
    v: 1,
    runId,
    release: { releaseId: release.ref.releaseId, manifestHash: release.ref.manifestHash },
    setup,
    slots: selectPlan(release, setup, hints, random, chapterSize),
    picks: [],
    status: "active",
  };
}

export const layoutOf = (state: RunState) =>
  novaLayout(state.slots.length, state.setup.focus);
