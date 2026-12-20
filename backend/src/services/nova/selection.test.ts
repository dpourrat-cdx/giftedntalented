import { describe, expect, it } from "vitest";
import { NOVA_CHALLENGES, NOVA_SKILLS, type NovaSetup, novaPublicQuestion, findSolutionDisclosure } from "../../validators/nova.validators.js";
import { SYNTHETIC_EXPECTATION, syntheticExport } from "../../test/nova-synthetic.js";
import { loadExport, publishedV33Export } from "../../test/nova-release.js";
import {
  KeyedRandom,
  ShortPoolError,
  createRunState,
  layoutOf,
  publicQuestion,
  relevantHints,
  selectPlan,
  startSeed,
  type PlannedSlot,
} from "./selection.js";

const KEY = Buffer.from("synthetic-selection-seed-key-for-tests");
const RUN = "22222222-2222-4222-8222-222222222222";
const quick: NovaSetup = { grade: 3, mode: "quick", challenge: "standard", worldId: null, timed: false };
const full: NovaSetup = { grade: 3, mode: "full", challenge: "advanced", worldId: "space-mission", timed: true };
const release = await loadExport(syntheticExport(), SYNTHETIC_EXPECTATION);

function checkPlan(plan: PlannedSlot[], total: number) {
  expect(plan).toHaveLength(total);
  expect(new Set(plan.map(s => s.itemId)).size).toBe(total);
  expect(new Set(plan.map(s => s.familyId)).size).toBe(total);
  plan.forEach((slot, i) => {
    expect(slot.skill).toBe(NOVA_SKILLS[Math.floor((i * 8) / total)]);
    expect([...slot.choiceIds].sort()).toEqual(["c01", "c02", "c03", "c04"]);
  });
}

describe("keyed random stream", () => {
  it("is deterministic per key and seed, and differs otherwise", () => {
    const a = new KeyedRandom(KEY, "s");
    const b = new KeyedRandom(KEY, "s");
    const seq = (r: KeyedRandom) => Array.from({ length: 50 }, () => r.int(1000));
    expect(seq(a)).toEqual(seq(b));
    expect(seq(new KeyedRandom(KEY, "t"))).not.toEqual(seq(new KeyedRandom(KEY, "s")));
    expect(seq(new KeyedRandom(Buffer.from("other"), "s"))).not.toEqual(seq(new KeyedRandom(KEY, "s")));
  });

  it("draws uniformly and shuffles to permutations", () => {
    const r = new KeyedRandom(KEY, "uniform");
    const counts = [0, 0, 0];
    for (let i = 0; i < 30_000; i++) counts[r.int(3)]++;
    for (const c of counts) expect(Math.abs(c - 10_000)).toBeLessThan(500);
    const orders = new Set(Array.from({ length: 400 }, () => r.shuffle(["c01", "c02", "c03", "c04"]).join()));
    expect(orders.size).toBe(24);
    expect(() => r.int(0)).toThrow(RangeError);
  });
});

