// Synthetic Nova catalog for backend tests (no real questions or keys).
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { NOVA_CHALLENGES, NOVA_SKILLS } from "../validators/nova.validators.js";
import {
  type CatalogExport,
  type Expectation,
  type SourceRelease,
  canonicalJson,
  exportRelease,
  partitionMapDigest,
  sha256,
} from "../services/nova/catalog-release.js";

export const SYNTHETIC_EXPECTATION: Expectation = { grades: [1, 3], perCell: 9, locales: ["en", "fr"] };

export type SyntheticQuestion = Record<string, unknown> & { itemId: string; choices: { id: string; text: string }[] };

function syntheticChoices(n: number) {
  return ["one", "two", "three", "four"].map((text, i) => ({ id: "c0" + (i + 1), text: `${text} ${n}` }));
}

/** `perCell` items for every grade x challenge x skill; the key rotates by item. */
export function syntheticQuestions(expect: Expectation = SYNTHETIC_EXPECTATION, tag = "syn"): SyntheticQuestion[] {
  return expect.grades.flatMap(grade => NOVA_CHALLENGES.flatMap(challenge => NOVA_SKILLS.flatMap(skill =>
    Array.from({ length: expect.perCell }, (_, n) => {
      const id = `nq-${tag}-${grade}-${challenge}-${skill.toLowerCase()}-${n}`;
      return {
        itemId: id, revision: 1, familyId: `${tag}-${grade}-${challenge}-${skill.toLowerCase()}-${n}`, grade, challenge, skill,
        prompt: `Prompt ${n}?`, stimulus: null, explanation: `Explanation ${n}.`, answerId: "c0" + ((n % 4) + 1),
        choices: syntheticChoices(n),
        fr: { prompt: `Question ${n} ?`, stimulus: null, explanation: `Explication ${n}.`,
          choices: { c01: `un ${n}`, c02: `deux ${n}`, c03: `trois ${n}`, c04: `quatre ${n}` } },
      };
    }))));
}

export function syntheticSource(expect: Expectation = SYNTHETIC_EXPECTATION, releaseId = "synthetic-2026-12", tag = "syn"): SourceRelease {
  const questions = syntheticQuestions(expect, tag);
  const parts: Record<string, string> = {};
  const bodies = new Map<string, Buffer>();
  for (const grade of expect.grades) for (const challenge of NOVA_CHALLENGES) {
    const body = Buffer.from(JSON.stringify({ releaseId, questions: questions.filter(q => q.grade === grade && q.challenge === challenge) }));
    parts[`${grade}/${challenge}`] = sha256(body);
    bodies.set(sha256(body), body);
  }
  return { manifest: { releaseId, digest: partitionMapDigest(parts), grades: expect.grades, parts }, bodies };
}

export function syntheticExport(expect: Expectation = SYNTHETIC_EXPECTATION, releaseId = "synthetic-2026-12", tag = "syn"): CatalogExport {
  return exportRelease(syntheticSource(expect, releaseId, tag), expect);
}

/** Write an export using the immutable object layout. */
export function writeExport(root: string, exported: CatalogExport) {
  const dir = path.join(root, exported.manifest.releaseId, exported.manifestHash);
  mkdirSync(dir, { recursive: true });
  for (const [key, body] of exported.files) writeFileSync(path.join(dir, exported.manifest.partitions[key].sha256 + ".json"), body);
  writeFileSync(path.join(dir, "manifest.json"), canonicalJson(exported.manifest));
}
