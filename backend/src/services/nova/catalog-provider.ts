// Load verified Nova catalog releases into server memory (US04, epic #165).
//
// Objects are immutable: <releaseId>/<manifestHash>/manifest.json and
// <releaseId>/<manifestHash>/<partitionSha256>.json. The manifest hash comes
// from configuration, never from the stored files or a request. A release is
// installed only after every byte, hash and schema check passes; a failed
// load never replaces a good in-memory index and there is no fallback bank.
import { randomInt } from "node:crypto";
import { open } from "node:fs/promises";
import path from "node:path";
import {
  type CatalogItem,
  type CatalogManifest,
  type Expectation,
  V33_EXPECTATION,
  verifyExport,
  verifyManifest,
} from "./catalog-release.js";
import type { NovaConfig, ReleaseRef } from "./config.js";
import { NOVA_PROTOCOL, NOVA_WORLD_MAP_VERSION } from "../../validators/nova.validators.js";

export interface CatalogSource {
  /** Read one immutable object, rejecting anything over maxBytes. */
  read(objectPath: string, maxBytes: number, signal: AbortSignal): Promise<Buffer>;
}

const SAFE_PATH = /^[a-z0-9][a-z0-9.-]{2,63}\/[a-f0-9]{64}\/(manifest|[a-f0-9]{64})\.json$/;
function assertSafePath(objectPath: string) {
  if (!SAFE_PATH.test(objectPath)) throw new Error("Unsafe catalog object path");
}

/** Local private fixtures for tests and development. Not allowed in production (config.ts). */
export class FileCatalogSource implements CatalogSource {
  constructor(private readonly dir: string) {}
  async read(objectPath: string, maxBytes: number, signal: AbortSignal): Promise<Buffer> {
    assertSafePath(objectPath);
    signal.throwIfAborted();
    const file = await open(path.join(this.dir, objectPath), "r");
    try {
      const info = await file.stat();
      if (!info.isFile() || info.size > maxBytes) throw new Error("Catalog object too large");
      const body = await file.readFile({ signal });
      if (body.length > maxBytes) throw new Error("Catalog object too large");
      return body;
    } finally {
      await file.close();
    }
  }
}

/** Minimal surface of the Supabase Storage client used by the reader. */
export type StorageClient = {
  storage: { from(bucket: string): {
    download(path: string, options: undefined, parameters: { signal: AbortSignal }): {
      asStream(): PromiseLike<{ data: ReadableStream<Uint8Array> | null; error: unknown }>;
    };
  } };
};

class OversizedObject extends Error {}

async function readBounded(stream: ReadableStream<Uint8Array>, maxBytes: number, signal: AbortSignal) {
  const reader = stream.getReader();
  const cancel = () => { void reader.cancel().catch(() => undefined); };
  if (signal.aborted) cancel();
  signal.addEventListener("abort", cancel, { once: true });
  try {
    const chunks: Uint8Array[] = [];
    let bytes = 0;
    for (;;) {
      const { value, done } = await reader.read();
      signal.throwIfAborted();
      if (done) return Buffer.concat(chunks, bytes);
      bytes += value.byteLength;
      if (bytes > maxBytes) {
        cancel();
        throw new OversizedObject("Catalog object too large");
      }
      chunks.push(value);
    }
  } finally {
    signal.removeEventListener("abort", cancel);
    reader.releaseLock();
  }
}

export class StorageCatalogSource implements CatalogSource {
  constructor(private readonly client: StorageClient, private readonly bucket: string) {}
  async read(objectPath: string, maxBytes: number, signal: AbortSignal): Promise<Buffer> {
    assertSafePath(objectPath);
    if (signal.aborted) throw new Error("Catalog read timed out");
    let abort!: () => void;
    const aborted = new Promise<never>((_, reject) => {
      abort = () => reject(new Error("Catalog read timed out"));
      signal.addEventListener("abort", abort, { once: true });
    });
    try {
      const download = this.client.storage.from(this.bucket).download(objectPath, undefined, { signal }).asStream();
      const { data, error } = await Promise.race([download, aborted]);
      if (error || !data) throw new Error("Catalog object unavailable");
      return await readBounded(data, maxBytes, signal);
    } catch (error) {
      if (signal.aborted) throw new Error("Catalog read timed out");
      if (error instanceof OversizedObject) throw error;
      // Provider errors can include object URLs or credentials.
      throw new Error("Catalog object unavailable");
    } finally {
      signal.removeEventListener("abort", abort);
    }
  }
}

type Index<T> = Pick<ReadonlyMap<string, T>, "size" | "get" | "has" | "keys" | "values">;
function readOnlyIndex<T>(data: Map<string, T>): Index<T> {
  // Object.freeze(map) alone would still allow map.set() and map.clear().
  return Object.freeze({
    size: data.size, get: data.get.bind(data), has: data.has.bind(data),
    keys: data.keys.bind(data), values: data.values.bind(data),
  });
}

function freezeJson<T>(value: T): T {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    for (const child of Object.values(value)) freezeJson(child);
    Object.freeze(value);
  }
  return value;
}

