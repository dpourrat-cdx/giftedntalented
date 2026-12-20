import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { buildApp } from "../app.js";
import { SYNTHETIC_EXPECTATION, syntheticExport } from "../test/nova-synthetic.js";
import { memorySource } from "../test/nova-release.js";
import { memoryCodec } from "../test/nova-codec.js";
import { DEFAULT_LOAD, NovaCatalogRegistry, type CatalogSource } from "../services/nova/catalog-provider.js";
import { logger } from "../config/logger.js";

const PAGES = "https://dpourrat-cdx.github.io";
const exported = syntheticExport();
const start = (runId: string) => ({
  protocol: "nova-guest-2", requestId: "11111111-1111-4111-8111-111111111111", runId,
  release: { releaseId: exported.manifest.releaseId, digest: exported.manifestHash },
  setup: { grade: 3, mode: "quick", challenge: "standard", worldId: null, timed: false },
});

async function enabled(limits?: { windowMs: number; runs: number; answers: number; resume: number; timeout: number; legacy: number }) {
  const registry = new NovaCatalogRegistry({ mode: "ready", source: { kind: "file", dir: "/unused" },
    releases: [{ releaseId: exported.manifest.releaseId, manifestHash: exported.manifestHash, state: "active" }] },
  memorySource(exported), { ...DEFAULT_LOAD, expectation: SYNTHETIC_EXPECTATION });
  await registry.start();
  return buildApp({ deps: { registry, receipts: memoryCodec(), seedKey: Buffer.from("seed") }, limits, traceId: () => "trace-0001-synthetic" });
}

describe("v2 mount (disabled by default)", () => {
  it("answers 503 NOT_READY with no-store and leaves v1 routing intact", async () => {
    const app = buildApp();
    const res = await request(app).post("/api/v2/nova/runs").set("Origin", PAGES).send(start("22222222-2222-4222-8222-222222222222"));
    expect(res.status).toBe(503);
    expect(res.body.error).toMatchObject({ code: "NOT_READY", retryable: true });
    expect(res.headers["cache-control"]).toBe("no-store");
    expect(res.headers["access-control-allow-origin"]).toBe(PAGES);
    expect((await request(app).get("/api/v1/does-not-exist")).status).toBe(404);
  });

  it("answers preflight for the exact Pages origin only, without credentials", async () => {
    const app = buildApp();
    const ok = await request(app).options("/api/v2/nova/answers").set("Origin", PAGES)
      .set("Access-Control-Request-Method", "POST").set("Access-Control-Request-Headers", "content-type");
    expect(ok.status).toBe(204);
    expect(ok.headers["access-control-allow-origin"]).toBe(PAGES);
    expect(ok.headers["access-control-allow-credentials"]).toBeUndefined();
    expect(ok.headers["access-control-allow-headers"]).toBe("Content-Type,Content-Language");
    expect(ok.headers.vary).toMatch(/Origin/);
    for (const origin of ["https://dpourrat-cdx.github.io.evil.test", "https://example.test", "http://dpourrat-cdx.github.io", "null"]) {
      const res = await request(app).options("/api/v2/nova/answers").set("Origin", origin).set("Access-Control-Request-Method", "POST");
      expect(res.headers["access-control-allow-origin"]).toBeUndefined();
    }
  });
});

describe("v2 mount (enabled with synthetic deps)", () => {
  it("serves the router behind CORS and exposes Retry-After", async () => {
    const app = await enabled();
    const res = await request(app).post("/api/v2/nova/runs").set("Origin", PAGES).send(start("22222222-2222-4222-8222-222222222222"));
    expect(res.status).toBe(200);
    expect(res.headers["access-control-allow-origin"]).toBe(PAGES);
    expect(res.headers["access-control-expose-headers"]).toBe("Retry-After");
  });

  it("applies separate per-route budgets with a stable 429", async () => {
    const app = await enabled({ windowMs: 60_000, runs: 2, answers: 50, resume: 50, timeout: 50, legacy: 50 });
    const ids = ["31111111-1111-4111-8111-111111111111", "32222222-2222-4222-8222-222222222222", "33333333-3333-4333-8333-333333333333"];
    expect((await request(app).post("/api/v2/nova/runs").send(start(ids[0]))).status).toBe(200);
    expect((await request(app).post("/api/v2/nova/runs").send(start(ids[1]))).status).toBe(200);
    const limited = await request(app).post("/api/v2/nova/runs").send(start(ids[2]));
    expect(limited.status).toBe(429);
    expect(limited.headers["cache-control"]).toBe("no-store");
    expect(limited.body).toEqual({ error: { code: "RATE_LIMITED", traceId: "trace-0001-synthetic", retryable: true } });
    expect(Number(limited.headers["retry-after"])).toBeGreaterThan(0);
    // The answer budget is separate: an exhausted start budget does not block answering.
    const resume = await request(app).post("/api/v2/nova/resume").send({ protocol: "nova-guest-2", requestId: ids[0], receipt: "a.b.c" });
    expect(resume.status).toBe(403);
  });
});

describe("operational data minimization", () => {
  it("keeps invalid guest requests out of general request logging", async () => {
    const app = await enabled();
    const warn = vi.spyOn(logger, "warn").mockImplementation(() => {});
    try {
      const res = await request(app).post("/api/v2/nova/answers?private=query")
        .set("X-Forwarded-For", "203.0.113.7").send({ receipt: "private-token" });
      expect(res.status).toBe(400);
      expect(warn.mock.calls).toEqual([[{ event: "nova_error", code: "INVALID_REQUEST", traceId: "trace-0001-synthetic" }, "Nova request failed"]]);
      const unknown = await request(app).get("/api/v2/nova/private-path?hidden=123");
      expect(unknown.status).toBe(404);
      expect(unknown.headers["cache-control"]).toBe("no-store");
      expect(unknown.text).not.toContain("private-path");
    } finally {
      warn.mockRestore();
    }
  });
});

describe("resume-only release reload backoff", () => {
  it("does not reload a failed resume-only release on every request", async () => {
    const older = syntheticExport(SYNTHETIC_EXPECTATION, "synthetic-2026-11", "old");
    let reads = 0, down = true;
    const inner = memorySource(exported, older);
    const source: CatalogSource = { async read(p, m, s) { reads++; if (down && p.startsWith("synthetic-2026-11")) throw new Error("down"); return inner.read(p, m, s); } };
    const registry = new NovaCatalogRegistry({ mode: "ready", source: { kind: "file", dir: "/unused" }, releases: [
      { releaseId: exported.manifest.releaseId, manifestHash: exported.manifestHash, state: "active" },
      { releaseId: older.manifest.releaseId, manifestHash: older.manifestHash, state: "resume-only" },
    ] }, source, { ...DEFAULT_LOAD, expectation: SYNTHETIC_EXPECTATION });
    await registry.start();
    const before = reads;
    for (let i = 0; i < 10; i++) await registry.forResume(older.manifestHash).catch(() => undefined);
    expect(reads - before).toBe(1);
    down = false;
    const clock = vi.spyOn(Date, "now").mockReturnValue(Date.now() + 1001);
    try {
      const restored = await registry.forResume(older.manifestHash);
      expect(restored.ref.manifestHash).toBe(older.manifestHash);
      expect(await registry.forResume(older.manifestHash)).toBe(restored);
    } finally {
      clock.mockRestore();
      registry.stop();
    }
  });
});
