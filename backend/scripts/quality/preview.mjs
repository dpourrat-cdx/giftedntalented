// In-memory rehearsal only: never initialize a hosted connection.
import { readFileSync, writeFileSync, renameSync, lstatSync } from "node:fs";
import { resolve, join, dirname } from "node:path";
import { randomBytes } from "node:crypto";
import { hash } from "bcryptjs";
import { pathToFileURL } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { recordParams, RECORD } from "../../dist/services/nova/quality.js";
import { REPORT, serveReport } from "./serve.mjs";

const publicRoot = resolve(import.meta.dirname, "../../..");
const privateRoot = resolve(process.argv[2]);
const { backend, serveApi } = await import(pathToFileURL(join(privateRoot, "scripts/nova/v2/api-preview.mjs")));
const service = await backend(publicRoot, true);
const { release } = service;
const db = new PGlite();
await db.exec(readFileSync(join(publicRoot, "backend/supabase/migrations/20261219235255_nova_question_quality.sql"), "utf8"));
service.deps.quality = event => db.transaction(async tx => {
  await tx.exec("set local role nova_quality_writer");
  await tx.query(RECORD, recordParams(event));
});
const launcher = process.argv[3];
let digest;
if (launcher) {
  const file = resolve(dirname(launcher), "Nova-local-admin.txt");
  if ([publicRoot, privateRoot].some(root => file.startsWith(root + "/"))) throw Error("Use a private folder");
  if (!lstatSync(file, {throwIfNoEntry:false})) {
    writeFileSync(file, randomBytes(24).toString("base64url") + "\n", {flag:"wx",mode:0o600});
  }
  const info = lstatSync(file);
  if (!info.isFile() || (info.mode & 0o077)) throw Error("Expected a private password file");
  const password = readFileSync(file,"utf8").trim();
  if (!/^[\w-]{32}$/.test(password)) throw Error("Invalid preview credential");
  digest = await hash(password, 12);
}
service.ownerPreview = Boolean(digest);
const { url: game } = await serveApi(publicRoot, 4210, true, service);

// Deterministic examples use real question text, never real results. Separate from the SQL store.
function examples(days) {
  const out = [];
  let n = 0;
  for (const cell of release.cells.values()) {
    const { itemId: item_id, grade, challenge, skill, revision } = cell[n % cell.length];
    for (const lang of release.manifest.locales) {
      const total = Math.max(1, Math.floor((8 + (n * 31 % 110)) * days / 30));
      const percent = n % 13 === 0 ? 17 + n % 21 : 47 + n * 7 % 52;
      const correct = Math.round(total * percent / 100);
      out.push({ item_id, catalog: release.ref.manifestHash, revision, lang, grade, challenge, skill,
        correct, incorrect: total - correct, timeouts: n % 5 });
      n++;
    }
  }
  // Include multiple like-for-like questions per cell for the comparison view.
  const others = out.map((row,i) => {
    const pool = release.cells.get([row.grade,row.challenge,row.skill].join("/"));
    const another = pool.find(item=>item.itemId!==row.item_id);
    const total = Math.floor((30 + i % 70) * days / 30);
    const correct = Math.round(total * (0.52 + i % 41 / 100));
    return { ...row, item_id:another.itemId, revision:another.revision, correct, incorrect:total-correct, timeouts:0 };
  });
  return [...out,...others];
}

const { url } = await serveReport({ release, game, digest, sources: {
  "Sample data": examples,
  "Local play": days => db.transaction(async tx => {
    await tx.exec("set local role nova_quality_reader");
    return (await tx.query(REPORT, [days])).rows;
  }),
} });
if (launcher) {
  const temp = launcher + "." + process.pid;
  writeFileSync(temp, `<!doctype html><html lang="en"><meta charset="utf-8"><title>Question report</title>
    <meta name="referrer" content="no-referrer"><meta http-equiv="refresh" content="0;url=${url}">
    <a href="${url}">Open the local question report</a></html>`, { flag: "wx", mode: 0o600 });
  renameSync(temp, launcher);
}
console.log("Local preview only. No live data.\nGame:", game, "\nQuestion report:", launcher || url);
