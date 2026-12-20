import express from "express";
import { exportJWK, generateKeyPair } from "jose";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { startRun, transition } from "../../../../nova/v/20f8108aecf3b9aac2b23bb9773a178be2cc475edcc5b0aa7a12144c063926b9/js/core/session.js";
import { SYNTHETIC_EXPECTATION, syntheticExport, syntheticSource } from "../../test/nova-synthetic.js";
import { loadExport, memorySource } from "../../test/nova-release.js";
import { createNovaRouter } from "../../routes/nova.routes.js";
import { DEFAULT_LOAD, NovaCatalogRegistry } from "./catalog-provider.js";
import { CatalogError, type CatalogExport, canonicalJson, exportRelease, sha256, verifyExport, V33_EXPECTATION } from "./catalog-release.js";
import { publishedV33Source } from "../../test/nova-release.js";
import { LegacyError, importLegacy, legacyItems } from "./legacy.js";
import { NovaReceiptCodec } from "./receipt.js";
import type { ChoiceId } from "./selection.js";
import { NOVA_LEGACY_EDITIONS, novaResumeResponse, type NovaSetup } from "../../validators/nova.validators.js";

const [V33, V32] = NOVA_LEGACY_EDITIONS.map(({ releaseId, digest }) => ({ releaseId, digest }));
const RUN = "66666666-6666-4666-8666-666666666666";
const source = publishedV33Source();
const bank = [...source.bodies.values()].flatMap(b => JSON.parse(b.toString("utf8")).questions);
// Only original IDs, checked against the sorted ID fingerprint from the published v32 bank.
const originalBank = bank.filter(q => q.itemId.startsWith("nq-g" + q.grade + "-"));
const v32Items = originalBank.map(q => q.itemId).sort();
const exported: CatalogExport = exportRelease(source, V33_EXPECTATION, undefined, [{ releaseId: V32.releaseId, digest: V32.digest, items: v32Items }]);
const release = await loadExport(exported, V33_EXPECTATION);

/** A pending game produced by the shipped v33 session code, as its save would record it. */
function v33Save(setup: NovaSetup, answers: number, seed = 7, pool = bank) {
  let s = seed;
  const random = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  let run = startRun({ ...setup, releaseId: V33.releaseId }, pool, random);
  for (let i = 0; i < answers; i++) {
    if (run.state === "intro") run = transition(run, { type: "begin", runId: run.id, slot: run.slot });
    const q = run.questions[run.slot];
    run = transition(run, { type: "answer", runId: run.id, slot: run.slot, choiceId: q.choices[i % 4].id });
    if (i < answers - 1) run = transition(run, { type: "continue", runId: run.id, slot: run.slot });
  }
  return {
    order: run.questions.map((q: { itemId: string; choices: { id: string }[] }) => [q.itemId, ...q.choices.map(c => c.id)]),
    picks: run.answers.map((a: { choiceId: string }) => a.choiceId) as ChoiceId[],
    verdicts: run.answers.map((a: { correct: boolean }) => a.correct),
  };
}
const quick: NovaSetup = { grade: 2, mode: "quick", challenge: "standard", worldId: null, timed: false };
const full: NovaSetup = { grade: 2, mode: "full", challenge: "standard", worldId: "pirate-treasure", timed: true };

