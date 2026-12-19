import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import { SYNTHETIC_EXPECTATION, syntheticExport, writeExport } from "../../test/nova-synthetic.js";
import { memorySource } from "../../test/nova-release.js";
import { canonicalJson, sha256 } from "./catalog-release.js";
import { novaReadyResponse } from "../../validators/nova.validators.js";
import {
  type CatalogSource,
  DEFAULT_LOAD,
  FileCatalogSource,
  NovaCatalogRegistry,
  NovaCatalogUnavailable,
  StorageCatalogSource,
  type StorageClient,
  loadRelease,
  objectPath,
} from "./catalog-provider.js";
import { type NovaConfig, parseNovaConfig, parseReleases } from "./config.js";

const OPTIONS = { ...DEFAULT_LOAD, expectation: SYNTHETIC_EXPECTATION };
const active = syntheticExport();
const older = syntheticExport(SYNTHETIC_EXPECTATION, "synthetic-2026-11", "old");
const root = mkdtempSync(path.join(tmpdir(), "nova-catalog-"));
writeExport(root, active);
writeExport(root, older);
afterAll(() => rmSync(root, { recursive: true, force: true }));

const ref = (e: typeof active, state: "active" | "resume-only" | "revoked" = "active") =>
  ({ releaseId: e.manifest.releaseId, manifestHash: e.manifestHash, state });
const enabled = (releases = [ref(active), ref(older, "resume-only")], mode: "ready" | "drain" = "ready"): NovaConfig =>
  ({ mode, releases, source: { kind: "file", dir: root } });

it("uses each pinned layout for heterogeneous releases without falling back to the active model", async () => {
  const previous = { ...SYNTHETIC_EXPECTATION, grades: [1], perCell: 10 };
  const other = syntheticExport(previous, "previous-release", "old");
  const registry = new NovaCatalogRegistry(enabled([ref(active), ref(other, "resume-only")]),
    memorySource(active, other), { ...OPTIONS, perManifest: new Map([
      [active.manifestHash, SYNTHETIC_EXPECTATION], [other.manifestHash, previous],
    ]) });
  expect(await registry.start()).toBe("ready");
  const resumed = await registry.forResume(other.manifestHash);
  expect(resumed.manifest.grades).toEqual([1]);
  expect(() => registry.forStart({releaseId: other.manifest.releaseId})).toThrow(/STALE_RELEASE/);
  expect(await registry.forLegacy(new Set([other.manifestHash]))).toBe(resumed);
  await expect(registry.forLegacy(new Set())).rejects.toMatchObject({code:"UNSUPPORTED_CHECKPOINT"});
  const denied = new NovaCatalogRegistry(enabled([ref(active), ref(other, "revoked")]), memorySource(active, other), OPTIONS);
  await denied.start();
  await expect(denied.forLegacy(new Set([other.manifestHash]))).rejects.toMatchObject({code:"UNSUPPORTED_CHECKPOINT"});
});

it("does not read an unlisted release when a manifest policy is supplied", async () => {
  const { source, state } = counting(memorySource(active));
  await expect(loadRelease(source, ref(active), { ...OPTIONS, perManifest: new Map() }))
    .rejects.toThrow("Unlisted catalog");
  expect(state.reads).toBe(0);
});

it("does not guess between two public resume-only editions or import while draining", async () => {
  const another = syntheticExport(SYNTHETIC_EXPECTATION, "older-edition", "early");
  const refs = [ref(active), ref(older, "resume-only"), ref(another, "resume-only")];
  const source = memorySource(active, older, another);
  const registry = new NovaCatalogRegistry(enabled(refs), source, OPTIONS);
  await registry.start();
  await expect(registry.forLegacy(new Set([older.manifestHash, another.manifestHash])))
    .rejects.toMatchObject({code:"UNSUPPORTED_CHECKPOINT"});
  const drain = new NovaCatalogRegistry(enabled(refs, "drain"), source, OPTIONS);
  await drain.start();
  await expect(drain.forLegacy(new Set([active.manifestHash]))).rejects.toMatchObject({code:"NOT_READY"});
});

/** Wraps a source to count reads and inject failures. */
function counting(inner: CatalogSource) {
  const state = { reads: 0, fail: false };
  const source: CatalogSource = {
    async read(p, max, signal) {
      state.reads++;
      if (state.fail) throw new Error("storage down");
      return inner.read(p, max, signal);
    },
  };
  return { source, state };
}

