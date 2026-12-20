import express from "express";
import { SignJWT, exportJWK, generateKeyPair, importJWK } from "jose";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { SYNTHETIC_EXPECTATION, syntheticExport } from "../../test/nova-synthetic.js";
import { memorySource } from "../../test/nova-release.js";
import { createNovaRouter } from "../../routes/nova.routes.js";
import { DEFAULT_LOAD, NovaCatalogRegistry } from "./catalog-provider.js";
import type { NovaConfig, ReleaseState } from "./config.js";
import { gradeAnswer } from "./grading.js";
import type { Observation } from "./quality.js";
import { NovaReceiptCodec, RECEIPT_ALG, RECEIPT_AUDIENCE, RECEIPT_ISSUER, RECEIPT_TYP, type ReceiptKeyConfig, parseReceiptKeys } from "./receipt.js";
import { createRunState, type RunState } from "./selection.js";
import type { NovaSetup } from "../../validators/nova.validators.js";

const SEED = Buffer.from("synthetic-selection-seed");
const RUN = "22222222-2222-4222-8222-222222222222";
const full: NovaSetup = { grade: 3, mode: "full", challenge: "standard", worldId: "monster-hotel", timed: true };
const current = syntheticExport();
const older = syntheticExport(SYNTHETIC_EXPECTATION, "synthetic-2026-11", "old");

async function syntheticKey(kid: string, state: ReceiptKeyConfig["state"]): Promise<ReceiptKeyConfig> {
  const { privateKey } = await generateKeyPair("EdDSA", { crv: "Ed25519", extractable: true });
  const jwk = await exportJWK(privateKey);
  return { kid, state, jwk: jwk as Record<string, string> };
}
const keyA = await syntheticKey("syn-a", "active");
const keyB = await syntheticKey("syn-b", "active");

async function registry(olderState: ReleaseState = "resume-only") {
  const config: NovaConfig = { mode: "ready", source: { kind: "file", dir: "/unused" }, releases: [
    { releaseId: current.manifest.releaseId, manifestHash: current.manifestHash, state: "active" },
    { releaseId: older.manifest.releaseId, manifestHash: older.manifestHash, state: olderState },
  ] };
  const r = new NovaCatalogRegistry(config, memorySource(current, older), { ...DEFAULT_LOAD, expectation: SYNTHETIC_EXPECTATION });
  await r.start();
  return r;
}
const reg = await registry();
const codecWith = (keys: ReceiptKeyConfig[], r = reg) => NovaReceiptCodec.create(keys, hash => r.forResume(hash));
const codec = await codecWith([keyA]);
const release = reg.forStart();
const fresh = () => createRunState(release, RUN, full, undefined, SEED);

/** Sign arbitrary claims with a real key, to test checks after the signature. */
async function forge(key: ReceiptKeyConfig, claims: Record<string, unknown>, header: Record<string, unknown> = {}, iss: string = RECEIPT_ISSUER, aud: string = RECEIPT_AUDIENCE) {
  const k = await importJWK({ ...key.jwk, alg: RECEIPT_ALG }, RECEIPT_ALG);
  return new SignJWT(claims).setProtectedHeader({ alg: RECEIPT_ALG, typ: RECEIPT_TYP, kid: key.kid, ...header })
    .setIssuer(iss).setAudience(aud).setIssuedAt().sign(k);
}
async function claimsOf(state: RunState) {
  const token = await codec.sign(state);
  return JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString("utf8"));
}

