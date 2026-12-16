// @vitest-environment jsdom
// US01 (#166): freeze the v33 baseline before any question-backend change.
// The save fixtures were generated once with the shipped v33 modules and a
// synthetic bank; they must keep reopening with the shipped decoder.
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { skills } from "../../nova/v/20f8108aecf3b9aac2b23bb9773a178be2cc475edcc5b0aa7a12144c063926b9/js/core/catalog.js";
import { endingIndex, result, transition } from "../../nova/v/20f8108aecf3b9aac2b23bb9773a178be2cc475edcc5b0aa7a12144c063926b9/js/core/session.js";
import { restoreRun, savedGames } from "../../nova/v/20f8108aecf3b9aac2b23bb9773a178be2cc475edcc5b0aa7a12144c063926b9/js/core/progress.js";
import {
  auditCatalog,
  compareLive,
  inventoryHash,
  partitionMapDigest,
  sha256,
  staticInventory,
} from "../../scripts/nova/baseline-audit.mjs";

const repoRoot = path.resolve(import.meta.dirname, "../..");
const fixtures = JSON.parse(readFileSync(path.join(import.meta.dirname, "fixtures/nova-v33-saves.json"), "utf8"));
const PINNED_INVENTORY = "f5f6efeb13583699696a91b99bf2778c144a1ed78c42cafda2b94e785dea75f2";
const PINNED_DIGEST = "cdf034dba2d7225fd35f80aa7426ac0b5c0d6e67e80b8c729ef2b986908aa36d";

type Fixture = (typeof fixtures.cases)[number];
const config = { digest: fixtures.digest, releaseId: fixtures.releaseId };

const syntheticBank = (grade: number) => skills.flatMap((skill: string) => Array.from({ length: 8 }, (_, i) => ({
  itemId: `nq-g${grade}-syn-${skill.toLowerCase()}-${i}`,
  familyId: `syn-g${grade}-${skill.toLowerCase()}-${i}`,
  revision: 1, grade, challenge: "standard", skill, prompt: "Synthetic prompt", stimulus: null,
  choices: ["c01", "c02", "c03", "c04"].map(id => ({ id, text: "Choice " + id })),
  answerId: fixtures.syntheticBank.answerId, explanation: "Synthetic explanation.", status: "approved",
})));

function install(fixture: Fixture) {
  localStorage.clear();
  localStorage.setItem(fixture.key, JSON.stringify(fixture.record));
}

afterEach(() => localStorage.clear());