describe("configuration", () => {
  it("is disabled by default and needs nothing new from v1", () => {
    expect(parseNovaConfig({})).toEqual({ mode: "disabled" });
  });

  it("parses releases and rejects ambiguous or unsafe settings", () => {
    const hash = "a".repeat(64);
    expect(parseNovaConfig({ NOVA_API_MODE: "ready", NOVA_RELEASES: `rel-one@${hash}:active` }))
      .toMatchObject({ mode: "ready", source: { kind: "storage", bucket: "nova-question-releases" } });
    expect(() => parseReleases(`rel-one@${hash}:resume-only`)).toThrow(/exactly one active/);
    expect(() => parseReleases(`rel-one@${hash}:active,rel-two@${hash}:resume-only`)).toThrow(/repeats/);
    expect(() => parseReleases("rel-one@nothex:active")).toThrow(/invalid entry/);
    expect(() => parseNovaConfig({ NOVA_API_MODE: "ready" })).toThrow(/NOVA_RELEASES is required/);
    expect(() => parseNovaConfig({ NOVA_API_MODE: "ready", NOVA_RELEASES: `rel-one@${hash}:active`, NOVA_CATALOG_SOURCE: "file" }))
      .toThrow(/NOVA_CATALOG_DIR/);
    expect(() => parseNovaConfig({ NODE_ENV: "production", NOVA_API_MODE: "ready", NOVA_RELEASES: `rel-one@${hash}:active`, NOVA_CATALOG_SOURCE: "file", NOVA_CATALOG_DIR: "/x" }))
      .toThrow(/not allowed in production/);
    expect(() => parseNovaConfig({ NOVA_API_MODE: "on" })).toThrow(/NOVA_API_MODE/);
  });
});

describe("loading a release", () => {
  it("loads, verifies and indexes a release by cell", async () => {
    const release = await loadRelease(new FileCatalogSource(root), ref(active), OPTIONS);
    expect(release.items.size).toBe(2 * 3 * 8 * 9);
    expect(release.cells.get("3/advanced/Logic")).toHaveLength(9);
    expect(Object.isFrozen(release.items.get(release.cells.get("1/standard/Math")![0].itemId))).toBe(true);
    expect(Object.isFrozen(release.cells.get("1/standard/Math"))).toBe(true);
    expect(Object.isFrozen(release.cells.get("1/standard/Math")![0].locales.fr!.choices)).toBe(true);
    expect(Object.isFrozen(release.manifest.locales)).toBe(true);
    expect("set" in release.items || "clear" in release.cells).toBe(false);
  });

  it("rejects incompatible metadata before downloading even one partition", async () => {
    const e = syntheticExport();
    e.manifest.skills.reverse();
    e.manifestHash = sha256(canonicalJson(e.manifest));
    const { source, state } = counting(memorySource(e));
    const registry = new NovaCatalogRegistry(enabled([ref(e)]), source, OPTIONS);
    expect(await registry.start()).toBe("unavailable");
    expect(state.reads).toBe(1);
    registry.stop();
  });

  it("stops sibling downloads on a failed partition and does not start the remaining ones", async () => {
    const memory = memorySource(active);
    const observed: AbortSignal[] = [];
    const source: CatalogSource = {
      async read(p, max, signal) {
        if (p.endsWith("/manifest.json")) return memory.read(p, max, signal);
        observed.push(signal);
        if (observed.length === 1) throw new Error("synthetic failure");
        return new Promise<Buffer>((_, reject) => {
          signal.addEventListener("abort", () => reject(new Error("cancelled")), { once: true });
        });
      },
    };
    await expect(loadRelease(source, ref(active), { ...OPTIONS, timeoutMs: 100 })).rejects.toThrow("synthetic failure");
    expect(observed).toHaveLength(OPTIONS.concurrency);
    expect(observed.slice(1).every(signal => signal.aborted)).toBe(true);
  });

  it("rejects a manifest that does not match the configured hash", async () => {
    await expect(loadRelease(new FileCatalogSource(root), { ...ref(active), manifestHash: older.manifestHash }, OPTIONS)).rejects.toThrow();
    await expect(loadRelease(new FileCatalogSource(root), { ...ref(active), releaseId: "other-release" }, OPTIONS)).rejects.toThrow();
  });

  it("rejects a corrupted partition, oversized objects and unsafe paths", async () => {
    const copy = mkdtempSync(path.join(tmpdir(), "nova-corrupt-"));
    try {
      writeExport(copy, active);
      const [first] = Object.values(active.manifest.partitions);
      writeFileSync(path.join(copy, objectPath(ref(active), first.sha256)), "{}");
      await expect(loadRelease(new FileCatalogSource(copy), ref(active), OPTIONS)).rejects.toThrow(/Catalog validation failed/);
      await expect(loadRelease(new FileCatalogSource(root), ref(active), { ...OPTIONS, maxObjectBytes: 100 })).rejects.toThrow(/too large/);
      await expect(new FileCatalogSource(root).read("../../etc/passwd", 10, new AbortController().signal)).rejects.toThrow(/Unsafe/);
    } finally {
      rmSync(copy, { recursive: true, force: true });
    }
  });
});

