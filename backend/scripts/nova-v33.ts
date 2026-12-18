// Historical imports and legacy fixtures must not put the retired bank back on Pages.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, renameSync } from "node:fs";
import path from "node:path";

const revision = "f0cae4131c90b6f8f17b88ea87daf1503e90fa62";
const root = path.resolve(import.meta.dirname, "../..");
export const oldAssets = "nova/v/20f8108aecf3b9aac2b23bb9773a178be2cc475edcc5b0aa7a12144c063926b9";

export function fixtureRoot() {
  if (existsSync(path.join(root, oldAssets))) return root;
  const cache = path.join(root, "backend/.nova-v33");
  const target = path.join(cache, revision);
  if (existsSync(target)) return target;
  const git = (...args: string[]) => execFileSync("/usr/bin/git", args, { cwd: root, maxBuffer: 128 * 1024 * 1024 });
  if (process.env.GITHUB_ACTIONS === "true" && git("rev-parse", "--is-shallow-repository").toString().trim() === "true") {
    git("fetch", "--no-tags", "--depth=1", "origin", revision);
  }
  const bytes = git("archive", "--format=tar", revision, "index.html", "404.html", "nova", "_config.yml", "scripts/render-static-build.mjs");
  mkdirSync(cache, { recursive: true });
  const dir = mkdtempSync(path.join(cache, "extract-"));
  execFileSync("/usr/bin/tar", ["-xf", "-", "-C", dir], { input: bytes });
  renameSync(dir, target);
  return target;
}