describe("v33 pre-upgrade save fixtures", () => {
  it("covers guest and sibling scopes at every resumable state", () => {
    const states = new Set(fixtures.cases.map((c: Fixture) => c.expect.state));
    for (const state of ["intro", "question", "feedback", "chapter", "ending"]) expect(states).toContain(state);
    expect(fixtures.cases.some((c: Fixture) => c.scope === "")).toBe(true);
    expect(fixtures.cases.some((c: Fixture) => c.scope.startsWith("nova-quest:player:v2:"))).toBe(true);
    expect(fixtures.digest).toBe(PINNED_DIGEST);
    // Synthetic only: no real item IDs, text or profile data.
    expect(JSON.stringify(fixtures)).not.toMatch(/nq-g\d-(?!syn-)/);
  });

  for (const fixture of fixtures.cases as Fixture[]) {
    it(`reopens ${fixture.name} with the shipped v33 decoder`, () => {
      install(fixture);
      const [game] = savedGames(config, fixture.scope);
      expect(game).toBeTruthy();
      expect(game.last).toBe(fixture.expect.last);
      expect(game.best).toBe(fixture.expect.best);
      if (fixture.record.pending === null) {
        expect(game.pending).toBeNull();
        expect(fixture.expect.correct).toBe(fixture.record.last);
        return;
      }
      const run = restoreRun(game, syntheticBank(fixture.record.grade));
      expect(run.state).toBe(fixture.expect.state);
      expect(run.slot).toBe(fixture.expect.slot);
      expect(run.remaining).toBe(fixture.expect.remaining);
      expect(run.answers).toHaveLength(fixture.expect.answered);
      expect(result(run).correct).toBe(fixture.expect.correct);
      expect(run.questions[0].itemId).toBe(fixture.expect.firstOrder[0]);
      expect(run.questions[0].choices.map((c: { id: string }) => c.id)).toEqual(fixture.expect.firstOrder.slice(1));
      // The pinned choice order survives; every pick is re-scored, not trusted.
      run.questions.forEach((q: { itemId: string; choices: { id: string }[] }, i: number) => {
        expect([q.itemId, ...q.choices.map(c => c.id)]).toEqual(fixture.record.pending.order[i]);
      });
    });
  }

  it("records the expected book ending for the final feedback and the completed run", () => {
    const final = fixtures.cases.find((c: Fixture) => c.name === "guest-full-final-feedback");
    install(final);
    const run = restoreRun(savedGames(config)[0], syntheticBank(3));
    const ending = transition(run, { type: "continue", runId: run.id, slot: run.slot });
    expect(ending.state).toBe("ending");
    // 59/64 = 92% -> tier index 3 (55-60 correct).
    expect(endingIndex(ending)).toBe(3);
    const completed = fixtures.cases.find((c: Fixture) => c.name === "guest-full-completed");
    // 50/64 = 78% -> tier index 2 (48-54 correct).
    expect([60, 75, 85, 95, 101].findIndex(limit => Math.round(100 * completed.expect.correct / 64) < limit)).toBe(2);
  });

  it("documents the upgrade risk: a new digest drops the unfinished run but keeps scores", () => {
    for (const fixture of fixtures.cases as Fixture[]) {
      install(fixture);
      const [game] = savedGames({ digest: "0".repeat(64), releaseId: fixtures.releaseId }, fixture.scope);
      if (fixture.record.last === null) expect(game).toBeUndefined();
      else expect(game).toMatchObject({ last: fixture.record.last, pending: null });
    }
  });

  it("does not resume a guest save inside a sibling scope", () => {
    const guest = fixtures.cases.find((c: Fixture) => c.name === "guest-full-question");
    install(guest);
    expect(savedGames(config, "nova-quest:player:v2:5e1f0c3a-0000-4000-8000-00000000c0de:")).toEqual([]);
  });
});