describe("active release recovery", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it.each(["ready", "drain"] as const)("recovers in %s without a restart, traffic or a second download", async mode => {
    vi.useFakeTimers();
    const { source, state } = counting(memorySource(active));
    state.fail = true;
    const registry = new NovaCatalogRegistry(enabled(undefined, mode), source, OPTIONS);
    expect(await registry.start()).toBe("unavailable");
    expect(registry.readyPayload()).toBeNull();
    state.fail = false;
    await vi.advanceTimersByTimeAsync(2_000);
    expect(registry.state).toBe(mode);
    expect(registry.lastLoadFailed).toBe(false);
    expect(registry.readyPayload()).toMatchObject({ status: mode, start: mode === "ready" });
    if (mode === "ready") expect(registry.forStart().ref).toEqual(ref(active));
    else expect(() => registry.forStart()).toThrow(/NOT_READY/);
    await vi.advanceTimersByTimeAsync(600_000);
    expect(state.reads).toBe(2 + Object.keys(active.manifest.partitions).length);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("bounds retries even with concurrent starters, readiness polls and resume traffic", async () => {
    vi.useFakeTimers();
    const { source, state } = counting(memorySource(active));
    state.fail = true;
    const registry = new NovaCatalogRegistry(enabled(), source, OPTIONS);
    await Promise.all(Array.from({ length: 20 }, () => registry.start()));
    for (let i = 0; i < 20; i++) {
      expect(registry.readyPayload()).toBeNull();
      expect(() => registry.forStart()).toThrow(/NOT_READY/);
      await expect(registry.forResume(active.manifestHash)).rejects.toMatchObject({ code: "NOT_READY" });
    }
    expect(state.reads).toBe(1);
    await vi.advanceTimersByTimeAsync(999);
    expect(state.reads).toBe(1);
    await vi.advanceTimersByTimeAsync(1_001);
    expect(state.reads).toBe(2);
    await vi.advanceTimersByTimeAsync(298_000);
    expect(state.reads).toBeGreaterThanOrEqual(9);
    expect(state.reads).toBeLessThanOrEqual(15);
    expect(vi.getTimerCount()).toBe(1);
    state.fail = false;
    await vi.advanceTimersByTimeAsync(60_000);
    expect(registry.state).toBe("ready");
    expect(vi.getTimerCount()).toBe(0);
  });

  it("retires the timer and never schedules work for an absent source", async () => {
    vi.useFakeTimers();
    const { source, state } = counting(memorySource(active));
    state.fail = true;
    const registry = new NovaCatalogRegistry(enabled(), source, OPTIONS);
    expect(await registry.start()).toBe("unavailable");
    expect(await registry.start()).toBe("unavailable");
    registry.stop();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(state.reads).toBe(1);
    expect(await registry.start()).toBe("disabled");
    await expect(registry.forResume(older.manifestHash)).rejects.toMatchObject({ code: "NOT_READY" });
    expect(registry.readyPayload()).toBeNull();
    expect(await new NovaCatalogRegistry(enabled(), null, OPTIONS).start()).toBe("unavailable");
    expect(vi.getTimerCount()).toBe(0);
  });

  it("does not start another timer after retirement during a load", async () => {
    vi.useFakeTimers();
    const { source, state } = counting(memorySource(active));
    state.fail = true;
    const registry = new NovaCatalogRegistry(enabled(), source, OPTIONS);
    const startup = registry.start();
    registry.stop();
    expect(await startup).toBe("disabled");
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("registry states", () => {
  it("stays disabled without touching storage", async () => {
    const { source, state } = counting(new FileCatalogSource(root));
    const registry = new NovaCatalogRegistry({ mode: "disabled" }, source, OPTIONS);
    expect(await registry.start()).toBe("disabled");
    expect(state.reads).toBe(0);
    expect(registry.readyPayload()).toBeNull();
    expect(() => registry.forStart()).toThrow(NovaCatalogUnavailable);
    await expect(registry.forResume(active.manifestHash)).rejects.toMatchObject({ code: "NOT_READY" });
  });

  it("fails closed on an empty or unreachable store and recovers on restart", async () => {
    const { source, state } = counting(new FileCatalogSource(root));
    state.fail = true;
    const registry = new NovaCatalogRegistry(enabled(), source, OPTIONS);
    expect(await registry.start()).toBe("unavailable");
    expect(registry.lastLoadFailed).toBe(true);
    expect(registry.readyPayload()).toBeNull();
    expect(() => registry.forStart()).toThrow(/NOT_READY/);
    await expect(registry.forResume(active.manifestHash)).rejects.toMatchObject({ code: "NOT_READY" });
    state.fail = false;
    registry.stop();
    const restarted = new NovaCatalogRegistry(enabled(), source, OPTIONS);
    expect(await restarted.start()).toBe("ready");

    const empty = new NovaCatalogRegistry(enabled(), new FileCatalogSource(mkdtempSync(path.join(tmpdir(), "nova-empty-"))), OPTIONS);
    expect(await empty.start()).toBe("unavailable");
    empty.stop();
  });

  it("serves a 64-answer game from memory and keeps a hot index through a storage outage", async () => {
    const { source, state } = counting(new FileCatalogSource(root));
    const registry = new NovaCatalogRegistry(enabled(), source, OPTIONS);
    expect(await registry.start()).toBe("ready");
    const bootReads = state.reads;
    expect(bootReads).toBe(1 + Object.keys(active.manifest.partitions).length);
    state.fail = true;
    for (let slot = 0; slot < 64; slot++) {
      expect(registry.forStart({ releaseId: active.manifest.releaseId }).ref.manifestHash).toBe(active.manifestHash);
      expect((await registry.forResume(active.manifestHash)).items.size).toBeGreaterThan(0);
    }
    expect(state.reads).toBe(bootReads);
    expect(registry.downloads).toBe(bootReads);
  });

  it("loads a resume-only release once on demand, even under concurrent requests", async () => {
    const { source, state } = counting(new FileCatalogSource(root));
    const registry = new NovaCatalogRegistry(enabled(), source, OPTIONS);
    await registry.start();
    const before = state.reads;
    const loads = await Promise.all(Array.from({ length: 5 }, () => registry.forResume(older.manifestHash)));
    expect(new Set(loads).size).toBe(1);
    expect(state.reads - before).toBe(1 + Object.keys(older.manifest.partitions).length);
    expect(() => registry.forStart({ releaseId: older.manifest.releaseId })).toThrow(/STALE_RELEASE/);
  });

  it("never substitutes revoked or unknown releases", async () => {
    const registry = new NovaCatalogRegistry(enabled([ref(active), ref(older, "revoked")]), new FileCatalogSource(root), OPTIONS);
    await registry.start();
    await expect(registry.forResume(older.manifestHash)).rejects.toMatchObject({ code: "RELEASE_REVOKED" });
    await expect(registry.forResume("f".repeat(64))).rejects.toMatchObject({ code: "UNSUPPORTED_CHECKPOINT" });
    expect(registry.readyPayload()!.releases.map(r => r.state)).toEqual(["active"]);
  });

  it("reports safe readiness and stops new runs while draining", async () => {
    const ready = new NovaCatalogRegistry(enabled(), new FileCatalogSource(root), OPTIONS);
    await ready.start();
    const body = ready.readyPayload();
    expect(novaReadyResponse.safeParse(body).success).toBe(true);
    expect(JSON.stringify(body)).not.toMatch(/bucket|nova-question-releases|\/tmp|manifest\.json/);

    const drain = new NovaCatalogRegistry(enabled(undefined, "drain"), new FileCatalogSource(root), OPTIONS);
    expect(await drain.start()).toBe("drain");
    expect(drain.readyPayload()).toMatchObject({ status: "drain", start: false, resume: true });
    expect(() => drain.forStart()).toThrow(/NOT_READY/);
    expect((await drain.forResume(active.manifestHash)).ref.state).toBe("active");
  });
});

describe("Supabase Storage source", () => {
  const fileSource = new FileCatalogSource(root);
  const client = (behaviour: "ok" | "denied" | "hang"): StorageClient => ({
    storage: {
      from: () => ({
        download: (p, _options, { signal }) => ({
          async asStream() {
            if (behaviour === "denied") return { data: null, error: { message: "Object not found https://secret.example/bucket" } };
            if (behaviour === "hang") return new Promise<never>(() => undefined);
            const bytes = await fileSource.read(p, 10_000_000, signal);
            return { data: new Response(new Uint8Array(bytes)).body, error: null };
          },
        }),
      }),
    },
  });

  it("loads the same verified release through the storage adapter", async () => {
    const release = await loadRelease(new StorageCatalogSource(client("ok"), "nova-question-releases"), ref(active), OPTIONS);
    expect(release.items.size).toBe(432);
  });

  it("hides provider details on denied access and times out hung reads", async () => {
    const denied = loadRelease(new StorageCatalogSource(client("denied"), "b-1"), ref(active), OPTIONS);
    await expect(denied).rejects.toThrow("Catalog object unavailable");
    await expect(loadRelease(new StorageCatalogSource(client("hang"), "b-1"), ref(active), { ...OPTIONS, timeoutMs: 20 }))
      .rejects.toThrow(/timed out/);
    const aborted = new AbortController();
    aborted.abort();
    await expect(new StorageCatalogSource(client("hang"), "b-1").read(objectPath(ref(active), "manifest"), 10, aborted.signal)).rejects.toThrow(/timed out/);
  });

  it("rejects an oversized storage object before parsing it", async () => {
    await expect(loadRelease(new StorageCatalogSource(client("ok"), "b-1"), ref(active), { ...OPTIONS, maxManifestBytes: 10 })).rejects.toThrow(/too large/);
  });

  it("propagates abort to the SDK, cancels a stalled stream and does not start an aborted request", async () => {
    let cancelled = 0;
    const signals: AbortSignal[] = [];
    const storage: StorageClient = { storage: { from: () => ({
      download: (_path, _options, { signal }) => {
        signals.push(signal);
        return { asStream: async () => ({
          data: new ReadableStream<Uint8Array>({ cancel() { cancelled++; } }), error: null,
        }) };
      },
    }) } };
    const source = new StorageCatalogSource(storage, "b-1");
    await expect(loadRelease(source, ref(active), { ...OPTIONS, timeoutMs: 25 })).rejects.toThrow(/timed out/);
    await expect(source.read(objectPath(ref(active), "manifest"), 10, AbortSignal.abort())).rejects.toThrow(/timed out/);
    expect(signals).toHaveLength(1);
    expect(signals[0].aborted).toBe(true);
    expect(cancelled).toBe(1);
  });

  it("cancels an unfinished response as soon as cumulative bytes exceed the cap", async () => {
    let cancelled = false;
    const data = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array(6));
        controller.enqueue(new Uint8Array(5));
      },
      cancel() { cancelled = true; },
    });
    const storage: StorageClient = { storage: { from: () => ({
      download: () => ({ asStream: async () => ({ data, error: null }) }),
    }) } };
    await expect(new StorageCatalogSource(storage, "b-1").read(objectPath(ref(active), "manifest"), 10, AbortSignal.timeout(200)))
      .rejects.toThrow(/too large/);
    expect(cancelled).toBe(true);
  });

  it("does not echo rejected SDK exceptions", async () => {
    const storage: StorageClient = { storage: { from: () => ({
      download: () => ({ asStream: async () => { throw new Error("synthetic provider detail"); } }),
    }) } };
    await expect(loadRelease(new StorageCatalogSource(storage, "b-1"), ref(active), OPTIONS))
      .rejects.toThrow("Catalog object unavailable");
  });
});
