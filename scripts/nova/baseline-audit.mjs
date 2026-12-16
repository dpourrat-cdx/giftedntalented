#!/usr/bin/env node
// Read-only, reproducible Nova Quest baseline (US01, epic #165).
//
// Prints a sanitized JSON report: inventory hash, catalog identity, partition
// hashes and per-cell counts. It never prints prompts, choices, answer keys or
// explanations. `--live <base>` additionally compares every inventoried file
// with a deployed static host using GET requests only. Nothing is written.
import { createHash } from "node:crypto";
import { lstat, readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const STATIC_ROOTS = Object.freeze(["index.html", "404.html", "nova"]);
export const SKILLS = Object.freeze([
  "Verbal", "Math", "Nonverbal", "Spatial", "Patterns", "Analogies", "Categories", "Logic",
]);
export const CHALLENGES = Object.freeze(["standard", "advanced", "gifted-challenge"]);
export const LOCALES = Object.freeze(["en", "fr"]);
const BASELINE_GRADES = [1, 2, 3, 4, 5];
const BASELINE_DIGEST = "cdf034dba2d7225fd35f80aa7426ac0b5c0d6e67e80b8c729ef2b986908aa36d";
const BASELINE_INVENTORY = "f5f6efeb13583699696a91b99bf2778c144a1ed78c42cafda2b94e785dea75f2";
const text = value => typeof value === "string" && value.trim().length > 0;
const readBytes = file => readFile(file);

export const sha256 = data => createHash("sha256").update(data).digest("hex");

// Same algorithm as scripts/render-static-build.mjs, so the result is comparable
// with its pinned inventory.
export async function staticInventory(repoRoot, roots = STATIC_ROOTS) {
  const inventory = {};
  async function inspect(relative) {
    const absolute = path.join(repoRoot, relative);
    const info = await lstat(absolute);
    if (info.isDirectory()) {
      for (const name of await readdir(absolute)) await inspect(relative + "/" + name);
      return;
    }
    if (!info.isFile()) throw new Error("Unexpected static entry: " + relative);
    inventory[relative] = sha256(await readFile(absolute));
  }
  for (const entry of roots) await inspect(entry);
  return inventory;
}

export const inventoryHash = inventory =>
  sha256(JSON.stringify(inventory, Object.keys(inventory).sort()));

// Mirrors nova/v/*/js/core/bank.js: the digest covers the sorted partition map.
export function partitionMapDigest(parts) {
  const sorted = Object.keys(parts).sort((a, b) => a.localeCompare(b, "en"));
  return sha256(JSON.stringify(parts, sorted));
}

function fail(errors, message) {
  errors.push(message);
}

function checkQuestion(question, key, index, errors, seen) {
  const [grade, challenge] = key.split("/");
  const where = key + " row " + (index + 1);
  if (!question || typeof question !== "object") return fail(errors, where + ": invalid question");
  if (!/^nq-[a-zA-Z0-9-]{1,73}$/.test(question.itemId) || !text(question.familyId)) fail(errors, where + ": invalid identity");
  if (question.grade !== Number(grade) || question.challenge !== challenge) fail(errors, where + ": wrong partition");
  if (!SKILLS.includes(question?.skill)) fail(errors, where + ": unknown skill");
  if (seen.items.has(question.itemId)) fail(errors, where + ": duplicate item");
  if (seen.families.has(question.familyId)) fail(errors, where + ": duplicate family");
  seen.items.add(question.itemId);
  seen.families.add(question.familyId);
  if (!Number.isInteger(question.revision) || question.revision < 1) fail(errors, where + ": bad revision");
  const ids = Array.isArray(question.choices) ? question.choices.map(choice => choice?.id) : [];
  if (ids.length !== 4 || !["c01", "c02", "c03", "c04"].every(id => ids.includes(id))) fail(errors, where + ": needs four distinct choices");
  if (!ids.includes(question.answerId)) fail(errors, where + ": key is not a choice");
  if (!text(question.prompt) || !text(question.explanation) || !Array.isArray(question.choices) ||
      question.choices.some(choice => !text(choice?.text))) fail(errors, where + ": incomplete en locale");
  const fr = question.fr;
  const frIds = fr && typeof fr.choices === "object" && fr.choices !== null ? Object.keys(fr.choices).sort() : [];
  if (!fr || !text(fr.prompt) || !text(fr.explanation) || frIds.some(id => !text(fr.choices[id])) ||
      JSON.stringify(frIds) !== JSON.stringify([...ids].sort())) {
    fail(errors, where + ": incomplete fr locale");
  }
}

// Validate the public catalog structurally and return counts only.
export async function auditCatalog(repoRoot, { readFileImpl = readBytes } = {}) {
  const errors = [];
  const dataDir = path.join(repoRoot, "nova", "data");
  const manifest = JSON.parse((await readFileImpl(path.join(dataDir, "catalog.json"))).toString("utf8"));
  const parts = manifest.parts ?? {};
  if (partitionMapDigest(parts) !== manifest.digest) fail(errors, "partition map digest mismatch");
  if (manifest.releaseId !== "practice-2026-12-v2" || manifest.digest !== BASELINE_DIGEST) fail(errors, "unexpected baseline release");
  if (JSON.stringify(manifest.grades) !== JSON.stringify(BASELINE_GRADES)) fail(errors, "unexpected baseline grades");
  const expectedKeys = BASELINE_GRADES.flatMap(grade => CHALLENGES.map(challenge => grade + "/" + challenge));
  if (JSON.stringify(Object.keys(parts).sort()) !== JSON.stringify(expectedKeys.sort())) {
    fail(errors, "partition keys differ from grades x challenges");
  }
  const seen = { items: new Set(), families: new Set() };
  const partitions = {};
  let bytes = 0;
  for (const key of expectedKeys) {
    if (!/^[0-9a-f]{64}$/.test(parts[key])) { fail(errors, key + ": missing or invalid partition hash"); continue; }
    let raw;
    try { raw = await readFileImpl(path.join(dataDir, parts[key] + ".json")); }
    catch { fail(errors, key + ": unreadable partition"); continue; }
    bytes += raw.length;
    if (sha256(raw) !== parts[key]) fail(errors, key + ": file hash mismatch");
    let bank;
    try { bank = JSON.parse(raw.toString("utf8")); }
    catch { fail(errors, key + ": invalid partition JSON"); continue; }
    if (bank?.releaseId !== manifest.releaseId) fail(errors, key + ": wrong releaseId");
    const questions = Array.isArray(bank?.questions) ? bank.questions : [];
    const perSkill = Object.fromEntries(SKILLS.map(skill => [skill, 0]));
    for (const [index, question] of questions.entries()) {
      checkQuestion(question, key, index, errors, seen);
      if (Object.hasOwn(perSkill, question?.skill)) perSkill[question.skill] += 1;
    }
    if (Object.values(perSkill).some(n => n !== 42)) fail(errors, key + ": wrong cell depth");
    partitions[key] = { hash: parts[key], bytes: raw.length, questions: questions.length, perSkill };
  }
  const cellCounts = Object.values(partitions).flatMap(part => Object.values(part.perSkill));
  return {
    releaseId: manifest.releaseId,
    assetId: manifest.assetId,
    digest: manifest.digest,
    readingHash: manifest.readingHash,
    grades: manifest.grades,
    locales: [...LOCALES],
    partitions,
    totals: {
      partitions: Object.keys(partitions).length,
      bytes,
      questions: Object.values(partitions).reduce((sum, part) => sum + part.questions, 0),
      uniqueItems: seen.items.size,
      uniqueFamilies: seen.families.size,
      cells: cellCounts.length,
      minPerCell: cellCounts.length ? Math.min(...cellCounts) : 0,
      maxPerCell: cellCounts.length ? Math.max(...cellCounts) : 0,
    },
    errors,
  };
}

// Compare deployed bytes with the local inventory. GET only; bounded concurrency.
export async function compareLive(base, inventory, { fetchImpl = fetch, concurrency = 8 } = {}) {
  const prefix = base.endsWith("/") ? base : base + "/";
  const files = Object.keys(inventory).sort();
  const mismatched = [];
  const missing = [];
  let next = 0;
  async function worker() {
    while (next < files.length) {
      const file = files[next++];
      const response = await fetchImpl(new URL(file, prefix), { method: "GET", redirect: "error", cache: "no-store" });
      if (!response.ok) {
        missing.push(file + " (" + response.status + ")");
        continue;
      }
      const body = Buffer.from(await response.arrayBuffer());
      if (sha256(body) !== inventory[file]) mismatched.push(file);
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, files.length) }, worker));
  return { base: prefix, checked: files.length, matched: files.length - mismatched.length - missing.length,
    mismatched: mismatched.sort(), missing: missing.sort() };
}

export async function buildReport(repoRoot, { live = null, fetchImpl = fetch } = {}) {
  const inventory = await staticInventory(repoRoot);
  const hash = inventoryHash(inventory);
  const report = {
    tool: "scripts/nova/baseline-audit.mjs",
    staticInventory: { files: Object.keys(inventory).length, hash, matchesBaseline: hash === BASELINE_INVENTORY },
    catalog: await auditCatalog(repoRoot),
  };
  if (live) report.live = await compareLive(live, inventory, { fetchImpl });
  return report;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const args = process.argv.slice(2);
  const liveIndex = args.indexOf("--live");
  const live = liveIndex >= 0 ? args[liveIndex + 1] : null;
  if (liveIndex >= 0 && !/^https:\/\//.test(live ?? "")) {
    console.error("--live requires an https:// base URL");
    process.exit(2);
  }
  const repoRoot = fileURLToPath(new URL("../../", import.meta.url));
  const report = await buildReport(repoRoot, { live });
  console.log(JSON.stringify(report, null, 2));
  const liveBad = report.live && (report.live.mismatched.length || report.live.missing.length);
  process.exitCode = !report.staticInventory.matchesBaseline || report.catalog.errors.length || liveBad ? 1 : 0;
}
