// Build the guest API from environment variables at boot (US20, epic #165).
//
// Disabled unless NOVA_API_MODE is ready or drain. v1 never needs these
// variables. An enabled but invalid configuration fails closed: v2 answers
// 503 and a generic reason is logged without any value. Settings:
//   NOVA_API_MODE          disabled (default) | ready | drain
//   NOVA_RELEASES          <releaseId>@<manifestHash>:active[,...:resume-only|revoked]
//   NOVA_CATALOG_SOURCE    storage (default) | file (refused in production)
//   NOVA_BUCKET            private Storage bucket (default nova-question-releases)
//   NOVA_CATALOG_DIR       local directory for the file source
//   NOVA_RECEIPT_KEYS      JSON Ed25519 key list (see receipt.ts)
//   NOVA_SELECTION_SEED    base64, at least 32 bytes, distinct from signing keys
//   NOVA_ALLOWED_ORIGINS   comma-separated exact https origins
//   NOVA_QUALITY_ENABLED   off unless "true"; see scripts/quality/README.md
//   NOVA_QUALITY_WRITER_URL  optional, dedicated login; never a catalog reader or owner
import { createClient } from "@supabase/supabase-js";
import { renewableReader } from "./reader-auth.js";
import { configuredWriter } from "./quality.js";
import { type Expectation, V33_EXPECTATION } from "./catalog-release.js";
import type { NovaRouterDeps } from "../../routes/nova.routes.js";
import { DEFAULT_NOVA_ORIGINS } from "../../routes/nova.mount.js";
import { DEFAULT_LOAD, FileCatalogSource, NovaCatalogRegistry, StorageCatalogSource, type StorageClient } from "./catalog-provider.js";
import { parseNovaConfig } from "./config.js";
import { NovaReceiptCodec, parseReceiptKeys } from "./receipt.js";

export type NovaRuntime = { deps: NovaRouterDeps | null; origins: string[]; problem: string | null; mode: string };

const ORIGIN = /^https:\/\/[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/;

export function parseOrigins(value: string | undefined): string[] {
  if (!value) return [...DEFAULT_NOVA_ORIGINS];
  const origins = value.split(",").map(s => s.trim()).filter(Boolean);
  if (!origins.length || origins.some(o => !ORIGIN.test(o))) throw new Error("NOVA_ALLOWED_ORIGINS must list exact https origins");
  return origins;
}

export function parseSeed(value: string | undefined): Buffer {
  const seed = Buffer.from(value ?? "", "base64");
  const encoded = seed.toString("base64");
  const unpadded = encoded.split("=", 1)[0];
  if (seed.length < 32 || (value !== encoded && value !== unpadded)) {
    throw new Error("NOVA_SELECTION_SEED must be base64 of at least 32 bytes");
  }
  return seed;
}

type RuntimeEnv = Record<string, string | undefined>;

// The v1 service role must never be the catalog reader. Staging must also
// prove a download-only Storage policy and refresh this token before expiry.
export function catalogReader(env: RuntimeEnv): StorageClient {
  const url = env.SUPABASE_URL;
  const key = env.NOVA_PUBLISHABLE_KEY;
  const token = env.NOVA_READER_TOKEN;
  if (!url || !ORIGIN.test(url) || !key?.startsWith("sb_publishable_") || key === env.SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error("Missing isolated catalog reader");
  }
  if (["NOVA_READER_ID", "NOVA_READER_EMAIL", "NOVA_READER_PASSWORD"].some(name => env[name] !== undefined)) {
    return renewableReader(url, key, env);
  }
  if (!token || token === env.SUPABASE_SERVICE_ROLE_KEY) throw new Error("Missing isolated catalog reader");
  const segments = token.split(".");
  if (segments.length !== 3 || !segments.every(part => /^[A-Za-z0-9_-]+$/.test(part))) throw new Error("Invalid reader");
  // Reject obvious misconfiguration. Storage verifies signature and permissions.
  const claims = JSON.parse(Buffer.from(segments[1], "base64url").toString("utf8"));
  if (claims.role !== "authenticated" || !Number.isSafeInteger(claims.exp) || claims.exp * 1000 <= Date.now()) {
    throw new Error("Invalid reader claims");
  }
  return createClient(url, key, { accessToken: () => Promise.resolve(token) });
}

// Deployment approval is explicit in code, not inferred from environment variables.
// Owner-authorized beta, not an independently reviewed edition. Keep out of PUBLIC_V33.
const spanishBetaPin = "8f3184cc6fe13c83d170ce8692fab5923cf8c43d55db99363866fe7e6a6e572f";
const spanishBeta: Expectation = {
  grades: [1, 2, 3, 4, 5], perCell: 42, locales: ["en", "fr", "es"], maxBytes: 1_000_000,
  source: {
    releaseId: "practice-2026-12-es-beta1",
    digest: "25ff92605b083a4bba084962c2ee7d697654387bd0afb5ca3f441ccef02dd169",
  },
  historicalManifests: [spanishBetaPin],
};
const approved = new Map<string, Expectation>(
  (V33_EXPECTATION.historicalManifests ?? []).map(pin => [pin, V33_EXPECTATION]),
);
approved.set(spanishBetaPin, spanishBeta);

export async function buildNovaRuntime(env: RuntimeEnv, storage?: StorageClient | null): Promise<NovaRuntime> {
  let problem = "INVALID_CONFIGURATION";
  try {
    const config = parseNovaConfig(env);
    const mode = config.mode;
    const origins = parseOrigins(env.NOVA_ALLOWED_ORIGINS);
    if (config.mode === "disabled") return { deps: null, origins, problem: null, mode };
    if (config.releases.some(ref => ref.state !== "revoked" &&
        approved.get(ref.manifestHash)?.source?.releaseId !== ref.releaseId)) {
      return { deps: null, origins, problem: "UNKNOWN_RELEASE", mode: "disabled" };
    }
    problem = "INVALID_SIGNING_CONFIGURATION";
    const keys = parseReceiptKeys(env.NOVA_RECEIPT_KEYS ?? "");
    const seedKey = parseSeed(env.NOVA_SELECTION_SEED);
    if (keys.some(k => [k.jwk.d, k.jwk.x].some(value => value && Buffer.from(value, "base64url").equals(seedKey)))) throw new Error("Seed reuses a signing key");
    problem = "INVALID_CATALOG_READER";
    const source = config.source.kind === "file"
      ? new FileCatalogSource(config.source.dir)
      : new StorageCatalogSource(storage ?? catalogReader(env), config.source.bucket);
    problem = "INVALID_SIGNING_CONFIGURATION";
    const registry = new NovaCatalogRegistry(config, source, { ...DEFAULT_LOAD, perManifest: approved });
    const receipts = await NovaReceiptCodec.create(keys, hash => registry.forResume(hash));
    void registry.start();
    return { deps: { registry, receipts, seedKey, quality: configuredWriter(env) }, origins, problem: null, mode };
  } catch {
    // Never log the value or the parser detail: they can contain key material.
    return { deps: null, origins: [...DEFAULT_NOVA_ORIGINS], problem, mode: "disabled" };
  }
}
