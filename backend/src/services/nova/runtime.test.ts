import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { exportJWK, generateKeyPair } from "jose";
import { afterAll, describe, expect, it, vi } from "vitest";
import { syntheticExport, writeExport } from "../../test/nova-synthetic.js";
import { publishedV33Export } from "../../test/nova-release.js";
import { PUBLIC_V33 } from "./catalog-release.js";
import { buildNovaRuntime, catalogReader, parseOrigins, parseSeed } from "./runtime.js";

const dir = mkdtempSync(path.join(tmpdir(), "nova-runtime-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
const exported = publishedV33Export();
writeExport(dir, exported);
const { privateKey } = await generateKeyPair("EdDSA", { crv: "Ed25519", extractable: true });
const keys = JSON.stringify([{ kid: "syn-a", state: "active", jwk: await exportJWK(privateKey) }]);
const seed = Buffer.alloc(32, 7).toString("base64");
const enabled = {
  NOVA_API_MODE: "ready", NOVA_RELEASES: `${exported.manifest.releaseId}@${exported.manifestHash}:active`,
  NOVA_CATALOG_SOURCE: "file", NOVA_CATALOG_DIR: dir, NOVA_RECEIPT_KEYS: keys, NOVA_SELECTION_SEED: seed,
};

describe("Nova runtime configuration", () => {
  const beta = "practice-2026-12-es-beta1";
  const pin = "8f3184cc6fe13c83d170ce8692fab5923cf8c43d55db99363866fe7e6a6e572f";
  it("allows the exact Spanish beta as a retained release, without expanding public v33 exceptions", async () => {
    expect(PUBLIC_V33).not.toContain(pin);
    const runtime = await buildNovaRuntime({
      ...enabled, NOVA_RELEASES: enabled.NOVA_RELEASES + "," + beta + "@" + pin + ":resume-only",
    }, null);
    expect(runtime.problem).toBeNull();
    try {
      await vi.waitFor(() => expect(runtime.deps!.registry.state).toBe("ready"), { timeout: 5000 });
      expect(runtime.deps!.registry.forStart().ref.manifestHash).toBe(exported.manifestHash);
      await expect(runtime.deps!.registry.forResume(pin)).rejects.toMatchObject({ code: "NOT_READY" });
    } finally {
      runtime.deps?.registry.stop();
    }
  });
  it.each([
    [beta, exported.manifestHash], [exported.manifest.releaseId, pin],
    [beta, "25ff92605b083a4bba084962c2ee7d697654387bd0afb5ca3f441ccef02dd169"], ["private-es-v2", pin],
  ])("rejects a mismatched beta identity %s @ %s", async (id, hash) => {
    const runtime = await buildNovaRuntime({ ...enabled, NOVA_RELEASES: id + "@" + hash + ":active" }, null);
    expect(runtime).toMatchObject({ mode: "disabled", problem: "UNKNOWN_RELEASE", deps: null });
  });
  it("rejects a familiar pin paired with another release ID", async () => {
    const runtime = await buildNovaRuntime({ ...enabled, NOVA_RELEASES: "other-release@" + exported.manifestHash + ":active" }, null);
    expect(runtime).toMatchObject({mode:"disabled",problem:"UNKNOWN_RELEASE",deps:null});
  });
  it("is disabled with no Nova variables and needs no secrets", async () => {
    expect(await buildNovaRuntime({}, null)).toMatchObject({ deps: null, problem: null, mode: "disabled", origins: ["https://dpourrat-cdx.github.io"] });
  });

  it("builds router dependencies from a complete configuration", async () => {
    const runtime = await buildNovaRuntime({ ...enabled, NOVA_ALLOWED_ORIGINS: "https://dpourrat-cdx.github.io" }, null);
    expect(runtime.problem).toBeNull();
    expect(runtime.deps).not.toBeNull();
    expect(runtime.deps!.seedKey.length).toBe(32);
    try {
      await vi.waitFor(() => expect(runtime.deps!.registry.state).toBe("ready"), { timeout: 5000 });
      expect(runtime.deps!.registry.forStart().ref.manifestHash).toBe(exported.manifestHash);
    } finally {
      runtime.deps!.registry.stop();
    }
  });

  it("distinguishes an unknown pin from temporary unavailability", async () => {
    const other = syntheticExport();
    const runtime = await buildNovaRuntime({ ...enabled, NOVA_RELEASES: other.manifest.releaseId + "@" + other.manifestHash + ":active" });
    expect(runtime).toMatchObject({ mode: "disabled", deps: null, problem: "UNKNOWN_RELEASE" });
  });

  it("requires a distinct unexpired authenticated reader, never the service role", () => {
    const token = (role: string, exp = Math.floor(Date.now() / 1000) + 60) =>
      "fixture." + Buffer.from(JSON.stringify({ role, exp })).toString("base64url") + ".fixture";
    const env = { SUPABASE_URL: "https://synthetic.supabase.co", NOVA_PUBLISHABLE_KEY: "sb_publishable_fixture",
      NOVA_READER_TOKEN: token("authenticated") };
    expect(() => catalogReader({ ...env, SUPABASE_SERVICE_ROLE_KEY: env.NOVA_READER_TOKEN })).toThrow();
    expect(() => catalogReader({ ...env, NOVA_READER_TOKEN: token("service_role") })).toThrow();
    expect(() => catalogReader({ ...env, NOVA_READER_TOKEN: token("authenticated", 1) })).toThrow();
    expect(() => catalogReader({ ...env, NOVA_READER_TOKEN: "malformed" })).toThrow();
    expect(catalogReader(env).storage.from("synthetic")).toHaveProperty("download");
  });

  it.each([
    ["missing keys", { NOVA_RECEIPT_KEYS: undefined }],
    ["short seed", { NOVA_SELECTION_SEED: Buffer.alloc(8).toString("base64") }],
    ["file source in production", { NODE_ENV: "production" }],
    ["storage without a client", { NOVA_CATALOG_SOURCE: "storage" }],
    ["wildcard origin", { NOVA_ALLOWED_ORIGINS: "https://*.github.io" }],
    ["http origin", { NOVA_ALLOWED_ORIGINS: "http://dpourrat-cdx.github.io" }],
    ["bad releases", { NOVA_RELEASES: "nope" }],
  ])("fails closed on %s without echoing values", async (_, change) => {
    const runtime = await buildNovaRuntime({ ...enabled, ...change } as Record<string, string | undefined>, null);
    expect(runtime.deps).toBeNull();
    expect(runtime.mode).toBe("disabled");
    expect(runtime.problem).toMatch(/^INVALID_(CONFIGURATION|SIGNING_CONFIGURATION|CATALOG_READER)$/);
    expect(runtime.problem).not.toContain(seed);
    expect(runtime.problem).not.toMatch(/"d"|privateKey|[A-Za-z0-9_-]{40,}/);
  });

  it("validates origins and seed strictly", () => {
    expect(parseOrigins("https://a.example, https://b.example")).toEqual(["https://a.example", "https://b.example"]);
    expect(() => parseOrigins("https://a.example/path")).toThrow();
    expect(parseSeed(seed).length).toBe(32);
    expect(parseSeed(seed.slice(0,-1))).toEqual(parseSeed(seed));
    const padded = Buffer.alloc(34, 17).toString("base64");
    expect(parseSeed(padded.slice(0,-2))).toEqual(parseSeed(padded));
    for (const invalid of [seed + "=", padded.slice(0,-1), seed + "=".repeat(4096), seed + "x"]) {
      expect(() => parseSeed(invalid)).toThrow();
    }
    expect(() => parseSeed("not base64!")).toThrow();
  });
});
