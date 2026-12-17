import express from "express";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { SYNTHETIC_EXPECTATION, syntheticExport } from "../test/nova-synthetic.js";
import { memorySource } from "../test/nova-release.js";
import { DEFAULT_LOAD, NovaCatalogRegistry } from "../services/nova/catalog-provider.js";
import type { NovaConfig } from "../services/nova/config.js";
import type { RunState } from "../services/nova/selection.js";
import { findSolutionDisclosure, novaErrorResponse, novaStartRunResponse } from "../validators/nova.validators.js";
import { createNovaRouter } from "./nova.routes.js";

const exported = syntheticExport();
const RECEIPT = "eyJhbGciOiJzeW4ifQ.eyJzeW4iOjF9.c2ln";

async function build(mode: "disabled" | "ready" | "drain" = "ready") {
  const config: NovaConfig = mode === "disabled" ? { mode } : {
    mode, source: { kind: "file", dir: "/unused" },
    releases: [{ releaseId: exported.manifest.releaseId, manifestHash: exported.manifestHash, state: "active" }],
  };
  const registry = new NovaCatalogRegistry(config, memorySource(exported), { ...DEFAULT_LOAD, expectation: SYNTHETIC_EXPECTATION });
  await registry.start();
  const signed: RunState[] = [];
  const errors: string[] = [];
  const app = express();
  app.use("/api/v2/nova", createNovaRouter({
    registry,
    receipts: { sign: async state => { signed.push(state); return RECEIPT; }, verify: async () => { throw new Error("unused"); } },
    seedKey: Buffer.from("synthetic-seed"),
    traceId: () => "trace-0001-synthetic",
    onError: code => errors.push(code),
  }));
  return { app, signed, errors };
}

const start = (overrides: Record<string, unknown> = {}) => ({
  protocol: "nova-guest-2",
  requestId: "11111111-1111-4111-8111-111111111111",
  runId: "22222222-2222-4222-8222-222222222222",
  release: { releaseId: exported.manifest.releaseId, digest: exported.manifestHash },
  setup: { grade: 3, mode: "full", challenge: "standard", worldId: "monster-hotel", timed: true },
  ...overrides,
});

describe("GET /ready", () => {
  it("returns 503 with a safe error while disabled", async () => {
    const { app } = await build("disabled");
    const res = await request(app).get("/api/v2/nova/ready");
    expect(res.status).toBe(503);
    expect(res.headers["retry-after"]).toBe("30");
    expect(res.headers["cache-control"]).toBe("no-store");
    expect(novaErrorResponse.safeParse(res.body).success).toBe(true);
  });

  it("returns capabilities when ready", async () => {
    const { app } = await build();
    const res = await request(app).get("/api/v2/nova/ready");
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: "ready", start: true, locales: ["en", "fr"] });
  });
});