describe("receipt keys", () => {
  it("refuses inconsistent signing material before issuing any receipts", async () => {
    const mismatch = { ...keyA, jwk: { ...keyA.jwk, x: keyB.jwk.x } };
    await expect(codecWith([mismatch])).rejects.toThrow(/receipt key/i);
    await expect(codecWith([keyA, keyB])).rejects.toThrow(/exactly one active/);
    await expect(codecWith([{ ...keyA, jwk: { ...keyA.jwk, crv: "Ed448" } }])).rejects.toThrow(/Ed25519/);
  });

  it("does not include provider values in a key configuration error", () => {
    const invalid = JSON.stringify([{ ...keyA, state: "synthetic-invalid-configuration" }]);
    expect(() => parseReceiptKeys(invalid)).toThrow(/^Invalid NOVA_RECEIPT_KEYS configuration$/);
  });

  it("accepts one active Ed25519 key with retained verify-only keys", async () => {
    const { d: _d, ...publicB } = keyB.jwk;
    const json = JSON.stringify([keyA, { kid: "syn-b", state: "verify", jwk: publicB }]);
    expect(parseReceiptKeys(json).map(k => k.state)).toEqual(["active", "verify"]);
  });

  it.each([
    ["not JSON", "{", /not valid JSON/],
    ["no active key", () => JSON.stringify([{ ...keyA, state: "verify" }]), /exactly one active/],
    ["two active keys", () => JSON.stringify([keyA, keyB]), /exactly one active/],
    ["a private key retained for verification", () => JSON.stringify([keyA, { ...keyB, state: "verify" }]), /public only/],
    ["a repeated kid", () => JSON.stringify([keyA, { ...keyB, kid: "syn-a", state: "verify" }]), /repeats/],
    ["a non-Ed25519 key", () => JSON.stringify([{ kid: "x", state: "active", jwk: { kty: "oct", k: "abc" } }]), /Ed25519/],
    ["an active key without its private part", () => { const { d: _d, ...pub } = keyA.jwk; return JSON.stringify([{ ...keyA, jwk: pub }]); }, /private part/],
  ])("rejects %s", (_, input, message) => {
    expect(() => parseReceiptKeys(typeof input === "function" ? input() : input)).toThrow(message);
  });
});

