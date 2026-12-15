import { createHash } from "node:crypto";
import { cp, lstat, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = fileURLToPath(new URL("../", import.meta.url));
const outputDir = path.join(repoRoot, "render-static");
const roots = ["index.html", "404.html", "nova"];
const sha = data => createHash("sha256").update(data).digest("hex");

// Pin the complete game, not the private authoring inputs or the Classic client.
const expected = "d2efb8c2e88b0bad30d331ef77023c0181dcdf3aab2d67d4f94b22e0dd9546d8";
const inventory = {};
async function inspect(relative) {
  const absolute = path.join(repoRoot, relative);
  const info = await lstat(absolute);
  if (info.isDirectory()) {
    for (const name of await readdir(absolute)) await inspect(relative + "/" + name);
    return;
  }
  if (!info.isFile()) throw new Error("Unexpected static entry: " + relative);
  inventory[relative] = sha(await readFile(absolute));
}
for (const entry of roots) await inspect(entry);
if (sha(JSON.stringify(inventory, Object.keys(inventory).sort())) !== expected) {
  throw new Error("Nova Quest content changed. Verify the release before publishing.");
}

await rm(outputDir, { recursive: true, force: true });
await mkdir(outputDir, { recursive: true });
for (const entry of roots) {
  await cp(path.join(repoRoot, entry), path.join(outputDir, entry), { recursive: true });
}
// Render uses the origin root; GitHub Pages uses the repository prefix.
const missing = path.join(outputDir, "404.html");
const html = await readFile(missing, "utf8");
await writeFile(missing, html.replaceAll("/giftedntalented/", "/"));
console.log("Nova Quest:", Object.keys(inventory).length, "static files");
