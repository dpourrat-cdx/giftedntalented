import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { NOVA_CHALLENGES, NOVA_SKILLS } from "../../validators/nova.validators.js";
import {
  CatalogError,
  type CatalogExport,
  type CatalogManifest,
  type Expectation,
  type SourceRelease,
  V33_EXPECTATION,
  canonicalJson,
  compareExports,
  compareHistorical,
  compareWithSource,
  exportRelease,
  partitionMapDigest,
  publicSummary,
  sha256,
  verifyExport,
} from "./catalog-release.js";

// ---------- synthetic release (no real content) ----------

const EXPECT: Expectation = { grades: [1], perCell: 2, locales: ["en", "fr"] };
type Q = Record<string, unknown> & { itemId: string; choices: { id: string; text: string }[] };

function syntheticQuestions(): Q[] {
  return NOVA_CHALLENGES.flatMap(challenge => NOVA_SKILLS.flatMap(skill => [0, 1].map(n => {
    const id = `nq-syn-1-${challenge}-${skill.toLowerCase()}-${n}`;
    return {
      itemId: id, revision: 1, familyId: `syn-${challenge}-${skill.toLowerCase()}-${n}`, grade: 1, challenge, skill,
      prompt: `Prompt ${id}?`, stimulus: n ? null : "Look closely.", explanation: `Because ${id}.`, answerId: "c03",
      choices: ["one", "two", "three", "four"].map((text, i) => ({ id: "c0" + (i + 1), text: `${text} ${n}` })),
      fr: { prompt: `Question ${id} ?`, stimulus: n ? null : "Regarde bien.", explanation: `Parce que ${id}.`,
        choices: { c01: `un ${n}`, c02: `deux ${n}`, c03: `trois ${n}`, c04: `quatre ${n}` } },
    };
  })));
}

function sourceFrom(questions: Q[], releaseId = "synthetic-2026-12"): SourceRelease {
  const parts: Record<string, string> = {};
  const bodies = new Map<string, Buffer>();
  for (const challenge of NOVA_CHALLENGES) {
    const body = Buffer.from(JSON.stringify({ releaseId, questions: questions.filter(q => q.challenge === challenge) }));
    parts[`1/${challenge}`] = sha256(body);
    bodies.set(sha256(body), body);
  }
  return { manifest: { releaseId, digest: partitionMapDigest(parts), grades: [1], parts }, bodies };
}

function diagnosticsOf(fn: () => unknown): string[] {
  try { fn(); } catch (error) { if (error instanceof CatalogError) return error.diagnostics; throw error; }
  return [];
}
const mutate = (fn: (qs: Q[]) => void) => { const qs = syntheticQuestions(); fn(qs); return sourceFrom(qs); };

