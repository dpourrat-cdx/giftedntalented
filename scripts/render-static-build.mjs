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
  "ec47c801c7076e20055aac777375a4bbc8ad0d725389a46c46fabf0c5d0e3369", // Spanish beta
  "cf8b5de1f4d5a1a0d07cadaf98018ecfeb4bd54b509baf0173522bba3cacac36", // Plain language names
  "e814cde687085f0067312335407a671a5e7181ba1a6c3dee2418132340ad5a54", // Large-text shelf and pause controls
  "d431f3cfb6ffa230e2b5a5e6eea76f4ac689df6fa019cad84e2ca911da83983e", // Difficulty endings and reader choices
  "2bd84c623a42772e955a3085ed5de10a8d868d1cf2d8c762263cc0f0b0ac9ca3", // Correct-answer auto-advance
  "9f4fedc5a0c806db1105d9587e9911318a856bc4fc53caf92568df3d505d1e0f", // 700 ms correct feedback
  "e2be5b0e7aa5b2e54a8d9cac2065c29951c929a8a689061db1db950de1186de2", // Collection-first reader links
  "73c171f51d230feb2f7520ac2ebb9f27074335d79c09df0285b66ca63cc49e40", // First adventure, passport and wardrobe
  "add3e28abcc77c11b4997c27f187f01418fa90ec14bbc6181f39474cd4b60e62", // Winter welcome
  "fc0b81c46d00fbf7f21dd839d7f0877089e85d48e8c1ee16c772daa01dec2208", // Earned wardrobe
  "03e7a9fa364322790726dd17361f099f46140c0b6a8870db3491af1b214580f3", // Collection wardrobe
  "7e219db87a9d9b7a3b5444b2c42bc6e01e8fe84a3f9fd00cbb9135fdd9240f24", // Collection reward paths
  "6558c06adb34ded74be6b976bdb6809b93349fd38a5d070df8bb4734e339b07b", // Wardrobe scrolling
  "261fe72002ce5b69dce7b9e4aa916147a0ad8d80c01f0ae2f440804550f2aa33", // English story performances
  "82915231df2741fcecd9e3d0d835a8b46f0a61e5ab72746fad853fda7c2831bc", // English and French story performances
  "a50e73284b9c12f890490e651639a102046d6c38e30b2bb355caac6e1a3ac872", // Spanish story performances and restored chapter 8
  "b913390e2e6f6fa9fc2b1012680cf460953c536088f47ede6269d75c6faf2f36", // Bilingual with beta resume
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
