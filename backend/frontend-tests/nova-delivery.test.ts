import { execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { expect, it, vi } from "vitest";
import { inventoryHash, staticInventory } from "../../scripts/nova/baseline-audit.mjs";

const root = resolve(import.meta.dirname, "../..");
const read = (path: string) => readFileSync(join(root, path), "utf8");
const old = "20f8108aecf3b9aac2b23bb9773a178be2cc475edcc5b0aa7a12144c063926b9";
const candidate = "9855ef27d2bd2fafbb726ab74f97c9c2ed63f4a6c4437bdf9f3c9599bab73adf";
const settings = JSON.parse(read("nova/data/catalog.json"));
const origin = "https://giftedntalented.onrender.com";
const api = settings.assetId === candidate;

it("accepts only the pinned live or replacement tree, independent of the historical fixtures", async () => {
  expect([old, candidate]).toContain(settings.assetId);
  const files = await staticInventory(root);
  expect(Object.keys(files)).toHaveLength(api ? 787 : 799);
  expect(inventoryHash(files)).toBe(api
    ? "092b990c985d22a2901a6eba4180292ff9f68bf1df5c254fc97559e9c883f3a9"
    : "f5f6efeb13583699696a91b99bf2778c144a1ed78c42cafda2b94e785dea75f2");
  for (const key of ["backend", "docs", "scripts", "supabase", "question-bank.js", "render-static"]) {
    expect(read("_config.yml")).toContain("  - " + key + "\n");
  }
  const base = "nova/v/" + settings.assetId + "/";
  for (const path of ["index.html", "nova/index.html"]) {
    const html = read(path);
    if (api) expect(html).toContain("in English, French and Spanish.");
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
      expect(file).not.toMatch(/(?:\.(?:mp3|m4a)$|\/(?:quality|audition|report)(?:\.js|\/))/);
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
  it("offers three language names with all 25 books and rejects non-production API clients", async () => {
    const base = "nova/v/" + candidate + "/";
    const { createQuestionApi } = await import(join(root, base, "js/core/question-api.js"));
    const { languageNames } = await import(join(root, base, "js/core/text.js"));
    expect(languageNames).toEqual({ en: "English", fr: "Français", es: "Español" });
    for (const url of ["https://example.org", "http://127.0.0.1:4200"]) {
      expect(() => createQuestionApi({ base: url + "/api/v2/nova/" })).toThrow();
    }
    const worlds = JSON.parse(read(base + "data/worlds.json"));
    expect(worlds).toHaveLength(25);
    for (const world of worlds) {
      expect(world.es.title.trim()).toBeTruthy();
      const story = JSON.parse(read(base + "worlds/" + world.id + "/story.json"));
      expect(story.es.chapters).toHaveLength(8);
      expect(story.es.finales).toHaveLength(5);
    }
  });
  it("pins the production API and reads only its public catalog pointer, without credentials", async () => {
    const base = join(root, "nova/v", candidate, "js");
    const { validateRelease } = await import(join(base, "release.js"));
    const { verifyApiCatalog } = await import(join(base, "core/api-catalog.js"));
    const mount = new URL("https://dpourrat-cdx.github.io/giftedntalented/nova/");
    const features = validateRelease(settings, true, mount);
    expect(features.previous.digest).toBe("1b23373f8be2b072b28ada68c07099c0e7fe9b37378c98aad74abf3b1d530a40");
    expect(settings.digest).toBe("8f3184cc6fe13c83d170ce8692fab5923cf8c43d55db99363866fe7e6a6e572f");
    expect(settings.releaseId).toBe("practice-2026-12-es-beta1");
    expect(validateRelease(settings,true,new URL("https://giftedntalented-frontend-preview.onrender.com/nova/")).guestApi).toBe(features.guestApi);
    expect(() => validateRelease(settings,true,new URL("https://example.test/giftedntalented/nova/"))).toThrow();
    expect(features.guestApi).toBe(origin + "/api/v2/nova/");
    expect(features.adminUrl).toBe(origin + "/nova-admin/");
    expect(settings.locales).toEqual(["en","fr","es"]);
    expect(() => validateRelease({...settings,locales:["en","fr"]}, true, mount)).toThrow();
    expect(() => validateRelease(settings, false, mount)).toThrow();
    for (const change of [{parts: {}}, {rehearsal: true}, {api: origin + "/extra"}, {api:"https://example.org"}, {digest: "0".repeat(64)}]) {
      expect(() => validateRelease({ ...settings, ...change }, true, mount)).toThrow();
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
