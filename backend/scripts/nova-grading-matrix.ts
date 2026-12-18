// US21 (#186), local evidence: grade every published item under all 24
// choice orders x 4 selections through the real service, per locale, and
// compare with an independent read of the published keys. Counts only.
// Usage: npx --prefix backend tsx backend/scripts/nova-grading-matrix.ts
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { canonicalJson, exportRelease, V33_EXPECTATION } from "../src/services/nova/catalog-release.js";
import { DEFAULT_LOAD, loadRelease, type CatalogSource } from "../src/services/nova/catalog-provider.js";
import { gradeAnswer } from "../src/services/nova/grading.js";
import { publicQuestion, type ChoiceId, type RunState } from "../src/services/nova/selection.js";
import { NOVA_SKILLS } from "../src/validators/nova.validators.js";

// #204 supplies the historical fixture once the Pages build drops the v33 bank.
const fixture = path.resolve(import.meta.dirname, "nova-v33.ts");
const root = existsSync(fixture) ? (await import(fixture)).fixtureRoot() : path.resolve(import.meta.dirname, "../..");
const data = path.join(root, "nova/data");
const manifest = JSON.parse(readFileSync(path.join(data, "catalog.json"), "utf8"));
const bodies = new Map<string, Buffer>(Object.values<string>(manifest.parts).map(h => [h, readFileSync(path.join(data, h + ".json"))]));
const raw = [...bodies.values()].flatMap(b => JSON.parse(b.toString("utf8")).questions);
const oracle = new Map(raw.map((q: { itemId: string; answerId: string }) => [q.itemId, q.answerId]));
if (process.argv.includes("--negative-control")) oracle.set(raw[0].itemId, "wrong");
const exported = exportRelease({ manifest, bodies }, V33_EXPECTATION);
const objects = new Map<string, Buffer>([["manifest", Buffer.from(canonicalJson(exported.manifest))]]);
for (const [k, b] of exported.files) objects.set(exported.manifest.partitions[k].sha256, b);
const source: CatalogSource = { async read(p) { return objects.get(p.split("/").at(-1)!.slice(0, -5))!; } };
const release = await loadRelease(source, { releaseId: exported.manifest.releaseId, manifestHash: exported.manifestHash, state: "active" }, DEFAULT_LOAD);

const ids: ChoiceId[] = ["c01", "c02", "c03", "c04"];
const orders: ChoiceId[][] = [];
function perm(rest: ChoiceId[], acc: ChoiceId[]) {
  if (!rest.length) {
    orders.push(acc);
    return;
  }
  rest.forEach((x, i) => perm([...rest.slice(0, i), ...rest.slice(i + 1)], [...acc, x]));
}
perm(ids, []);
let cases = 0, mismatches = 0, labelChecks = 0;
for (const item of release.items.values()) {
  const slot = NOVA_SKILLS.indexOf(item.skill as never);
  // A valid Quick plan: this item in its skill slot, real neighbours elsewhere.
  const neighbours = NOVA_SKILLS.map(skill => skill === item.skill ? item : release.cells.get(`${item.grade}/${item.challenge}/${skill}`)![0]);
  for (const order of orders) {
    const slots = neighbours.map((n, i) => ({ itemId: n.itemId, revision: n.revision, familyId: n.familyId, skill: NOVA_SKILLS[i], choiceIds: i === slot ? order : ids }));
    const state = { v: 1, runId: "00000000-0000-4000-8000-000000000000",
      release: { releaseId: release.ref.releaseId, manifestHash: release.ref.manifestHash },
      setup: { grade: item.grade, mode: "quick", challenge: item.challenge, worldId: null, timed: false },
      slots, picks: slots.slice(0, slot).map(() => "c01" as ChoiceId), status: "active" } as unknown as RunState;
    const question = publicQuestion(release, slot, slots[slot]);
    for (const lang of ["en", "fr"] as const) {
      labelChecks += 4;
      if (order.some(id => question.locales[lang]!.choices[id] !== item.locales[lang]!.choices[id]) ||
          JSON.stringify(question.choiceIds) !== JSON.stringify(order)) mismatches++;
    }
    for (const choiceId of ids) {
      cases++;
      const graded = gradeAnswer(release, state, { slot, itemId: item.itemId, revision: item.revision, choiceId });
      const key = oracle.get(item.itemId);
      if (graded.accepted.correct !== (key === choiceId) || graded.accepted.solutionId !== key ||
          !graded.accepted.explanations.en || !graded.accepted.explanations.fr) mismatches++;
    }
  }
}
console.log(JSON.stringify({ items: release.items.size, orders: orders.length, gradingCases: cases, labelChecks, mismatches }));
if (release.items.size !== 5040 || orders.length !== 24 || cases !== 483840 || labelChecks !== 967680 || mismatches !== 0) {
  process.exitCode = 1;
}