export type LoadedRelease = {
  ref: ReleaseRef;
  manifest: CatalogManifest;
  items: Index<CatalogItem>;
  /** Items per `<grade>/<challenge>/<skill>`, sorted by itemId. */
  cells: Index<readonly CatalogItem[]>;
  bytes: number;
};

export type LoadOptions = {
  concurrency: number; timeoutMs: number; maxObjectBytes: number; maxManifestBytes: number;
  expectation: Expectation;
  perManifest?: ReadonlyMap<string, Expectation>;
};
export const DEFAULT_LOAD: LoadOptions = { concurrency: 4, timeoutMs: 15_000, maxObjectBytes: 1_000_000, maxManifestBytes: 64 * 1024, expectation: V33_EXPECTATION };

export const objectPath = (ref: Pick<ReleaseRef, "releaseId" | "manifestHash">, name: string) =>
  `${ref.releaseId}/${ref.manifestHash}/${name}.json`;

async function withTimeout<T>(timeoutMs: number, run: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try { return await run(controller.signal); } finally { clearTimeout(timer); }
}

export async function loadRelease(source: CatalogSource, ref: ReleaseRef, options: LoadOptions = DEFAULT_LOAD, onRead?: () => void): Promise<LoadedRelease> {
  const expectation = options.perManifest ? options.perManifest.get(ref.manifestHash) : options.expectation;
  if (!expectation) throw new Error("Unlisted catalog");
  const load = new AbortController();
  const read = (name: string, max: number) => withTimeout(options.timeoutMs, signal => {
    onRead?.();
    return source.read(objectPath(ref, name), max, AbortSignal.any([signal, load.signal]));
  });
  const manifestBytes = await read("manifest", options.maxManifestBytes);
  const manifest = JSON.parse(manifestBytes.toString("utf8")) as CatalogManifest;
  verifyManifest(manifest, ref.manifestHash, expectation);
  if (manifest.releaseId !== ref.releaseId) throw new Error("Catalog manifest does not match the configured release");
  const entries = Object.entries(manifest.partitions ?? {});
  const files = new Map<string, Buffer>();
  let next = 0;
  async function worker() {
    while (!load.signal.aborted && next < entries.length) {
      const [key, entry] = entries[next++];
      if (entry.bytes > options.maxObjectBytes) throw new Error("Catalog partition too large");
      files.set(key, await read(entry.sha256, options.maxObjectBytes));
    }
  }
  try {
    await Promise.all(Array.from({ length: Math.max(1, Math.min(options.concurrency, entries.length)) }, worker));
  } catch (error) {
    load.abort();
    throw error;
  }
  const verified = verifyExport({ manifest, manifestHash: ref.manifestHash, files }, ref.manifestHash, expectation);
  const items = new Map(verified.map(item => [item.itemId, freezeJson(item)]));
  const cells = new Map<string, CatalogItem[]>();
  for (const item of [...items.values()].sort((a, b) => (a.itemId < b.itemId ? -1 : 1))) {
    const key = `${item.grade}/${item.challenge}/${item.skill}`;
    const rows = cells.get(key);
    if (rows) rows.push(item);
    else cells.set(key, [item]);
  }
  const bytes = [...files.values()].reduce((n, b) => n + b.length, manifestBytes.length);
  for (const rows of cells.values()) Object.freeze(rows);
  return Object.freeze({
    ref: Object.freeze({ ...ref }), manifest: freezeJson(manifest),
    items: readOnlyIndex(items), cells: readOnlyIndex(cells), bytes,
  });
}

export type RegistryState = "disabled" | "ready" | "drain" | "unavailable";

export class NovaCatalogUnavailable extends Error {
  constructor(readonly code: "NOT_READY" | "RELEASE_REVOKED" | "UNSUPPORTED_CHECKPOINT" | "STALE_RELEASE") {
    super(code);
    this.name = "NovaCatalogUnavailable";
  }
}

/**
 * Holds verified releases. Active release loads at start; resume-only releases
 * load on first use with concurrent loads deduplicated. Indexes are cached by
 * manifest hash, so answering never downloads a bank.
 */
export class NovaCatalogRegistry {
  private readonly loaded = new Map<string, LoadedRelease>();
  private readonly pending = new Map<string, Promise<LoadedRelease>>();
  private retryTimer?: NodeJS.Timeout;
  private retryFloorMs = 1_000;
  private failed = false;
  private stopped = false;
  downloads = 0;

  constructor(private readonly config: NovaConfig, private readonly source: CatalogSource | null, private readonly options: LoadOptions = DEFAULT_LOAD) {}

  get state(): RegistryState {
    if (this.config.mode === "disabled" || this.stopped) return "disabled";
    if (!this.activeRef() || !this.loaded.has(this.activeRef()!.manifestHash)) return "unavailable";
    return this.config.mode;
  }

  private activeRef() {
    return this.config.mode === "disabled" ? undefined : this.config.releases.find(r => r.state === "active");
  }

