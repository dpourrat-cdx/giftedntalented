import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, expect, it } from "vitest";
import { NOVA_LEGACY_EDITIONS } from "../../validators/nova.validators.js";

const backend = path.resolve(import.meta.dirname, "../../..");
const dirs: string[] = [];
function scratch() {
  const dir = mkdtempSync(path.join(tmpdir(), "nova-workspace-test-"));
  dirs.push(dir);
  return dir;
}
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function run(out: string, ...args: string[]) {
  return spawnSync(process.execPath, ["--import", "tsx", "scripts/nova-export-catalog.ts", "--out", out, ...args],
    { cwd: backend, encoding: "utf8", timeout: 15000 });
}

it("refuses missing, nested and shared destinations before creating anything", () => {
  const dir = scratch();
  const child = path.join(dir, "new");
  expect(run(child).status).toBe(1);
  expect(existsSync(child)).toBe(false);
  chmodSync(dir, 0o755);
  expect(run(dir).status).toBe(1);
  expect(existsSync(path.join(dir, "build-a"))).toBe(false);
}, 15000);

it("accepts historical input only as a regular file inside the chosen private directory", () => {
  const outside = path.join(scratch(), "v32.json");
  writeFileSync(outside, "{}");
  for (const link of [true, false]) {
    const dir = scratch();
    const file = path.join(dir, "v32.json");
    if (link) symlinkSync(outside, file);
    else writeFileSync(file, "{}");
    const result = run(dir, "--historical", link ? file : outside, "--historical-digest", NOVA_LEGACY_EDITIONS[1].digest);
    expect(result.status).toBe(1);
    expect(result.stdout).toBe("");
    expect(readFileSync(path.join(dir, "diagnostics.json"), "utf8")).toContain("Historical file must be inside");
    expect(existsSync(path.join(dir, "build-a"))).toBe(false);
  }
}, 15000);