describe("legacy import service", () => {
  it("resolves the editions this release can serve", () => {
    expect(legacyItems(release, V33)!.size).toBe(5040);
    expect(legacyItems(release, V32)!.size).toBe(960);
    expect(sha256(canonicalJson(v32Items))).toBe("ad84f485a4a4548fa7054cb942ab3c31eba2e1d9e44b45d53972e934df027e06");
    expect(legacyItems(release, { releaseId: "family-2026-12", digest: "0".repeat(64) })).toBeNull();
    expect(verifyExport(exported, exported.manifestHash).length).toBe(5040);
  });

  it.each(["missing item", "substituted item", "different answer key"])(
    "rejects a re-pinned historical release with a %s", change => {
      const manifest = structuredClone(exported.manifest);
      const files = new Map(exported.files);
      const ids = manifest.legacy![0].items;
      if (change === "different answer key") {
        const key = "1/standard";
        const partition = JSON.parse(files.get(key)!.toString("utf8"));
        const item = partition.items.find((q: { itemId: string }) => ids.includes(q.itemId));
        item.answerId = item.answerId === "c01" ? "c02" : "c01";
        const changed = Buffer.from(canonicalJson(partition));
        files.set(key, changed);
        manifest.partitions[key].sha256 = sha256(changed);
      } else {
        ids.pop();
        if (change === "substituted item") {
          ids.push(bank.find(q => !v32Items.includes(q.itemId)).itemId);
          ids.sort();
        }
      }
      const manifestHash = sha256(canonicalJson(manifest));
      expect(() => verifyExport({ manifest, manifestHash, files }, manifestHash)).toThrow(CatalogError);
    },
  );

  it("recomputes the shipped v33 verdicts exactly", () => {
    const save = v33Save(full, 20);
    const state = importLegacy(release, { runId: RUN, legacy: V33, setup: full, order: save.order as never, picks: save.picks });
    expect(state.picks).toEqual(save.picks);
    expect(state.status).toBe("active");
    state.picks.forEach((pick, i) => expect(release.items.get(state.slots[i].itemId)!.answerId === pick).toBe(save.verdicts[i]));
  });

  it.each([
    ["wrong partition", (o: string[][]) => { o[0] = [bank.find((q: { grade: number }) => q.grade === 4).itemId, ...o[0].slice(1)]; }, "INVALID_REQUEST"],
    ["wrong skill position", (o: string[][]) => { [o[0], o[1]] = [o[1], o[0]]; }, "INVALID_REQUEST"],
    ["unknown item", (o: string[][]) => { o[3] = ["nq-retired-item", ...o[3].slice(1)]; }, "UNSUPPORTED_CHECKPOINT"],
    ["duplicate option", (o: string[][]) => { o[2] = [o[2][0], "c01", "c01", "c02", "c03"]; }, "INVALID_REQUEST"],
    ["duplicate family", (o: string[][]) => { o[1] = [...o[0]]; }, "INVALID_REQUEST"],
  ])("rejects a %s", (_, mutate, code) => {
    const save = v33Save(quick, 3);
    mutate(save.order);
    expect(() => importLegacy(release, { runId: RUN, legacy: V33, setup: quick, order: save.order as never, picks: save.picks }))
      .toThrow(expect.objectContaining({ code }));
  });

  it("rejects malformed prefixes and items outside the verified v32 subset", () => {
    const save = v33Save(quick, 3);
    expect(() => importLegacy(release, { runId: RUN, legacy: V33, setup: quick, order: save.order as never, picks: [...save.picks.slice(0, 2), "c05" as ChoiceId] }))
      .toThrow(LegacyError);
    // A v33 order that includes any expansion item cannot be imported as v32.
    const other = v33Save({ ...quick, challenge: "advanced" }, 2);
    expect(() => importLegacy(release, { runId: RUN, legacy: V32, setup: { ...quick, challenge: "advanced" }, order: other.order as never, picks: other.picks }))
      .toThrow(expect.objectContaining({ code: "UNSUPPORTED_CHECKPOINT" }));
    const original = v33Save(quick, 3, 7, originalBank);
    const ok = importLegacy(release, { runId: RUN, legacy: V32, setup: quick, order: original.order as never, picks: original.picks });
    expect(ok.picks).toHaveLength(3);
  });

  it("refuses an edition the release does not serve", async () => {
    const synthetic = await loadExport(syntheticExport(), SYNTHETIC_EXPECTATION);
    const save = v33Save(quick, 1);
    expect(() => importLegacy(synthetic, { runId: RUN, legacy: V33, setup: quick, order: save.order as never, picks: save.picks }))
      .toThrow(expect.objectContaining({ code: "UNSUPPORTED_CHECKPOINT" }));
    expect(syntheticSource().manifest.digest).not.toBe(V33.digest);
  });
});