  /** Load the active release. Errors leave the registry unavailable (fail closed), never partially installed. */
  async start(): Promise<RegistryState> {
    const active = this.activeRef();
    if (!active || !this.source || this.stopped || this.retryTimer) return this.state;
    try {
      await this.ensure(active);
      this.failed = false;
    } catch {
      this.failed = true;
      this.scheduleRecovery();
    }
    return this.state;
  }

  // Only one timer owns recovery, even if many callers joined the failed load.
  private scheduleRecovery() {
    if (this.retryTimer || this.stopped) return;
    const delay = randomInt(this.retryFloorMs, this.retryFloorMs * 2 + 1);
    this.retryFloorMs = Math.min(this.retryFloorMs * 2, 30_000);
    this.retryTimer = setTimeout(() => {
      this.retryTimer = undefined;
      void this.start();
    }, delay);
    this.retryTimer.unref();
  }

  /** Stop background work when the registry is retired. */
  stop() {
    this.stopped = true;
    clearTimeout(this.retryTimer);
    this.retryTimer = undefined;
  }

  get lastLoadFailed() { return this.failed; }

  // US18: an on-demand (resume-only) load that failed is not retried by each
  // request: wait a bounded, doubling interval (1 s to 60 s) before the next try.
  private readonly backoff = new Map<string, { until: number; delay: number }>();

  private ensure(ref: ReleaseRef): Promise<LoadedRelease> {
    const hit = this.loaded.get(ref.manifestHash);
    if (hit) return Promise.resolve(hit);
    let load = this.pending.get(ref.manifestHash);
    if (!load) {
      if (!this.source) return Promise.reject(new NovaCatalogUnavailable("NOT_READY"));
      const wait = this.backoff.get(ref.manifestHash);
      if (ref.state !== "active" && wait && Date.now() < wait.until) return Promise.reject(new NovaCatalogUnavailable("NOT_READY"));
      load = loadRelease(this.source, ref, this.options, () => { this.downloads++; })
        .then(release => { this.loaded.set(ref.manifestHash, release); this.backoff.delete(ref.manifestHash); return release; },
          error => {
            const delay = Math.min((wait?.delay ?? 500) * 2, 60_000);
            this.backoff.set(ref.manifestHash, { until: Date.now() + delay, delay });
            throw error;
          })
        .finally(() => this.pending.delete(ref.manifestHash));
      this.pending.set(ref.manifestHash, load);
    }
    return load;
  }

  /** Release for a new run. Only the active release, only in `ready`. */
  forStart(requested?: { releaseId: string }): LoadedRelease {
    if (this.state !== "ready") throw new NovaCatalogUnavailable("NOT_READY");
    const release = this.loaded.get(this.activeRef()!.manifestHash)!;
    if (requested && requested.releaseId !== release.ref.releaseId) throw new NovaCatalogUnavailable("STALE_RELEASE");
    return release;
  }

  /** An unsigned historical save is never allowed to select a private catalog. */
  async forLegacy(allowed: ReadonlySet<string>): Promise<LoadedRelease> {
    const active = this.forStart();
    if (allowed.has(active.ref.manifestHash)) return active;
    const matches = this.readyPayload()?.releases.filter(r => r.state === "resume-only" && allowed.has(r.digest));
    if (matches?.length !== 1) throw new NovaCatalogUnavailable("UNSUPPORTED_CHECKPOINT");
    return this.forResume(matches[0].digest);
  }

  /** Release pinned by an existing receipt. Revoked and unknown releases are never substituted. */
  async forResume(manifestHash: string): Promise<LoadedRelease> {
    if (this.config.mode === "disabled" || this.stopped) throw new NovaCatalogUnavailable("NOT_READY");
    const ref = this.config.releases.find(r => r.manifestHash === manifestHash);
    if (!ref) throw new NovaCatalogUnavailable("UNSUPPORTED_CHECKPOINT");
    if (ref.state === "revoked") throw new NovaCatalogUnavailable("RELEASE_REVOKED");
    if (ref.state === "active" && this.retryTimer) throw new NovaCatalogUnavailable("NOT_READY");
    try {
      return await this.ensure(ref);
    } catch (error) {
      if (error instanceof NovaCatalogUnavailable) throw error;
      throw new NovaCatalogUnavailable("NOT_READY");
    }
  }

  /** Safe `/ready` body, or null for 503. No bucket, path, key or error detail. */
  readyPayload() {
    const state = this.state;
    if (state !== "ready" && state !== "drain" || this.config.mode === "disabled") return null;
    const active = this.loaded.get(this.activeRef()!.manifestHash)!;
    return {
      protocol: NOVA_PROTOCOL,
      status: state,
      start: state === "ready",
      resume: true,
      worldMap: NOVA_WORLD_MAP_VERSION,
      locales: active.manifest.locales,
      releases: this.config.releases.filter(r => r.state !== "revoked").map(r => ({
        releaseId: r.releaseId,
        digest: r.manifestHash,
        state: r.state as "active" | "resume-only",
      })),
    };
  }
}