describe("synthetic catalog export", () => {
  it("exports deterministically and keeps the source digest separate from the manifest hash", () => {
    const a = exportRelease(sourceFrom(syntheticQuestions()), EXPECT);
    const b = exportRelease(sourceFrom(syntheticQuestions()), EXPECT);
    expect(compareExports(a, b)).toEqual([]);
    expect(a.manifestHash).toMatch(/^[a-f0-9]{64}$/);
    expect(a.manifestHash).not.toBe(a.manifest.sourceDigest);
    expect(publicSummary(a)).toMatchObject({ partitions: 3, items: 48, cells: 24, perCell: 2, locales: ["en", "fr"] });
    expect(verifyExport(a, a.manifestHash, EXPECT)).toHaveLength(48);
    expect(compareWithSource(verifyExport(a, a.manifestHash, EXPECT), syntheticQuestions())).toEqual([]);
    expect(JSON.stringify(publicSummary(a))).not.toMatch(/prompt|explanation|answerId|nq-syn/);
  });

  it.each([
    ["bad key", (qs: Q[]) => { qs[0].answerId = "c09"; }, /source key is not a choice/],
    ["source on hold", (qs: Q[]) => { qs[0].status = "held"; }, /held or revoked/],
    ["hold reason", (qs: Q[]) => { qs[0].hold = "awaiting review"; }, /held or revoked/],
    ["revoked source", (qs: Q[]) => { qs[0].status = "revoked"; }, /held or revoked/],
    ["missing choices", (qs: Q[]) => { qs[0].choices = null as never; }, /source choices/],
    ["invalid family", (qs: Q[]) => { qs[0].familyId = ""; }, /invalid family/],
    ["invalid revision", (qs: Q[]) => { qs[0].revision = 1_000_001; }, /invalid revision/],
    ["numeric prompt", (qs: Q[]) => { qs[0].prompt = 123; }, /invalid en/],
    ["oversized label", (qs: Q[]) => { qs[0].choices[0].text = "A".repeat(201); }, /invalid en/],
    ["oversized explanation", (qs: Q[]) => { qs[0].explanation = "A".repeat(2001); }, /invalid en/],
    ["held revision", null, /held or revoked revision/],
    ["ambiguous mapping", (qs: Q[]) => { qs[1].choices[1].text = " ONE  1 "; }, /ambiguous choices/],
    ["duplicate family", (qs: Q[]) => { qs[2].familyId = qs[3].familyId as string; }, /duplicate family/],
    ["duplicate item", (qs: Q[]) => { qs[4].itemId = qs[5].itemId; }, /duplicate item/],
    ["missing translation", (qs: Q[]) => { delete qs[6].fr; }, /missing locale fr/],
    ["missing translated choice", (qs: Q[]) => { delete (qs[7].fr as { choices: Record<string, string> }).choices.c04; }, /fr choices not keyed/],
    ["short cell", (qs: Q[]) => { qs.splice(8, 1); }, /items, expected 2/],
    ["unexpected cell", (qs: Q[]) => { qs[9].skill = "Music"; }, /unexpected cell/],
    ["solution in stimulus", (qs: Q[]) => { qs[0].stimulus = "Answer: three 0"; }, /stimulus discloses the solution/],
    ["empty explanation", (qs: Q[]) => { qs[10].explanation = "  "; }, /en empty explanation/],
  ])("rejects a %s with a private diagnostic", (_, change, pattern) => {
    const held = change ? undefined : new Set(["nq-syn-1-standard-verbal-0@1"]);
    const source = change ? mutate(change) : sourceFrom(syntheticQuestions());
    const diagnostics = diagnosticsOf(() => exportRelease(source, EXPECT, held));
    expect(diagnostics.some(d => pattern.test(d)), diagnostics.join("\n")).toBe(true);
  });

  it.each<[string, (m: CatalogManifest) => void]>([
    ["world map", m => { m.worldMap.worlds = {}; }],
    ["skills", m => { m.skills.reverse(); }],
    ["locale set", m => { m.locales.push("fr"); }],
    ["cell depth", m => { m.perCell = 0; }],
    ["grade list", m => { m.grades = [2]; }],
    ["challenge list", m => { m.challenges.pop(); }],
    ["extra partition", m => { m.partitions["6/standard"] = m.partitions["1/standard"]; }],
    ["unknown historical edition", m => { m.legacy = [{ releaseId: "not-a-release", digest: "a".repeat(64), items: [] }]; }],
  ])("rejects a correctly hashed but incompatible %s", (_, mutateManifest) => {
    const e = exportRelease(sourceFrom(syntheticQuestions()), EXPECT);
    mutateManifest(e.manifest);
    e.manifestHash = sha256(canonicalJson(e.manifest));
    expect(() => verifyExport(e, e.manifestHash, EXPECT)).toThrow(CatalogError);
  });

  it("rejects an internally consistent source that differs from the selected release", () => {
    const source = sourceFrom(syntheticQuestions());
    const pinned = { ...EXPECT, source: { releaseId: source.manifest.releaseId, digest: "a".repeat(64) } };
    expect(() => exportRelease(source, pinned)).toThrow(CatalogError);
    const e = exportRelease(source, EXPECT);
    expect(() => verifyExport(e, e.manifestHash, pinned)).toThrow(CatalogError);
  });

  it("never treats a changed family or repeated choice as a compatible original", () => {
    const e = exportRelease(sourceFrom(syntheticQuestions()), EXPECT);
    const historical = syntheticQuestions().slice(0, 2);
    historical[0].familyId = "other";
    historical[1].choices[3] = historical[1].choices[0];
    expect(compareHistorical(historical, verifyExport(e, e.manifestHash, EXPECT)))
      .toMatchObject({ unchanged: 0, changed: 2 });
  });

  it("rejects corrupt or substituted source partitions", () => {
    const source = sourceFrom(syntheticQuestions());
    const [hash] = source.bodies.keys();
    source.bodies.set(hash, Buffer.from("{not json"));
    expect(diagnosticsOf(() => exportRelease(source, EXPECT))).toEqual(expect.arrayContaining([expect.stringMatching(/hash mismatch/)]));

    const corrupt = Buffer.from("{not json");
    const relabelled = sourceFrom(syntheticQuestions());
    const key = "1/standard";
    relabelled.bodies.set(sha256(corrupt), corrupt);
    relabelled.manifest.parts[key] = sha256(corrupt);
    relabelled.manifest.digest = partitionMapDigest(relabelled.manifest.parts);
    expect(diagnosticsOf(() => exportRelease(relabelled, EXPECT))).toEqual(expect.arrayContaining(["1/standard: corrupt partition"]));

    const tampered = sourceFrom(syntheticQuestions());
    tampered.manifest.parts["1/advanced"] = tampered.manifest.parts["1/standard"];
    expect(diagnosticsOf(() => exportRelease(tampered, EXPECT))).toEqual(expect.arrayContaining(["source: partition map digest mismatch"]));
  });

  it("fails verification for a swapped partition, a changed choice or an unpinned manifest", () => {
    const good = exportRelease(sourceFrom(syntheticQuestions()), EXPECT);
    const swapped: CatalogExport = { ...good, files: new Map(good.files) };
    swapped.files.set("1/standard", good.files.get("1/advanced")!);
    swapped.files.set("1/advanced", good.files.get("1/standard")!);
    expect(diagnosticsOf(() => verifyExport(swapped, good.manifestHash, EXPECT)).join("\n")).toMatch(/hash or length mismatch/);

    const changed = exportRelease(mutate(qs => { qs[0].choices[0].text = "uno 0"; }), EXPECT);
    expect(compareExports(good, changed)).toEqual(expect.arrayContaining(["manifest hash differs", expect.stringMatching(/item differs/)]));
    expect(compareWithSource(verifyExport(changed, changed.manifestHash, EXPECT), syntheticQuestions()))
      .toEqual(["nq-syn-1-standard-verbal-0: en.choice c01 differs"]);
    expect(diagnosticsOf(() => verifyExport(good, "0".repeat(64), EXPECT))).toEqual(["manifest hash does not match the pinned release"]);

    // A relabelled partition whose own hash was recomputed is still caught.
    const relabel = JSON.parse(good.files.get("1/standard")!.toString("utf8"));
    relabel.partition = "1/advanced";
    const body = Buffer.from(canonicalJson(relabel));
    const forged: CatalogExport = { manifest: structuredClone(good.manifest), manifestHash: "", files: new Map(good.files) };
    forged.files.set("1/standard", body);
    forged.manifest.partitions["1/standard"] = { ...forged.manifest.partitions["1/standard"], sha256: sha256(body), bytes: body.length };
    forged.manifestHash = sha256(canonicalJson(forged.manifest));
    expect(diagnosticsOf(() => verifyExport(forged, forged.manifestHash, EXPECT))).toContain("1/standard: partition swapped or relabelled");
  });

  it("reports which historical items are unchanged without remapping changed ones", () => {
    const items = verifyExport(...(() => { const e = exportRelease(sourceFrom(syntheticQuestions()), EXPECT); return [e, e.manifestHash, EXPECT] as const; })());
    const historical = syntheticQuestions().slice(0, 5).map(({ fr: _fr, ...q }) => q as Q);
    historical[1] = { ...historical[1], revision: 2 };
    historical[2] = { ...historical[2], itemId: "nq-syn-retired" };
    const report = compareHistorical(historical, items);
    expect(report).toMatchObject({ total: 5, unchanged: 3, changed: 1, missing: 1 });
    expect(report.diagnostics).toHaveLength(2);
  });

  it("canonical JSON sorts keys and drops undefined values", () => {
    expect(canonicalJson({ b: 1, a: [{ d: undefined, c: "x" }] })).toBe('{"a":[{"c":"x"}],"b":1}');
  });
});

