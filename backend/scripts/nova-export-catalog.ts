// Export the private Nova catalog twice, compare, read back and verify (US03).
//
// Usage (from the repository root):
//   npx --prefix backend tsx backend/scripts/nova-export-catalog.ts --out <private dir> [--historical <v32 bank.json> --historical-digest <its partition digest>]
//
// --out must be a private scratch directory directly under the OS temp directory:
// the export contains answer keys and
// explanations. Item-level diagnostics are written there (diagnostics.json);
// stdout carries counts and fingerprints only, safe for an issue comment.
import { lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fixtureRoot } from "./nova-v33.js";
import { parseArgs } from "node:util";
import { NOVA_LEGACY_EDITIONS } from "../src/validators/nova.validators.js";
import {
  type CatalogExport,
  CatalogError,
  type SourceRelease,
  canonicalJson,
  compareExports,
  compareHistorical,
  compareWithSource,
  exportRelease,
  publicSummary,
  sha256,
  verifyExport,
} from "../src/services/nova/catalog-release.js";

const repoRoot = path.resolve(import.meta.dirname, "../..");
const { values: { out, historical: historicalFile, "historical-digest": digest } } = parseArgs({
  options: { out: { type: "string" }, historical: { type: "string" }, "historical-digest": { type: "string" } },
});
// Select an existing mkdtemp directory, never create a caller-supplied path.
function workspace(requested?: string) {
  if (!requested || !path.isAbsolute(requested) || requested !== path.normalize(requested)) {
    throw new Error("Expected --out <absolute private scratch directory>");
  }
  const root = realpathSync(tmpdir());
  const base = path.dirname(requested);
  if (base !== root && base !== path.resolve(tmpdir())) throw new Error("Expected a direct child of the temporary directory");
  const entry = readdirSync(root, { withFileTypes: true }).find(e => e.isDirectory() && e.name === path.basename(requested));
  if (!entry) throw new Error("Expected an existing, non-linked scratch directory");
  const dir = path.join(root, entry.name);
  const stats = lstatSync(dir);
  const relative = path.relative(realpathSync(repoRoot), dir);
  if (!stats.isDirectory() || stats.uid !== process.getuid?.() || (stats.mode & 0o077) !== 0 ||
      (!relative.startsWith(".." + path.sep) && !path.isAbsolute(relative))) {
    throw new Error("Expected an owner-only directory outside the repository");
  }
  return dir;
}
const outAbs = workspace(out);
const privateFile = { flag: "wx", mode: 0o600 } as const;

function partitionFile(dir: string, digest: string) {
  if (!/^[a-f0-9]{64}$/.test(digest)) throw new CatalogError(["Invalid partition digest"]);
  return path.join(dir, digest + ".json");
}

function historicalBytes(requested: string) {
  const entry = readdirSync(outAbs, { withFileTypes: true }).find(e => e.isFile() && e.name === path.basename(requested));
  if (!entry || path.join(out!, entry.name) !== requested) throw new CatalogError(["Historical file must be inside the scratch directory"]);
  const file = path.join(outAbs, entry.name);
  const stats = lstatSync(file);
  if (!stats.isFile() || stats.nlink !== 1 || stats.size > 16 * 1024 * 1024) throw new CatalogError(["Invalid historical file"]);
  return readFileSync(file);
}

function readSourceFromDisk(): SourceRelease {
  const dataDir = path.join(fixtureRoot(), "nova", "data");
  const manifest = JSON.parse(readFileSync(path.join(dataDir, "catalog.json"), "utf8"));
  const bodies = new Map<string, Buffer>(Object.values<string>(manifest.parts).map(h => [h, readFileSync(partitionFile(dataDir, h))]));
  return { manifest, bodies };
}

function write(name: string, exported: CatalogExport) {
  const root = path.join(outAbs, name);
  mkdirSync(root, { mode: 0o700 });
  const dir = path.join(root, exported.manifest.releaseId, exported.manifestHash);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  for (const [key, body] of exported.files) writeFileSync(partitionFile(dir, exported.manifest.partitions[key].sha256), body, privateFile);
  writeFileSync(path.join(dir, "manifest.json"), canonicalJson(exported.manifest), privateFile);
  return dir;
}

function readBack(dir: string): CatalogExport {
  const manifest = JSON.parse(readFileSync(path.join(dir, "manifest.json"), "utf8"));
  const files = new Map<string, Buffer>(Object.entries<{ sha256: string }>(manifest.partitions)
    .map(([key, entry]) => [key, readFileSync(partitionFile(dir, entry.sha256))]));
  return { manifest, manifestHash: "", files };
}

const diagnostics: Record<string, unknown> = {};
try {
  let historical;
  let legacy;
  if (historicalFile !== undefined || digest !== undefined) {
    const expected = NOVA_LEGACY_EDITIONS[1];
    if (!historicalFile || digest !== expected.digest) throw new CatalogError(["Historical file and pinned v32 digest are required together"]);
    const raw = historicalBytes(historicalFile);
    if (sha256(raw) !== digest) throw new CatalogError(["Historical file digest mismatch"]);
    const bank = JSON.parse(raw.toString("utf8"));
    if (bank.releaseId !== expected.releaseId || bank.questions?.length !== 960) throw new CatalogError(["Unexpected historical edition"]);
    const preliminary = exportRelease(readSourceFromDisk());
    historical = compareHistorical(bank.questions, verifyExport(preliminary, preliminary.manifestHash));
    diagnostics.historical = historical.diagnostics;
    if (historical.diagnostics.length) throw new CatalogError(historical.diagnostics);
    legacy = [{ releaseId: bank.releaseId, digest, items: bank.questions.map((q: { itemId: string }) => q.itemId) }];
  }
  const first = exportRelease(readSourceFromDisk(), undefined, undefined, legacy);
  const second = exportRelease(readSourceFromDisk(), undefined, undefined, legacy);
  const items = verifyExport(readBack(write("build-a", first)), first.manifestHash);
  const rebuilt = readBack(write("build-b", second));
  verifyExport(rebuilt, first.manifestHash);
  diagnostics.buildDiff = compareExports(first, { ...rebuilt, manifestHash: first.manifestHash });
  const source = readSourceFromDisk();
  diagnostics.sourceDiff = compareWithSource(items, [...source.bodies.values()].flatMap(b => JSON.parse(b.toString("utf8")).questions));
  writeFileSync(path.join(outAbs, "diagnostics.json"), JSON.stringify(diagnostics, null, 2), privateFile);
  console.log(JSON.stringify({
    ...publicSummary(first),
    twoCleanBuilds: { identical: (diagnostics.buildDiff as string[]).length === 0, differences: (diagnostics.buildDiff as string[]).length },
    sourceParity: { differences: (diagnostics.sourceDiff as string[]).length },
    historical: historical && { total: historical.total, unchanged: historical.unchanged, changed: historical.changed, missing: historical.missing },
  }, null, 2));
  if ((diagnostics.buildDiff as string[]).length || (diagnostics.sourceDiff as string[]).length) process.exitCode = 1;
} catch (error) {
  if (!(error instanceof CatalogError)) throw error;
  writeFileSync(path.join(outAbs, "diagnostics.json"), JSON.stringify({ validation: error.diagnostics }, null, 2), privateFile);
  console.error(error.message + " (details in the private diagnostics file)");
  process.exitCode = 1;
}
