import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { runSmoke } from "../scripts/smoke-live-backend.js";

const origin = "https://dpourrat-cdx.github.io";
const root = origin + "/giftedntalented/";
const catalogUrl = root + "nova/data/catalog.json";
const readyUrl = "https://giftedntalented.onrender.com/api/v2/nova/ready";
const read = (path: string) => readFileSync(new URL("../../" + path, import.meta.url), "utf8");
const catalog = JSON.parse(read("nova/data/catalog.json"));
const modulePath = `nova/v/${catalog.assetId}/js/main.js`;
const active = { state: "active", digest: catalog.digest, releaseId: catalog.releaseId };
const previous = {
  state: "resume-only", releaseId: "practice-2026-12-v2",
  digest: "1b23373f8be2b072b28ada68c07099c0e7fe9b37378c98aad74abf3b1d530a40",
};
const ready = {
  protocol: "nova-guest-2", worldMap: "worlds-2026-12", status: "ready", start: true, resume: true,
  locales: ["en", "fr", "es"], releases: [previous, active],
};
const cors = { "Access-Control-Allow-Origin": origin };
const html = (path: string) => new Response(read(path), { headers: { "Content-Type": "text/html" } });
const healthy = () => Response.json(ready, { headers: cors });

function mockSite(overrides: Record<string, () => Response> = {}) {
  const routes: Record<string, () => Response> = {
    [catalogUrl]: () => Response.json(catalog),
    [root]: () => html("index.html"),
    [root + "nova/"]: () => html("nova/index.html"),
    [root + modulePath]: () => new Response(read(modulePath), { headers: { "Content-Type": "text/javascript" } }),
    [readyUrl]: healthy,
    ...overrides,
  };
  const fetch = vi.fn(async (url: string, options: RequestInit) => {
    options.signal?.throwIfAborted();
    return routes[url]();
  });
  vi.stubGlobal("fetch", fetch);
  return fetch;
}

describe("production smoke", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("only GETs the two shells, catalog, entry module and Pages-origin readiness", async () => {
    const fetch = mockSite();
    await runSmoke();
    const urls = fetch.mock.calls.map(([url]) => url);
    expect(urls.sort()).toEqual([root, root + "nova/", catalogUrl, root + modulePath, readyUrl].sort());
    for (const [url, options] of fetch.mock.calls) {
      expect(options).toEqual({
        method: "GET", credentials: "omit", redirect: "manual", cache: "no-store",
        signal: expect.any(AbortSignal), headers: url === readyUrl ? { Origin: origin } : {},
      });
    }
  });

  it.each([
    [{ status: "drain", start: false }, "drain mode"],
    [{ start: false }, "invalid response"],
    [{ resume: false }, "invalid response"],
    [{ protocol: "old" }, "invalid protocol"],
    [{ locales: ["en", "fr"] }, "every Pages locale"],
    [{ releases: [{ ...active, releaseId: "wrong-version" }] }, "active release"],
    [{ releases: [{ ...active, state: "resume-only" }, { ...previous, state: "active" }] }, "active release"],
    [{ releases: [{ ...active, digest: previous.digest }] }, "digest"],
    [{ releases: [active] }, "bilingual recovery"],
    [{ releases: [active, { ...previous, releaseId: "wrong-version" }] }, "bilingual recovery"],
    [{ releases: [active, { ...previous, digest: "a".repeat(64) }] }, "bilingual recovery"],
  ] as const)("rejects incompatible readiness %j without retrying", async (changes, message) => {
    const probe = vi.fn(() => Response.json({ ...ready, ...changes }, { headers: cors }));
    mockSite({ [readyUrl]: probe });
    await expect(runSmoke()).rejects.toThrow(message);
    expect(probe).toHaveBeenCalledOnce();
  });

  it.each([
    [readyUrl, () => Response.json(ready), "CORS"],
    [readyUrl, () => new Response("not JSON", { headers: { ...cors, "Content-Type": "application/json" } }), "invalid JSON"],
    [readyUrl, () => Response.redirect("https://example.org"), "HTTP 302"],
    [catalogUrl, () => Response.json({ ...catalog, api: "https://example.org" }), "invalid api"],
    [catalogUrl, () => Response.json({ ...catalog, assetId: "../bad" }), "invalid assetId"],
    [catalogUrl, () => Response.json({ ...catalog, rehearsal: true }), "invalid rehearsal"],
    [root, () => html("404.html"), "missing Nova Quest shell"],
    [root + "nova/", () => html("index.html"), "entry module"],
    [root + modulePath, () => html("404.html"), "expected application/javascript"],
    [root + modulePath, () => new Response("", { headers: { "Content-Type": "text/javascript" } }), "bootstrap"],
  ] as const)("detects bad delivery at %s", async (url, response, message) => {
    mockSite({ [url]: response });
    await expect(runSmoke()).rejects.toThrow(message);
  });

  it("reports both failing surfaces without printing private response data", async () => {
    const fail = () => new Response("do-not-echo", { status: 404 });
    mockSite({ [root]: fail, [readyUrl]: fail });
    await expect(runSmoke()).rejects.toMatchObject({
      message: `${root} (1/1): HTTP 404 (expected 200)\n${readyUrl} (1/3): HTTP 404 (expected 200)`,
    });
  });

  it("bounds requests and retries a timed-out readiness check", async () => {
    const timeout = vi.spyOn(AbortSignal, "timeout").mockImplementation(ms =>
      ms === 45_000 ? AbortSignal.abort() : new AbortController().signal);
    mockSite();
    const failure = expect(runSmoke()).rejects.toThrow(`${readyUrl} (3/3): request timed out`);
    await vi.advanceTimersByTimeAsync(60_000);
    await failure;
    expect(timeout.mock.calls.map(([ms]) => ms).sort()).toEqual([
      15_000, 15_000, 15_000, 15_000, 45_000, 45_000, 45_000,
    ]);
  });

  it("allows a cold start, waiting between transient failures", async () => {
    const probe = vi.fn(healthy)
      .mockImplementationOnce(() => { throw new Error("do-not-echo"); })
      .mockImplementationOnce(() => new Response(null, { status: 503 }));
    mockSite({ [readyUrl]: probe });
    const result = runSmoke();
    await vi.advanceTimersByTimeAsync(29_999);
    expect(probe).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(30_001);
    await result;
    expect(probe).toHaveBeenCalledTimes(3);
    expect(console.warn).toHaveBeenCalledTimes(2);
    expect(console.warn).not.toHaveBeenCalledWith(expect.stringContaining("do-not-echo"));
  });

  it("fails after three attempts if Render stays unavailable", async () => {
    const probe = vi.fn(() => new Response(null, { status: 502 }));
    mockSite({ [readyUrl]: probe });
    const failure = expect(runSmoke()).rejects.toThrow(`${readyUrl} (3/3): HTTP 502`);
    await vi.advanceTimersByTimeAsync(60_000);
    await failure;
    expect(probe).toHaveBeenCalledTimes(3);
  });
});
