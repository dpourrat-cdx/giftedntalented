import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { NOVA_LEGACY_EDITIONS } from "../../validators/nova.validators.js";
import { FileCatalogSource, loadRelease } from "./catalog-provider.js";
import { sha256 } from "./catalog-release.js";

const backend = path.resolve(import.meta.dirname, "../../..");
const dirs: string[] = [];
function scratch() {
  const dir = mkdtempSync(path.join(tmpdir(), "nova-export-test-"));
  dirs.push(dir);
  return dir;
}
afterEach(() => { for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true }); });

function run(out: string, ...args: string[]) {
  return spawnSync(process.execPath, ["--import", "tsx", "scripts/nova-export-catalog.ts", "--out", out, ...args],
    { cwd: backend, encoding: "utf8" });
}

describe("private catalog command", () => {
  it("writes two loader-compatible immutable trees and prints only summary data", async () => {
    const out = scratch();
    const result = run(out);
    expect(result.status).toBe(0);
    expect(result.stdout).not.toMatch(/answerId|prompt|explanation|nq-g/);
    const summary = JSON.parse(result.stdout);
    expect(summary.twoCleanBuilds.identical).toBe(true);
    expect(summary.sourceParity.differences).toBe(0);
    for (const build of ["build-a", "build-b"]) {
      const source = new FileCatalogSource(path.join(out, build));
      const loaded = await loadRelease(source, { releaseId: summary.releaseId, manifestHash: summary.manifestHash, state: "active" });
      expect(loaded.items.size).toBe(5040);
    }
    expect(run(out).status).not.toBe(0);
  }, 15_000);

  it.each(["declared", "computed"])("refuses a substitute historical file even with its %s digest", variant => {
    const out = scratch();
    const file = path.join(out, "synthetic.json");
    const data = JSON.stringify({ releaseId: NOVA_LEGACY_EDITIONS[1].releaseId, questions: [] });
    writeFileSync(file, data);
    const digest = variant === "computed" ? sha256(data) : NOVA_LEGACY_EDITIONS[1].digest;
    const result = run(out, "--historical", file, "--historical-digest", digest);
    expect(result.status).toBe(1);
    expect(result.stdout).toBe("");
    expect(existsSync(path.join(out, "build-a"))).toBe(false);
    const privateReport = JSON.parse(readFileSync(path.join(out, "diagnostics.json"), "utf8"));
    expect(privateReport.validation[0]).toMatch(/historical/i);
  });
});