describe("POST /runs", () => {
  it("starts a run with only the first question and signs key-free state", async () => {
    const { app, signed } = await build();
    const res = await request(app).post("/api/v2/nova/runs").send(start());
    expect(res.status).toBe(200);
    expect(novaStartRunResponse.safeParse(res.body).success).toBe(true);
    expect(res.body).toMatchObject({ total: 64, cursor: 0, receipt: RECEIPT, question: { slot: 0, skill: "Verbal" } });
    expect(res.body.families).toHaveLength(64);
    expect(findSolutionDisclosure(res.body.question)).toEqual([]);
    expect(JSON.stringify(res.body)).not.toMatch(/answerId|explanation|solutionId/);
    expect(signed).toHaveLength(1);
    expect(JSON.stringify(signed[0])).not.toMatch(/answerId|explanation|prompt/);
    expect(signed[0].slots.map(s => s.familyId)).toEqual(res.body.families);
  });

  it("returns the same plan for a duplicate start", async () => {
    const { app } = await build();
    const a = await request(app).post("/api/v2/nova/runs").send(start());
    const b = await request(app).post("/api/v2/nova/runs").send(start({ requestId: "99999999-9999-4999-8999-999999999999" }));
    expect(b.body.families).toEqual(a.body.families);
    expect(b.body.question).toEqual(a.body.question);
  });

  it.each([
    ["a wrong world for the grade", start({ setup: { grade: 1, mode: "full", challenge: "standard", worldId: "monster-hotel", timed: true } })],
    ["a child name", start({ name: "Synthetic" })],
    ["a client score", start({ score: 64 })],
    ["Story Only", start({ setup: { grade: 3, mode: "reader", challenge: "standard", worldId: "monster-hotel", timed: false } })],
  ])("rejects %s with 400", async (_, body) => {
    const { app } = await build();
    const res = await request(app).post("/api/v2/nova/runs").send(body);
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: { code: "INVALID_REQUEST", traceId: "trace-0001-synthetic", retryable: false } });
  });

  it("rejects a stale release without switching questions", async () => {
    const { app, signed } = await build();
    const wrongDigest = await request(app).post("/api/v2/nova/runs").send(start({ release: { releaseId: exported.manifest.releaseId, digest: "b".repeat(64) } }));
    expect(wrongDigest.status).toBe(409);
    expect(wrongDigest.body.error.code).toBe("STALE_RELEASE");
    const wrongId = await request(app).post("/api/v2/nova/runs").send(start({ release: { releaseId: "other-2026-12", digest: exported.manifestHash } }));
    expect(wrongId.status).toBe(409);
    expect(signed).toHaveLength(0);
  });

  it("maps media type, oversized and malformed bodies to stable codes", async () => {
    const { app } = await build();
    expect((await request(app).post("/api/v2/nova/runs").set("Content-Type", "text/plain").send("hello")).status).toBe(415);
    const big = await request(app).post("/api/v2/nova/runs").set("Content-Type", "application/json").send(JSON.stringify({ pad: "x".repeat(140_000) }));
    expect(big.status).toBe(413);
    expect(big.body.error.code).toBe("PAYLOAD_TOO_LARGE");
    const broken = await request(app).post("/api/v2/nova/runs").set("Content-Type", "application/json").send("{broken");
    expect(broken.status).toBe(400);
    expect(JSON.stringify(broken.body)).not.toMatch(/Unexpected|position|stack/);
  });

  it.each([
    ["Content-Type", "application/json; charset=iso-8859-1"],
    ["Content-Encoding", "unsupported"],
  ])("keeps unsupported %s errors inside the Nova JSON contract", async (header, value) => {
    const { app } = await build();
    const response = await request(app).post("/api/v2/nova/runs")
      .set("Content-Type", "application/json").set(header, value).send("{}");
    expect(response.status).toBe(415);
    expect(novaErrorResponse.safeParse(response.body).success).toBe(true);
    expect(response.body.error.code).toBe("UNSUPPORTED_MEDIA_TYPE");
  });

  it("never reaches a verifier or parser while disabled", async () => {
    const { app, signed } = await build("disabled");
    for (const operation of ["answers", "resume", "timeout", "resume-legacy"]) {
      const result = await request(app).post("/api/v2/nova/" + operation)
        .send({ protocol: "nova-guest-2", requestId: start().requestId, receipt: RECEIPT });
      expect(result.status).toBe(503);
      expect(result.body.error.code).toBe("NOT_READY");
    }
    expect(signed).toHaveLength(0);
  });

  it("reports only the code and server trace ID, even on an unexpected verifier exception", async () => {
    const registry = new NovaCatalogRegistry({ mode: "ready", source: { kind: "file", dir: "/unused" },
      releases: [{ releaseId: exported.manifest.releaseId, manifestHash: exported.manifestHash, state: "active" }] },
    memorySource(exported), { ...DEFAULT_LOAD, expectation: SYNTHETIC_EXPECTATION });
    await registry.start();
    const app = express();
    const events: unknown[] = [];
    app.use("/api/v2/nova", createNovaRouter({
      registry, seedKey: Buffer.from("test-seed"), traceId: () => "trace-001-local",
      receipts: { sign: async () => RECEIPT, verify: async token => { throw new Error("detail " + token); } },
      onError: (...args) => events.push(args),
    }));
    const result = await request(app).post("/api/v2/nova/resume")
      .send({ protocol: "nova-guest-2", requestId: start().requestId, receipt: RECEIPT });
    expect(result.status).toBe(500);
    expect(result.body.error.traceId).toBe("trace-001-local");
    expect(events).toEqual([["INTERNAL", "trace-001-local"]]);
  });

  it("refuses new runs while draining or disabled", async () => {
    for (const mode of ["drain", "disabled"] as const) {
      const { app } = await build(mode);
      const res = await request(app).post("/api/v2/nova/runs").send(start());
      expect(res.status).toBe(503);
      expect(res.body.error).toMatchObject({ code: "NOT_READY", retryable: true });
    }
  });

  it("reports an internal error rather than sending a non-conforming body", async () => {
    const { app, errors } = await build();
    const bad = express();
    // A signer returning a malformed receipt must not reach the client.
    const registry = new NovaCatalogRegistry({ mode: "ready", source: { kind: "file", dir: "/unused" },
      releases: [{ releaseId: exported.manifest.releaseId, manifestHash: exported.manifestHash, state: "active" }] },
    memorySource(exported), { ...DEFAULT_LOAD, expectation: SYNTHETIC_EXPECTATION });
    await registry.start();
    const seen: string[] = [];
    bad.use("/api/v2/nova", createNovaRouter({ registry, receipts: { sign: async () => "not a receipt", verify: async () => { throw new Error("unused"); } }, seedKey: Buffer.from("k"), onError: c => seen.push(c) }));
    const res = await request(bad).post("/api/v2/nova/runs").send(start());
    expect(res.status).toBe(500);
    expect(res.body.error.code).toBe("INTERNAL");
    expect(seen).toEqual(["INTERNAL"]);
    expect(errors).toEqual([]);
    expect((await request(app).get("/api/v2/nova/ready")).status).toBe(200);
  });
});
