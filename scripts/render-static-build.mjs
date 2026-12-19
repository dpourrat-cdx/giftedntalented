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
  "223cccb06cfb1d3dc20369359df34f3f37942886b73a4c6cbbfaee0e202cf6ab", // Bilingual score guard
  "b65fdf09556b2a6b36ee027d5b09f513c5a363d5a560501a8799c3247ed32344", // Spanish beta
  "0f63f89bc6088fe9806379635fb10545ad4e096d08a72b403fcb0b1938ce6e34", // Bilingual with beta resume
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