describe("signing and verifying", () => {
  it("round-trips run state without keys, verdicts or text and under 8 KiB for 64 slots", async () => {
    const state = fresh();
    const token = await codec.sign(state);
    expect(token.length).toBeLessThan(8192);
    expect(await codec.verify(token)).toEqual(state);
    const payload = Buffer.from(token.split(".")[1], "base64url").toString("utf8");
    expect(payload).not.toMatch(/answerId|correct|explanation|prompt|name|score/);
    expect(NovaReceiptCodec.kidOf(token)).toBe("syn-a");
    expect(NovaReceiptCodec.kidOf("garbage")).toBeUndefined();
  });

  it("reproduces the same verdict for the same receipt and choice after a restart", async () => {
    const state = fresh();
    const token = await codec.sign(state);
    const submit = (s: RunState) => gradeAnswer(release, s, { slot: 0, itemId: s.slots[0].itemId, revision: 1, choiceId: "c02" });
    const first = submit(await codec.verify(token));
    const restarted = await codecWith([keyA], await registry());
    const second = submit(await restarted.verify(token));
    expect(second.accepted).toEqual(first.accepted);
    expect(second.state).toEqual(first.state);
    expect(await restarted.verify(await codec.sign(first.state))).toEqual(first.state);
  });

  it("rejects altered payloads, signatures and oversized tokens", async () => {
    const token = await codec.sign(fresh());
    const [h, p, s] = token.split(".");
    const claims = JSON.parse(Buffer.from(p, "base64url").toString());
    claims.k = "1111";
    const altered = [h, Buffer.from(JSON.stringify(claims)).toString("base64url"), s].join(".");
    await expect(codec.verify(altered)).rejects.toMatchObject({ code: "INVALID_RECEIPT" });
    await expect(codec.verify([h, p, s.slice(0, -2) + (s.endsWith("AA") ? "BB" : "AA")].join("."))).rejects.toMatchObject({ code: "INVALID_RECEIPT" });
    await expect(codec.verify("a".repeat(9000) + ".b.c")).rejects.toMatchObject({ code: "INVALID_RECEIPT" });
    await expect(codec.verify("not-a-token")).rejects.toMatchObject({ code: "INVALID_RECEIPT" });
  });

  it("pins issuer, audience, type, algorithm and the key allowlist", async () => {
    const claims = await claimsOf(fresh());
    delete claims.iss; delete claims.aud; delete claims.iat;
    await expect(codec.verify(await forge(keyA, claims, {}, RECEIPT_ISSUER, "another-app"))).rejects.toMatchObject({ code: "INVALID_RECEIPT" });
    await expect(codec.verify(await forge(keyA, claims, {}, "someone-else"))).rejects.toMatchObject({ code: "INVALID_RECEIPT" });
    await expect(codec.verify(await forge(keyA, claims, { typ: "JWT" }))).rejects.toMatchObject({ code: "INVALID_RECEIPT" });
    await expect(codec.verify(await forge(keyB, claims, { kid: "syn-a" }))).rejects.toMatchObject({ code: "INVALID_RECEIPT" });
    await expect(codec.verify(await forge(keyB, claims, { kid: "unknown" }))).rejects.toMatchObject({ code: "INVALID_RECEIPT" });
    const header = Buffer.from(JSON.stringify({ alg: "none", typ: RECEIPT_TYP, kid: "syn-a" })).toString("base64url");
    const unsigned = `${header}.${Buffer.from(JSON.stringify({ ...claims, iss: RECEIPT_ISSUER, aud: RECEIPT_AUDIENCE })).toString("base64url")}.x`;
    await expect(codec.verify(unsigned)).rejects.toMatchObject({ code: "INVALID_RECEIPT" });
    expect(await codec.verify(await forge(keyA, claims))).toBeTruthy();
  });

  it("validates claims and membership after a valid signature", async () => {
    const base = await claimsOf(fresh());
    delete base.iss; delete base.aud; delete base.iat;
    const cases: Record<string, unknown>[] = [
      { ...base, extra: "field" },
      { ...base, name: "Synthetic Child" },
      { ...base, s: base.s.slice(1) },
      { ...base, s: base.s.slice(0, 32) }, // four skills of eight, not eight of four
      { ...base, s: base.s.filter((_: unknown, i: number) => i % 8 < 3) },
      { ...base, set: { ...base.set, chapterSize: 4 } },
      { ...base, s: base.s.map((row: unknown[], i: number) => (i === 0 ? [row[0], 2, row[2]] : row)) },
      { ...base, s: base.s.map((row: unknown[], i: number) => (i === 0 ? ["nq-unknown-item", 1, row[2]] : row)) },
      { ...base, s: base.s.map((row: unknown[], i: number) => (i === 0 ? [row[0], 1, "1123"] : row)) },
      { ...base, s: base.s.map((row: unknown[], i: number) => (i === 1 ? base.s[0] : row)) },
      { ...base, set: { ...base.set, grade: 1, worldId: "runaway-sock" } },
      { ...base, k: "1".repeat(64), st: "a" },
      { ...base, st: "c" },
      { ...base, st: "t", set: { ...base.set, timed: false } },
      { ...base, rel: [base.rel[0], "f".repeat(64)] },
      { ...base, rel: ["another-release", base.rel[1]] },
    ];
    for (const claims of cases) {
      await expect(codec.verify(await forge(keyA, claims))).rejects.toMatchObject({ code: expect.stringMatching(/INVALID_RECEIPT|UNSUPPORTED_CHECKPOINT/) });
    }
  });

  it("verifies retained keys after rotation and rejects retired keys explicitly", async () => {
    const old = await codec.sign(fresh());
    const { d: _d, ...publicA } = keyA.jwk;
    const rotated = await codecWith([keyB, { kid: "syn-a", state: "verify", jwk: publicA }]);
    expect(rotated.activeKid).toBe("syn-b");
    const state = await rotated.verify(old);
    expect(NovaReceiptCodec.kidOf(await rotated.sign(state))).toBe("syn-b");
    const retired = await codecWith([keyB, { kid: "syn-a", state: "retired", jwk: publicA }]);
    await expect(retired.verify(old)).rejects.toMatchObject({ code: "UNSUPPORTED_CHECKPOINT" });
  });

  it("refuses receipts pinned to a revoked release and resumes a retained one", async () => {
    const oldRelease = await reg.forResume(older.manifestHash);
    const oldState = createRunState(oldRelease, RUN, full, undefined, SEED);
    const token = await codec.sign(oldState);
    expect((await codec.verify(token)).release.manifestHash).toBe(older.manifestHash);
    const revokedReg = await registry("revoked");
    await expect((await codecWith([keyA], revokedReg)).verify(token)).rejects.toMatchObject({ code: "RELEASE_REVOKED" });
  });
});