// ---------- public v33 release (already published; counts only) ----------

describe("v33 practice release export", () => {
  const dataDir = path.resolve(import.meta.dirname, "../../../../nova/data");
  const read = (): SourceRelease => {
    const manifest = JSON.parse(readFileSync(path.join(dataDir, "catalog.json"), "utf8"));
    const bodies = new Map<string, Buffer>(Object.values<string>(manifest.parts).map(h => [h, readFileSync(path.join(dataDir, h + ".json"))]));
    return { manifest, bodies };
  };

  it("exports 5,040 items in 120 cells of 42, twice, with identical bytes and full source parity", () => {
    const first = exportRelease(read());
    const second = exportRelease(read());
    expect(compareExports(first, second)).toEqual([]);
    expect(publicSummary(first)).toMatchObject({
      releaseId: "practice-2026-12-v2",
      sourceDigest: "cdf034dba2d7225fd35f80aa7426ac0b5c0d6e67e80b8c729ef2b986908aa36d",
      partitions: 15, items: 5040, cells: 120, perCell: V33_EXPECTATION.perCell, locales: ["en", "fr"],
    });
    const items = verifyExport(first, first.manifestHash);
    expect(new Set(items.map(i => i.familyId)).size).toBe(5040);
    const source = read();
    const questions = [...source.bodies.values()].flatMap(b => JSON.parse(b.toString("utf8")).questions);
    expect(compareWithSource(items, questions)).toEqual([]);
  });
});
