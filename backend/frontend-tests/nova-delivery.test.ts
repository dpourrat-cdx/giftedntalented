import { execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { expect, it, vi } from "vitest";
import { inventoryHash, staticInventory } from "../../scripts/nova/baseline-audit.mjs";

const root = resolve(import.meta.dirname, "../..");
const read = (path: string) => readFileSync(join(root, path), "utf8");
const old = "20f8108aecf3b9aac2b23bb9773a178be2cc475edcc5b0aa7a12144c063926b9";
const candidate = "c651fda050680865385011576abd57ebdbbf5bebee4176973271e3e68a384687";
const settings = JSON.parse(read("nova/data/catalog.json"));
const origin = "https://giftedntalented.onrender.com";
const api = settings.assetId === candidate;

it("accepts only the pinned live or replacement tree, independent of the historical fixtures", async () => {
  expect([old, candidate]).toContain(settings.assetId);
  const files = await staticInventory(root);
  expect(Object.keys(files)).toHaveLength(api ? 787 : 799);
  expect(inventoryHash(files)).toBe(api
    ? "2798b67ad8cc15ddc55f93b95bac6767455e8b3f21b2834b7d03a4db70cca46d"
    : "f5f6efeb13583699696a91b99bf2778c144a1ed78c42cafda2b94e785dea75f2");
  for (const key of ["backend", "docs", "scripts", "supabase", "question-bank.js", "render-static"]) {
    expect(read("_config.yml")).toContain("  - " + key + "\n");
  }
  const base = "nova/v/" + settings.assetId + "/";
  for (const path of ["index.html", "nova/index.html"]) {
    const html = read(path);
    expect(html.includes('data-nova-mount="nova"')).toBe(path === "index.html");
    expect(html).toContain("connect-src 'self'" + (api ? " " + origin : "") + ";");
    const assets = [...html.matchAll(/(?:src|href)="([^"#]+)"/g)];
    expect(assets).toHaveLength(5);
    for (const [, relative] of assets) {
      const file = join(dirname(path), relative);
      expect(file.startsWith(base)).toBe(true);
      expect(files[file]).toBeTruthy();
    }
  }
  if (api) {
    expect(readdirSync(join(root, "nova/data"))).toEqual(["catalog.json"]);
    expect(readdirSync(join(root, "nova/v"))).toEqual([candidate]);
    for (const file of Object.keys(files)) {
      expect(file).not.toMatch(/\/core\/(bank|session|score|restore)\.js$/);
      if (file.endsWith(".json")) expect(read(file)).not.toMatch(/"(answerId|solutionId|explanations?|questions|parts)"\s*:/);
      if (file.endsWith(".js")) expect(read(file)).not.toMatch(/@local|@device|features\.preview|\(\?<(!|=)/);
    }
  }
});

function checkRecovery(html: string, prefix: string, files: Record<string, string>) {
  const links = [...html.matchAll(/(?:src|href)="([^"]+)"/g)].map(match => match[1]);
  const base = "nova/v/" + settings.assetId + "/";
  expect(links).toEqual([prefix + base + "css/base.css", prefix + base + "images/logo.webp", prefix]);
  for (const link of links) expect(files[link.slice(prefix.length) || "index.html"]).toBeTruthy();
}

it("links the Pages recovery screen to the installed release", async () => {
  checkRecovery(read("404.html"), "/giftedntalented/", await staticInventory(root));
});

it("builds only the reviewed static inventory and refuses a stray partition", async () => {
  const tmp = mkdtempSync(join(tmpdir(), "nova-delivery-"));
  try {
    const script = "scripts/render-static-build.mjs";
    for (const file of ["index.html", "404.html", "nova", script]) {
      cpSync(join(root, file), join(tmp, file), { recursive: true });
    }
    const run = () => execFileSync(process.execPath, [script], { cwd: tmp, stdio: "pipe" });
    run();
    const output = join(tmp, "render-static");
    expect(readdirSync(output).sort()).toEqual(["404.html", "index.html", "nova"]);
    const files = await staticInventory(root);
    const built = await staticInventory(output);
    expect(readFileSync(join(output, "404.html"), "utf8")).toBe(read("404.html").replaceAll("/giftedntalented/", "/"));
    checkRecovery(readFileSync(join(output, "404.html"), "utf8"), "/", built);
    expect({ ...built, "404.html": files["404.html"] }).toEqual(files);
    writeFileSync(join(tmp, "nova/data", "a".repeat(64) + ".json"), "{}");
    expect(run).toThrow(/content changed/);
    expect(await staticInventory(output)).toEqual(built);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}, 20000);

if (api) {
  it("pins the production API and reads only its public catalog pointer, without credentials", async () => {
    const base = join(root, "nova/v", candidate, "js");
    const { validateRelease } = await import(join(base, "release.js"));
    const { verifyApiCatalog } = await import(join(base, "core/api-catalog.js"));
    const mount = new URL("https://example.test/giftedntalented/nova/");
    const features = validateRelease(settings, true);
    expect(features.guestApi).toBe(origin + "/api/v2/nova/");
    expect(settings.locales).toEqual(["en","fr"]);
    expect(() => validateRelease({...settings,locales:["en","fr","es"]}, true)).toThrow();
    expect(() => validateRelease(settings, false)).toThrow();
    for (const change of [{parts: {}}, {rehearsal: true}, {api: origin + "/extra"}, {digest: "0".repeat(64)}]) {
      expect(() => validateRelease({ ...settings, ...change }, true)).toThrow();
    }
    const fetch = vi.fn().mockResolvedValueOnce(Response.json(settings))
      .mockResolvedValueOnce(Response.json({...settings, assetId: old}));
    vi.stubGlobal("fetch", fetch);
    try {
      const verify = () => verifyApiCatalog({...settings, ...features}, undefined, mount, validateRelease);
      await verify();
      await expect(verify()).rejects.toThrow(/Catalog changed/);
      expect(fetch).toHaveBeenCalledTimes(2);
      for (const [url, options] of fetch.mock.calls) {
        expect(url.href).toBe(mount.href + "data/catalog.json");
        expect(options).toMatchObject({ cache: "no-store", credentials: "omit", redirect: "error" });
      }
    } finally {
      vi.unstubAllGlobals();
    }
  });
}
