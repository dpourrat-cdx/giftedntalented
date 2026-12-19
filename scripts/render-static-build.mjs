import { createHash } from "node:crypto";
import { cp, lstat, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = fileURLToPath(new URL("../", import.meta.url));
const outputDir = path.join(repoRoot, "render-static");
const roots = ["index.html", "404.html", "nova"];
const sha = data => createHash("sha256").update(data).digest("hex");

// Pin the complete game, not the private authoring inputs or the Classic client.
const expected = new Set([
  "f5f6efeb13583699696a91b99bf2778c144a1ed78c42cafda2b94e785dea75f2", // v33 rollback
  "bdeeb38a2ac6a17d795835597d806fad0dabcb641d253e1755e746c3bafb0bc3", // Previous bilingual API
  "2798b67ad8cc15ddc55f93b95bac6767455e8b3f21b2834b7d03a4db70cca46d", // Bilingual score guard
]);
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
const actual = sha(JSON.stringify(inventory, Object.keys(inventory).sort()));
if (!expected.has(actual)) {
  throw new Error("Nova Quest content changed. Inspect the inventory before updating pins: " + actual);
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
