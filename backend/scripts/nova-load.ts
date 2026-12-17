// US22 (#187), local evidence: 30 concurrent synthetic players over real HTTP
// against the hardened app (mount, CORS, limits, signed receipts) with the
// published v33 release in memory. Each plays one timed Full run (64 answers).
// Think time is compressed (default 150-300 ms) so limits are raised here;
// the classroom budget is checked arithmetically in the output.
// Usage: npx --prefix backend tsx backend/scripts/nova-load.ts [players]
import "../src/test/setup.js";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { randomBytes, randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import { exportJWK, generateKeyPair } from "jose";
import { buildApp } from "../src/app.js";
import { canonicalJson, exportRelease, V33_EXPECTATION } from "../src/services/nova/catalog-release.js";
import { NovaCatalogRegistry, type CatalogSource } from "../src/services/nova/catalog-provider.js";
import { NovaReceiptCodec } from "../src/services/nova/receipt.js";

const players = Number(process.argv[2] ?? 30);
if (!Number.isInteger(players) || players < 1 || players > 30) throw new Error("Expected 1-30 local players");
// #204 supplies the historical fixture once the Pages build drops the v33 bank.
const fixture = path.resolve(import.meta.dirname, "nova-v33.ts");
const root = existsSync(fixture) ? (await import(fixture)).fixtureRoot() : path.resolve(import.meta.dirname, "../..");
const data = path.join(root, "nova/data");
const manifest = JSON.parse(readFileSync(path.join(data, "catalog.json"), "utf8"));
const bodies = new Map<string, Buffer>(Object.values<string>(manifest.parts).map(h => [h, readFileSync(path.join(data, h + ".json"))]));
const exported = exportRelease({ manifest, bodies }, V33_EXPECTATION);
const objects = new Map<string, Buffer>([["manifest", Buffer.from(canonicalJson(exported.manifest))]]);
for (const [k, b] of exported.files) objects.set(exported.manifest.partitions[k].sha256, b);
const source: CatalogSource = { async read(p) { return objects.get(p.split("/").at(-1)!.slice(0, -5))!; } };
const ref = { releaseId: exported.manifest.releaseId, manifestHash: exported.manifestHash, state: "active" as const };
const registry = new NovaCatalogRegistry({ mode: "ready", releases: [ref], source: { kind: "file", dir: "unused" } }, source);
const t0 = performance.now();
if (await registry.start() !== "ready") throw new Error("Catalog did not start");
const loadMs = Math.round(performance.now() - t0);
const { privateKey } = await generateKeyPair("EdDSA", { crv: "Ed25519", extractable: true });
const receipts = await NovaReceiptCodec.create([{ kid: "load", state: "active", jwk: (await exportJWK(privateKey)) as Record<string, string> }], h => registry.forResume(h));
const app = buildApp({ deps: { registry, receipts, seedKey: randomBytes(32) },
  limits: { windowMs: 60_000, runs: 10_000, answers: 100_000, resume: 10_000, timeout: 10_000, legacy: 10_000 } });
const server = app.listen(0, "127.0.0.1");
await new Promise(r => server.once("listening", r));
const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/v2/nova/`;
const lat: Record<string, number[]> = { runs: [], answers: [] };
let errors = 0;
const post = async (op: string, body: unknown) => {
  const s = performance.now();
  const res = await fetch(base + op, { method: "POST", headers: { "Content-Type": "application/json", Origin: "https://dpourrat-cdx.github.io" }, body: JSON.stringify(body) });
  lat[op].push(performance.now() - s);
  if (res.status !== 200) { errors++; return null; }
  return res.json();
};
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
const worlds = ["enchanted-forest", "pirate-treasure", "sky-buffalo", "glassback-whale", "two-skies"];
async function player(i: number) {
  const grade = (i % 5) + 1, runId = randomUUID();
  let r = await post("runs", { protocol: "nova-guest-2", requestId: randomUUID(), runId,
    release: { releaseId: ref.releaseId, digest: ref.manifestHash },
    setup: { grade, mode: "full", challenge: ["standard", "advanced", "gifted-challenge"][i % 3], worldId: worlds[grade - 1], timed: true } });
  if (!r) return;
  let q = r.question, receipt = r.receipt;
  let count = 0;
  while (q) {
    if (++count > 64) throw new Error("Unexpected extra question");
    await sleep(150 + Math.random() * 150);
    r = await post("answers", { protocol: "nova-guest-2", requestId: randomUUID(), runId, receipt, slot: q.slot, itemId: q.itemId, revision: q.revision, choiceId: q.choiceIds[Math.floor(Math.random() * 4)] });
    if (!r) return;
    receipt = r.receipt; q = r.next;
  }
  if (count !== 64) errors++;
}
const heap0 = process.memoryUsage().heapUsed;
const s = performance.now();
try {
  await Promise.all(Array.from({ length: players }, (_, i) => player(i)));
} finally {
  server.close();
  registry.stop();
}
const wall = (performance.now() - s) / 1000;
const pct = (a: number[], p: number) => { const x = [...a].sort((m, n) => m - n); return Math.round(x[Math.min(x.length - 1, Math.floor(p * x.length))]); };
const report = { players, catalogLoadMs: loadMs, requests: lat.runs.length + lat.answers.length, errors, wallSeconds: Math.round(wall),
  startMs: { p50: pct(lat.runs, .5), p95: pct(lat.runs, .95), p99: pct(lat.runs, .99) },
  answerMs: { p50: pct(lat.answers, .5), p95: pct(lat.answers, .95), p99: pct(lat.answers, .99) },
  heapMB: Math.round((process.memoryUsage().heapUsed - heap0) / 1048576),
  classroomAnswersPerMinute: { players: 30, atEvery3s: 600, defaultLimit: 1200 } };
console.log(JSON.stringify(report));
if (errors || lat.runs.length !== players || lat.answers.length !== players * 64) process.exitCode = 1;