describe("POST /resume-legacy over local HTTP", async () => {
  const { privateKey } = await generateKeyPair("EdDSA", { crv: "Ed25519", extractable: true });
  const keys = [{ kid: "syn-a", state: "active" as const, jwk: (await exportJWK(privateKey)) as Record<string, string> }];
  async function server(mode: "ready" | "disabled" = "ready", publicReleases?: ReadonlySet<string>) {
    const registry = new NovaCatalogRegistry(mode === "disabled" ? { mode } : { mode, source: { kind: "file", dir: "/unused" },
      releases: [{ releaseId: exported.manifest.releaseId, manifestHash: exported.manifestHash, state: "active" }] },
    memorySource(exported), DEFAULT_LOAD);
    await registry.start();
    const codec = await NovaReceiptCodec.create(keys, h => registry.forResume(h));
    const app = express();
    app.use("/api/v2/nova", createNovaRouter({ registry, receipts: codec, seedKey: Buffer.from("seed"), publicReleases }));
    return app;
  }
  const app = await server();
  const body = (setup: NovaSetup, save: ReturnType<typeof v33Save>, extra: Record<string, unknown> = {}) => ({
    protocol: "nova-guest-2", requestId: "55555555-5555-4555-8555-555555555555", runId: RUN, legacy: V33, setup,
    order: save.order, picks: save.picks, state: "feedback", slot: save.picks.length - 1,
    remaining: setup.mode === "full" && setup.timed ? 1_800_000 : null, ...extra,
  });

  it("refuses even a valid legacy save outside the public manifest allowlist", async () => {
    const restricted = await server("ready", new Set());
    const res = await request(restricted).post("/api/v2/nova/resume-legacy").send(body(quick, v33Save(quick, 1)));
    expect(res.status).toBe(410);
    expect(res.body.error.code).toBe("UNSUPPORTED_CHECKPOINT");
    expect(res.body).not.toHaveProperty("review");
  });

  it("pins an imported public save and its next signed resume to the retained release", async () => {
    const current = syntheticExport();
    const registry = new NovaCatalogRegistry({
      mode: "ready", source: { kind: "file", dir: "/unused" },
      releases: [
        { releaseId: current.manifest.releaseId, manifestHash: current.manifestHash, state: "active" },
        { releaseId: exported.manifest.releaseId, manifestHash: exported.manifestHash, state: "resume-only" },
      ],
    }, memorySource(current, exported), { ...DEFAULT_LOAD, perManifest: new Map([
      [current.manifestHash, SYNTHETIC_EXPECTATION], [exported.manifestHash, V33_EXPECTATION],
    ]) });
    expect(await registry.start()).toBe("ready");
    const receipts = await NovaReceiptCodec.create(keys, h => registry.forResume(h));
    const mixed = express();
    mixed.use("/api/v2/nova", createNovaRouter({ registry, receipts, seedKey: Buffer.from("test") }));
    const saved = body(quick, v33Save(quick, 3));
    const imported = await request(mixed).post("/api/v2/nova/resume-legacy").send(saved).expect(200);
    expect(imported.body.release).toEqual({releaseId: V33.releaseId, digest: exported.manifestHash});
    const resumed = await request(mixed).post("/api/v2/nova/resume").send({
      protocol: saved.protocol, requestId: saved.requestId, receipt: imported.body.receipt,
    }).expect(200);
    expect(resumed.body.release).toEqual(imported.body.release);
    expect(resumed.body.review).toEqual(imported.body.review);
    expect(resumed.body.question).toEqual(imported.body.question);
    expect(registry.forStart().ref.manifestHash).toBe(current.manifestHash);
  });

  it.each([V33, V32])("accepts a fractional browser clock for $releaseId without signing the timer", async legacy => {
    const save = v33Save(full, 3, 7, legacy === V32 ? originalBank : bank);
    for (const remaining of [1_919_748.625, 0.125, 1_920_000]) {
      const result = await request(app).post("/api/v2/nova/resume-legacy").send(body(full, save, { legacy, remaining }));
      expect(result.status).toBe(200);
      expect(result.body).toMatchObject({ cursor: 3, status: "active", question: { slot: 3 } });
      expect(result.body.review.map((r: { feedback: { correct: boolean } }) => r.feedback.correct)).toEqual(save.verdicts);
      expect(result.body).not.toHaveProperty("remaining");
      expect(JSON.parse(Buffer.from(result.body.receipt.split(".")[1], "base64url").toString())).not.toHaveProperty("remaining");
    }
  });

  it.each([0, -0.125, 1_920_000.125, "1", null])("rejects invalid timed checkpoints with remaining=%s", async remaining => {
    const result = await request(app).post("/api/v2/nova/resume-legacy").send(body(full, v33Save(full, 3), { remaining }));
    expect(result.status).toBe(400);
    expect(result.body.error.code).toBe("INVALID_REQUEST");
  });

  it.each([["Quick", quick], ["Full", full]] as const)("imports a %s game and finishes it through /answers", async (_, setup) => {
    const save = v33Save(setup, 3);
    const res = await request(app).post("/api/v2/nova/resume-legacy").send(body(setup, save));
    expect(res.status).toBe(200);
    expect(novaResumeResponse.safeParse(res.body).success).toBe(true);
    expect(res.body.review.map((r: { feedback: { correct: boolean } }) => r.feedback.correct)).toEqual(save.verdicts);
    let receipt = res.body.receipt;
    let q = res.body.question;
    while (q) {
      const a = await request(app).post("/api/v2/nova/answers").send({
        protocol: "nova-guest-2", requestId: "33333333-3333-4333-8333-333333333333", runId: RUN, receipt,
        slot: q.slot, itemId: q.itemId, revision: q.revision, choiceId: "c01",
      });
      expect(a.status).toBe(200);
      receipt = a.body.receipt;
      q = a.body.next;
      if (!q) expect(a.body.totals.total).toBe(setup.mode === "quick" ? 8 : 64);
    }
  });

  it("imports a game at its final feedback as completed, and repeats safely after a dropped reply", async () => {
    const save = v33Save(quick, 8);
    const first = await request(app).post("/api/v2/nova/resume-legacy").send(body(quick, save));
    const again = await request(app).post("/api/v2/nova/resume-legacy").send(body(quick, save));
    expect(first.body).toMatchObject({ status: "completed", cursor: 8, question: null, totals: { answered: 8 } });
    expect(again.body.review).toEqual(first.body.review);
    expect(again.body.totals).toEqual(first.body.totals);
  });

  it("rejects unknown digests, client totals, profiles and changed keys with stable codes", async () => {
    const save = v33Save(quick, 2);
    const focused = body({ ...quick, focus: "Math" }, save);
    expect((await request(app).post("/api/v2/nova/resume-legacy").send(focused)).status).toBe(400);
    const unknown = await request(app).post("/api/v2/nova/resume-legacy").send(body(quick, save, { legacy: { ...V33, digest: "a".repeat(64) } }));
    expect(unknown.status).toBe(400);
    expect((await request(app).post("/api/v2/nova/resume-legacy").send(body(quick, save, { correct: 2 }))).status).toBe(400);
    expect((await request(app).post("/api/v2/nova/resume-legacy").send(body(quick, save, { playerId: "p1" }))).status).toBe(400);
    const changed = v33Save({ ...quick, challenge: "advanced" }, 2);
    const v32 = await request(app).post("/api/v2/nova/resume-legacy").send({ ...body({ ...quick, challenge: "advanced" }, changed), legacy: V32 });
    expect(v32.status).toBe(410);
    expect(v32.body.error.code).toBe("UNSUPPORTED_CHECKPOINT");
  });

  it("is unavailable while v2 is disabled", async () => {
    const off = await server("disabled");
    const res = await request(off).post("/api/v2/nova/resume-legacy").send(body(quick, v33Save(quick, 1)));
    expect(res.status).toBe(503);
  });
});