describe("selection on a synthetic release", () => {
  it("plans legal Quick and Full runs without keys", () => {
    for (const [setup, chapterSize, total] of [[quick, undefined, 8], [full, 4, 32], [full, undefined, 64]] as const) {
      const state = createRunState(release, RUN, setup, undefined, KEY, chapterSize);
      checkPlan(state.slots, total);
      expect(state).toMatchObject({ v: 1, picks: [], status: "active", release: { manifestHash: release.ref.manifestHash } });
      expect(JSON.stringify(state)).not.toMatch(/answerId|explanation|prompt|correct/);
      expect(layoutOf(state)).toEqual(NOVA_SKILLS.map(skill => ({ skill, count: total / 8 })));
    }
  });

  it("returns the identical plan for an identical start and a different one otherwise", () => {
    const first = createRunState(release, RUN, full, { full: [] }, KEY);
    expect(createRunState(release, RUN, full, { full: [] }, KEY)).toEqual(first);
    expect(createRunState(release, "33333333-3333-4333-8333-333333333333", full, undefined, KEY).slots).not.toEqual(first.slots);
    expect(startSeed(RUN, full, undefined, "h")).toBe(startSeed(RUN, full, { quick: [], full: [] }, "h"));
    expect(JSON.parse(startSeed(RUN, full, undefined, "h"))).toEqual([
      "nova-start-1", RUN, "h", 3, "full", "advanced", "space-mission", true, [], [],
    ]);
    expect(startSeed(RUN, full, undefined, "h", 4)).not.toBe(startSeed(RUN, full, undefined, "h"));
  });

  it("prefers unseen families, then the oldest in this mode, then in the other mode", () => {
    const cell = release.cells.get("3/standard/Verbal")!.map(i => i.familyId);
    // All but two families seen in Quick; one of those two seen in Full.
    const quickHistory = cell.slice(2);
    const plan = selectPlan(release, quick, { quick: quickHistory, full: [cell[1]] }, new KeyedRandom(KEY, "a"));
    expect(plan[0].familyId).toBe(cell[0]);
    // Everything seen in Quick: the oldest entry wins.
    const all = selectPlan(release, quick, { quick: [cell[4], ...cell.filter(f => f !== cell[4])] }, new KeyedRandom(KEY, "b"));
    expect(all[0].familyId).toBe(cell[4]);
  });

  it("ignores hints for other partitions or unknown families and bounds them", () => {
    const other = release.cells.get("1/standard/Math")!.map(i => i.familyId);
    const mine = release.cells.get("3/standard/Math")!.map(i => i.familyId);
    expect(relevantHints(release, quick, { quick: [...other, "unknown-family", mine[0]], full: other })).toEqual({ quick: [mine[0]], full: [] });
  });

  it("exhausts every item of a Quick cell before repeating", () => {
    const seen: string[] = [];
    const families = new Set<string>();
    for (let run = 0; run < SYNTHETIC_EXPECTATION.perCell; run++) {
      const plan = selectPlan(release, quick, { quick: seen.slice(-336) }, new KeyedRandom(KEY, "rot" + run));
      for (const slot of plan) { families.add(slot.familyId); seen.push(slot.familyId); }
    }
    expect(families.size).toBe(8 * SYNTHETIC_EXPECTATION.perCell);
  });

  it("fails explicitly on a short pool instead of repeating or changing level", async () => {
    const short = await loadExport(syntheticExport({ grades: [3], perCell: 7, locales: ["en", "fr"] }, "short-2026-12", "short"),
      { grades: [3], perCell: 7, locales: ["en", "fr"] });
    expect(() => createRunState(short, RUN, full, undefined, KEY)).toThrow(ShortPoolError);
    expect(() => createRunState(short, RUN, quick, undefined, KEY)).not.toThrow();
  });

  it("builds public questions from an allowlist only", () => {
    const state = createRunState(release, RUN, quick, undefined, KEY);
    const question = publicQuestion(release, 0, state.slots[0]);
    expect(novaPublicQuestion.safeParse(question).success).toBe(true);
    expect(findSolutionDisclosure(question)).toEqual([]);
    expect(Object.keys(question.locales)).toEqual(["en", "fr"]);
    expect(() => publicQuestion(release, 0, { ...state.slots[0], revision: 99 })).toThrow(/not in the pinned release/);
    expect(() => publicQuestion(release, 0, { ...state.slots[0], itemId: "nq-missing" })).toThrow(/not in the pinned release/);
  });
});

describe("selection on the published v33 release (all 15 partitions)", () => {
  const v33Promise = loadExport(publishedV33Export(), { grades: [1, 2, 3, 4, 5], perCell: 42, locales: ["en", "fr"] });

  it("plans legal Quick and Full runs for every grade and difficulty, and rejects nothing valid", async () => {
    const v33 = await v33Promise;
    const worlds: Record<number, string> = { 1: "enchanted-forest", 2: "pirate-treasure", 3: "sky-buffalo", 4: "glassback-whale", 5: "two-skies" };
    for (const grade of [1, 2, 3, 4, 5]) for (const challenge of NOVA_CHALLENGES) {
      checkPlan(createRunState(v33, RUN, { grade, mode: "quick", challenge, worldId: null, timed: false }, undefined, KEY).slots, 8);
      const setup: NovaSetup = { grade, mode: "full", challenge, worldId: worlds[grade], timed: false };
      for (const [chapterSize, total] of [[4, 32], [undefined, 64]] as const) {
        const plan = createRunState(v33, RUN, setup, undefined, KEY, chapterSize).slots;
        checkPlan(plan, total);
        expect(plan.every(slot => v33.items.get(slot.itemId)?.grade === grade && v33.items.get(slot.itemId)?.challenge === challenge)).toBe(true);
      }
    }
  });

  it("uses all 336 items of each partition across 42 Quick runs, then 5 Full + 2 Quick", async () => {
    const v33 = await v33Promise;
    for (const grade of [1, 2, 3, 4, 5]) for (const challenge of NOVA_CHALLENGES) {
      const setup: NovaSetup = { grade, mode: "quick", challenge, worldId: null, timed: false };
      const seen: string[] = [];
      for (let run = 0; run < 42; run++) seen.push(...selectPlan(v33, setup, { quick: seen.slice(-336) }, new KeyedRandom(KEY, `${grade}${challenge}${run}`)).map(s => s.familyId));
      expect(new Set(seen).size).toBe(336);
    }
    const fullSetup: NovaSetup = { grade: 2, mode: "full", challenge: "standard", worldId: "pirate-treasure", timed: true };
    const fullSeen: string[] = [];
    for (let run = 0; run < 5; run++) fullSeen.push(...selectPlan(v33, fullSetup, { full: fullSeen.slice(-336) }, new KeyedRandom(KEY, "f" + run)).map(s => s.familyId));
    expect(new Set(fullSeen).size).toBe(320);
    const quickSeen: string[] = [];
    const qs: NovaSetup = { grade: 2, mode: "quick", challenge: "standard", worldId: null, timed: false };
    for (let run = 0; run < 2; run++) quickSeen.push(...selectPlan(v33, qs, { quick: quickSeen, full: fullSeen.slice(-336) }, new KeyedRandom(KEY, "q" + run)).map(s => s.familyId));
    expect(new Set([...fullSeen, ...quickSeen]).size).toBe(336);
  });
});