describe("baseline audit script", () => {
  it("reproduces the pinned static inventory and catalog identity", async () => {
    const inventory = await staticInventory(repoRoot);
    expect(Object.keys(inventory)).toHaveLength(799);
    expect(inventoryHash(inventory)).toBe(PINNED_INVENTORY);
    const catalog = await auditCatalog(repoRoot);
    expect(catalog.errors).toEqual([]);
    expect(catalog.digest).toBe(PINNED_DIGEST);
    expect(catalog.totals).toMatchObject({
      partitions: 15, questions: 5040, uniqueItems: 5040, uniqueFamilies: 5040,
      cells: 120, minPerCell: 42, maxPerCell: 42, bytes: 4398234,
    });
    // Sanitized: counts and hashes only.
    expect(JSON.stringify(catalog)).not.toMatch(/prompt|explanation|answerId|choices/);
  });

  it("fails closed on a tampered partition, key or locale", async () => {
    const real = (await import("node:fs/promises")).readFile;
    const dataDir = path.join(repoRoot, "nova", "data");
    const manifest = JSON.parse(readFileSync(path.join(dataDir, "catalog.json"), "utf8"));
    const target = manifest.parts["3/standard"];
    const tamper = (mutate: (bank: { questions: Record<string, unknown>[] }) => void) =>
      async (file: string) => {
        if (!file.endsWith(target + ".json")) return real(file);
        const bank = JSON.parse(String(await real(file, "utf8")));
        mutate(bank);
        return Buffer.from(JSON.stringify(bank));
      };

    const badKey = await auditCatalog(repoRoot, { readFileImpl: tamper(b => { b.questions[0].answerId = "c09"; }) });
    expect(badKey.errors).toEqual(expect.arrayContaining(["3/standard: file hash mismatch", expect.stringMatching(/key is not a choice/)]));
    const noFr = await auditCatalog(repoRoot, { readFileImpl: tamper(b => { delete b.questions[1].fr; }) });
    expect(noFr.errors).toEqual(expect.arrayContaining([expect.stringMatching(/incomplete fr locale/)]));
    const dupe = await auditCatalog(repoRoot, { readFileImpl: tamper(b => { b.questions[2].itemId = b.questions[3].itemId; }) });
    expect(dupe.errors).toEqual(expect.arrayContaining([expect.stringMatching(/duplicate item/)]));
  });

  it("verifies the partition map digest independently of order", () => {
    const parts = { "2/x": "b", "1/x": "a" };
    expect(partitionMapDigest(parts)).toBe(partitionMapDigest({ "1/x": "a", "2/x": "b" }));
    expect(partitionMapDigest(parts)).not.toBe(partitionMapDigest({ "1/x": "a", "2/x": "c" }));
  });

  it("rejects recomputed hashes for a missing grade or short cell", async () => {
    const dir = path.join(repoRoot, "nova", "data");
    const manifest = JSON.parse(readFileSync(path.join(dir, "catalog.json"), "utf8"));
    const original = JSON.parse(readFileSync(path.join(dir, manifest.parts["3/standard"] + ".json"), "utf8"));
    const short = Buffer.from(JSON.stringify({ ...original, questions: original.questions.slice(1) }));
    const hash = sha256(short);
    manifest.parts["3/standard"] = hash;
    manifest.grades.pop();
    for (const key of Object.keys(manifest.parts)) if (key.startsWith("5/")) delete manifest.parts[key];
    manifest.digest = partitionMapDigest(manifest.parts);
    const report = await auditCatalog(repoRoot, { readFileImpl: async (file: string) => {
      if (file.endsWith("catalog.json")) return Buffer.from(JSON.stringify(manifest));
      if (file.endsWith(hash + ".json")) return short;
      return readFileSync(file);
    } });
    expect(report.errors).toContain("unexpected baseline grades");
    expect(report.errors).toContain("unexpected baseline release");
    expect(report.errors).toContain("3/standard: wrong cell depth");
  });

  it("reports malformed rows by location, never by untrusted item text", async () => {
    const dir = path.join(repoRoot, "nova", "data");
    const manifest = JSON.parse(readFileSync(path.join(dir, "catalog.json"), "utf8"));
    const target = manifest.parts["1/standard"];
    const report = await auditCatalog(repoRoot, { readFileImpl: async (file: string) => {
      if (file.endsWith("catalog.json")) return Buffer.from(JSON.stringify(manifest));
      if (!file.endsWith(target + ".json")) return readFileSync(file);
      const bank = JSON.parse(readFileSync(file, "utf8"));
      bank.questions[0].itemId = "PRIVATE TEST TEXT";
      bank.questions[0].fr.choices.c02 = "";
      bank.questions[1] = null;
      return Buffer.from(JSON.stringify(bank));
    } });
    expect(report.errors.join(" ")).toMatch(/incomplete fr locale/);
    expect(report.errors.join(" ")).toMatch(/invalid question/);
    expect(JSON.stringify(report)).not.toContain("PRIVATE TEST TEXT");
  });

  it("compares deployed bytes using GET only and reports drift", async () => {
    const inventory = { "a.txt": sha256("a"), "b.txt": "x", "c.txt": "y" };
    const calls: { url: string; method: string }[] = [];
    const fetchImpl = (async (url: URL, init: RequestInit) => {
      calls.push({ url: String(url), method: String(init.method) });
      if (String(url).endsWith("c.txt")) return new Response("", { status: 404 });
      return new Response(String(url).endsWith("a.txt") ? "a" : "changed");
    }) as typeof fetch;
    const report = await compareLive("https://example.test/site", inventory, { fetchImpl, concurrency: 2 });
    expect(report).toMatchObject({ base: "https://example.test/site/", checked: 3, matched: 1, mismatched: ["b.txt"], missing: ["c.txt (404)"] });
    expect(calls.every(call => call.method === "GET" && call.url.startsWith("https://example.test/site/"))).toBe(true);
  });
});
