import { fileURLToPath } from "node:url";
import { z } from "zod";
import { NOVA_BASE_PATH, novaReadyResponse, novaRelease } from "../src/validators/nova.validators.js";

const pagesOrigin = "https://dpourrat-cdx.github.io";
const pages = pagesOrigin + "/giftedntalented/";
const api = "https://giftedntalented.onrender.com";
const readyUrl = api + NOVA_BASE_PATH + "/ready";
const transient = new Set([408, 429, 502, 503, 504]);
const hash = z.string().regex(/^[a-f0-9]{64}$/);
const catalogSchema = novaRelease.extend({
  api: z.literal(api),
  assetId: hash,
  readingHash: hash,
  rehearsal: z.literal(false),
  grades: z.tuple([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5)]),
  locales: z.tuple([z.literal("en"), z.literal("fr"), z.literal("es")]),
});

class ProbeError extends Error {
  constructor(message: string, readonly retryable = false) {
    super(message);
  }
}

async function request(url: string, media: string[]) {
  const nova = url === readyUrl;
  const signal = AbortSignal.timeout(nova ? 45_000 : 15_000);
  try {
    const response = await fetch(url, {
      method: "GET", credentials: "omit", redirect: "manual", cache: "no-store", signal,
      headers: nova ? { Origin: pagesOrigin } : {},
    });
    if (response.status !== 200) {
      void response.body?.cancel().catch(() => {
        // Keep the HTTP status as the primary failure even if the stream already closed.
      });
      throw new ProbeError(`HTTP ${response.status} (expected 200)`, transient.has(response.status));
    }
    const type = response.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
    if (!type || !media.includes(type)) throw new ProbeError(`wrong Content-Type, expected ${media.join(" or ")}`);
    if (nova && response.headers.get("access-control-allow-origin") !== pagesOrigin) {
      throw new ProbeError("CORS does not allow the Pages origin");
    }
    return await response.text();
  } catch (error) {
    if (error instanceof ProbeError) throw error;
    throw new ProbeError(signal.aborted ? "request timed out" : "network or response read failed", true);
  }
}

async function get(url: string, media: string[]) {
  const attempts = url === readyUrl ? 3 : 1;
  for (let attempt = 1; ; attempt++) {
    try {
      return await request(url, media);
    } catch (error) {
      if (!(error instanceof ProbeError)) throw error;
      const reason = `${url} (${attempt}/${attempts}): ${error.message}`;
      if (!error.retryable || attempt >= attempts) throw new ProbeError(reason);
      console.warn(`${reason}; retrying in 30s`);
      await new Promise(resolve => setTimeout(resolve, 30_000));
    }
  }
}

async function json<T>(url: string, schema: z.ZodType<T>) {
  const text = await get(url, ["application/json"]);
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new ProbeError(`${url}: invalid JSON`);
  }
  const parsed = schema.safeParse(data);
  if (!parsed.success) {
    // Use the schema's top-level field, not a validation message containing payload data.
    const field = parsed.error.issues[0]?.path[0];
    const path = typeof field === "string" && /^[a-zA-Z]{1,32}$/.test(field) ? field : "response or inconsistent fields";
    throw new ProbeError(`${url}: invalid ${path} in public contract`);
  }
  return parsed.data;
}

async function checkShell(url: string, assetPath: string) {
  const html = await get(url, ["text/html"]);
  if (!html.includes("<title>Nova Quest</title>") || !html.includes('<main id="main"')) {
    throw new ProbeError(`${url}: missing Nova Quest shell`);
  }
  if (!html.includes(`<script type="module" src="${assetPath}js/main.js">`)) {
    throw new ProbeError(`${url}: entry module does not match Pages catalog assetId`);
  }
  console.log(`OK ${url}: Nova Quest shell and asset version`);
}

async function checkPages() {
  const catalog = await json(pages + "nova/data/catalog.json", catalogSchema);
  // Only the validated hex asset ID enters a URL. Never follow links from HTML.
  const assets = `v/${catalog.assetId}/`;
  await checkShell(pages, "nova/" + assets);
  await checkShell(pages + "nova/", assets);
  const moduleUrl = pages + "nova/" + assets + "js/main.js";
  const source = await get(moduleUrl, ["application/javascript", "text/javascript"]);
  if (!source.includes("validateRelease") || !source.includes("data/catalog.json")) {
    throw new ProbeError(`${moduleUrl}: missing Nova catalog bootstrap`);
  }
  console.log("OK Pages: production catalog and entry module");
  return catalog;
}

async function checkReady() {
  const ready = await json(readyUrl, novaReadyResponse);
  if (ready.status !== "ready" || !ready.start || !ready.resume) {
    throw new ProbeError(`${readyUrl}: drain mode, new games unavailable`);
  }
  console.log("OK Nova v2: ready, start and resume enabled, Pages CORS allowed");
  return ready;
}

export async function runSmoke() {
  const [site, service] = await Promise.allSettled([checkPages(), checkReady()]);
  if (site.status === "rejected" || service.status === "rejected") {
    const failures = [site, service].filter(result => result.status === "rejected");
    throw new ProbeError(failures.map(({ reason }) =>
      reason instanceof ProbeError ? reason.message : "unexpected probe error").join("\n"));
  }

  const catalog = site.value;
  const active = service.value.releases.find(release => release.state === "active");
  if (active?.releaseId !== catalog.releaseId || active.digest !== catalog.digest) {
    throw new ProbeError("Nova v2 active release ID or digest differs from the Pages catalog");
  }
  const recovery = service.value.releases.find(release => release.releaseId === "practice-2026-12-v2");
  if (recovery?.state !== "resume-only" ||
      recovery.digest !== "1b23373f8be2b072b28ada68c07099c0e7fe9b37378c98aad74abf3b1d530a40") {
    throw new ProbeError("Nova v2 is missing the pinned bilingual recovery release in resume-only mode");
  }
  console.log("OK Nova v2: pinned bilingual recovery release available for existing games");
  if (!catalog.locales.every(locale => service.value.locales.includes(locale))) {
    throw new ProbeError("Nova v2 does not support every Pages locale");
  }
  console.log(`OK Pages and Nova v2 agree on ${catalog.releaseId}, digest and locales`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    await runSmoke();
  } catch (error) {
    console.error("Live smoke failed:", error instanceof ProbeError ? error.message : "unexpected error");
    process.exitCode = 1;
  }
}