describe("routes with signed receipts", () => {
  it("counts only accepted submissions and the current timeout, never recovery or unseen slots", async () => {
    const events: Observation[] = [];
    const app = express();
    app.use(createNovaRouter({ registry: reg, receipts: codec, seedKey: SEED,
      publicReleases: new Set([current.manifestHash]), quality: async event => { events.push(event); } }));
    const state = fresh();
    const requestBody = { protocol: "nova-guest-2", requestId: RUN, receipt: await codec.sign(state) };
    const { itemId, revision } = state.slots[0];
    const choiceId = release.items.get(itemId)!.answerId;
    const data = { ...requestBody, runId: RUN, itemId, revision, slot: 0, choiceId };
    await request(app).post("/answers").send({ ...data, slot: 1 }).expect(409);
    await request(app).post("/resume").send(requestBody).expect(200);
    expect(events).toHaveLength(0);
    const first = await request(app).post("/answers").set("Content-Language", "fr").send(data).expect(200);
    await request(app).post("/answers").set("Content-Language", "en-GB")
      .send({ ...data, choiceId: choiceId === "c01" ? "c02" : "c01" }).expect(200);
    const timed = await request(app).post("/timeout").send({ ...requestBody, receipt: first.body.receipt }).expect(200);
    await request(app).post("/timeout").send({ ...requestBody, receipt: timed.body.receipt }).expect(200);
    expect(events).toHaveLength(3);
    expect(events[0]).toEqual({ token: expect.stringMatching(/^[a-f0-9]{64}$/), catalog: current.manifestHash,
      itemId, revision, lang: "fr", grade: 3, challenge: "standard", skill: state.slots[0].skill, result: "correct" });
    expect(events[1]).toMatchObject({ token: events[0].token, lang: "unknown", result: "incorrect" });
    expect(events[2]).toMatchObject({ itemId: state.slots[1].itemId, result: "timeout" });
    expect(JSON.stringify(events)).not.toContain(RUN);
  });

  it("still grades when the optional report store is unavailable", async () => {
    const app = express();
    app.use(createNovaRouter({ registry: reg, receipts: codec, seedKey: SEED,
      quality: async () => { throw new Error("offline"); } }));
    const state = fresh();
    const { itemId, revision } = state.slots[0];
    await request(app).post("/answers").send({ protocol: "nova-guest-2", requestId: RUN,
      runId: RUN, receipt: await codec.sign(state), slot: 0, itemId, revision, choiceId: "c01" }).expect(200);
  });

  it("plays, retries and rejects forks on an advanced cursor without logging receipts", async () => {
    const logged: unknown[] = [];
    const app = express();
    app.use("/api/v2/nova", createNovaRouter({ registry: reg, receipts: codec, seedKey: SEED, onError: (code, error) => logged.push([code, String(error)]) }));
    const start = await request(app).post("/api/v2/nova/runs").send({
      protocol: "nova-guest-2", requestId: "11111111-1111-4111-8111-111111111111", runId: RUN,
      release: { releaseId: current.manifest.releaseId, digest: current.manifestHash }, setup: full,
    });
    expect(start.status).toBe(200);
    const q = start.body.question;
    const answer = (receipt: string, choiceId: string, slot = q.slot) => ({
      protocol: "nova-guest-2", requestId: "33333333-3333-4333-8333-333333333333", runId: RUN, receipt,
      slot, itemId: q.itemId, revision: q.revision, choiceId,
    });
    const first = await request(app).post("/api/v2/nova/answers").send(answer(start.body.receipt, "c02"));
    const retry = await request(app).post("/api/v2/nova/answers").send(answer(start.body.receipt, "c02"));
    expect(first.status).toBe(200);
    expect(retry.body.accepted).toEqual(first.body.accepted);
    expect(retry.body.next).toEqual(first.body.next);
    const stale = await request(app).post("/api/v2/nova/answers").send(answer(first.body.receipt, "c03"));
    expect(stale.status).toBe(409);
    const tampered = await request(app).post("/api/v2/nova/answers").send(answer(start.body.receipt.slice(0, -3) + "abc", "c02"));
    expect(tampered.status).toBe(403);
    expect(JSON.stringify(logged)).not.toContain(start.body.receipt.split(".")[1]);
  });
});
