// Private Nova catalog release: export, validation and parity checks (US03, epic #165).
//
// Converts the verified v33 practice partitions into an immutable private
// release keyed by stable choice IDs, binds it with a manifest hash, and
// compares it field by field with an independent read of the source. The
// diagnostics name item IDs and fields; they belong in private evidence only.
// Public output is limited to `publicSummary()` (counts and fingerprints).
import { createHash } from "node:crypto";
import { z } from "zod";
import {
  NOVA_CHALLENGES,
  NOVA_LEGACY_EDITIONS,
  NOVA_SKILLS,
  NOVA_WORLD_MAP_VERSION,
  NOVA_WORLDS_BY_GRADE,
  novaExplanation,
  novaFamilyId,
  novaGrade,
  novaItemId,
  novaLocalizedQuestion,
  novaRelease,
  novaRevision,
} from "../../validators/nova.validators.js";

export const CATALOG_SCHEMA = "nova-catalog-1" as const;
export const CHOICE_IDS = ["c01", "c02", "c03", "c04"] as const;
type ChoiceId = (typeof CHOICE_IDS)[number];
export type Locale = "en" | "fr" | "es";

export type LocalizedItem = {
  prompt: string;
  stimulus: string | null;
  choices: Record<ChoiceId, string>;
  explanation: string;
};
export type CatalogItem = {
  itemId: string;
  revision: number;
  familyId: string;
  grade: number;
  challenge: string;
  skill: string;
  answerId: ChoiceId;
  locales: Partial<Record<Locale, LocalizedItem>>;
};
export type PartitionEntry = { sha256: string; bytes: number; items: number };
export type CatalogManifest = {
  schema: typeof CATALOG_SCHEMA;
  releaseId: string;
  /** Digest of the original public partition map, kept separately for compatibility. */
  sourceDigest: string;
  locales: Locale[];
  skills: string[];
  grades: number[];
  challenges: string[];
  worldMap: { version: string; worlds: Record<string, readonly string[]> };
  perCell: number;
  partitions: Record<string, PartitionEntry>;
  /**
   * Historical editions whose listed items were verified unchanged in this
   * release (compareHistorical). Used only by /resume-legacy.
   */
  legacy?: LegacyEdition[];
};
export type LegacyEdition = { releaseId: string; digest: string; items: string[] };
export type CatalogExport = {
  manifest: CatalogManifest;
  manifestHash: string;
  /** Canonical partition bytes, keyed `<grade>/<challenge>`. */
  files: Map<string, Buffer>;
};
export type Expectation = {
  grades: number[]; perCell: number; locales: Locale[]; maxBytes?: number;
  source?: { releaseId: string; digest: string };
  historicalManifests?: readonly string[];
};

// Already disclosed v33 answers only. Adding a deployable catalog must never
// expand the legacy-import or early-timeout exception.
export const PUBLIC_V33 = Object.freeze([
  "cddebc558b52a63affd25ed72cbc993660e7c88999df8f176a7ea4934b9ee01c",
  "1b23373f8be2b072b28ada68c07099c0e7fe9b37378c98aad74abf3b1d530a40",
]);

export const V33_EXPECTATION: Expectation = {
  grades: [1, 2, 3, 4, 5], perCell: 42, locales: ["en", "fr"], maxBytes: 1_000_000,
  source: NOVA_LEGACY_EDITIONS[0],
  // Frozen v33 with and without the exact v32 subset. A new configuration
  // pin alone must never allow regrading an old save against changed content.
  historicalManifests: PUBLIC_V33,
};

export const sha256 = (data: string | Buffer) => createHash("sha256").update(data).digest("hex");

// Wire hashes use UTF-16 code unit order, independent of the host's locale.
function compareKeys(a: string, b: string) {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

/** Deterministic JSON with sorted object keys, so equal content gives equal bytes. */
export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return "[" + value.map(canonicalJson).join(",") + "]";
  if (value && typeof value === "object") {
    const entries = Object.entries(value).filter(([, v]) => v !== undefined).sort(([a], [b]) => compareKeys(a, b));
    return "{" + entries.map(([k, v]) => JSON.stringify(k) + ":" + canonicalJson(v)).join(",") + "}";
  }
  return JSON.stringify(value);
}

export class CatalogError extends Error {
  constructor(readonly diagnostics: string[]) {
    super("Catalog validation failed: " + diagnostics.length + " finding(s)");
    this.name = "CatalogError";
  }
}

/** Same algorithm as the public bank loader (nova/v/*\/js/core/bank.js). */
export function partitionMapDigest(parts: Record<string, string>): string {
  const sorted = Object.keys(parts).sort((a, b) => a.localeCompare(b, "en"));
  return sha256(JSON.stringify(parts, sorted));
}

type SourceQuestion = Record<string, unknown> & {
  itemId: string; choices: { id: string; text: string }[]; fr?: { choices?: Record<string, string> } & Record<string, unknown>;
};
export type SourceRelease = {
  manifest: { releaseId: string; digest: string; grades: number[]; parts: Record<string, string> };
  /** Raw partition bytes keyed by their file hash. */
  bodies: Map<string, Buffer>;
};

function byId(choices: { id: string; text: string }[]): Record<ChoiceId, string> {
  return Object.fromEntries(choices.map(c => [c.id, c.text])) as Record<ChoiceId, string>;
}

/** Adapt one v33 question to the internal shape. No wording is changed. */
export function adaptV33Question(q: SourceQuestion): CatalogItem {
  const locales: CatalogItem["locales"] = {
    en: { prompt: q.prompt as string, stimulus: (q.stimulus ?? null) as string | null, choices: byId(q.choices), explanation: q.explanation as string },
  };
  if (q.fr) {
    locales.fr = {
      prompt: q.fr.prompt as string,
      stimulus: (q.fr.stimulus ?? null) as string | null,
      choices: { ...q.fr.choices } as Record<ChoiceId, string>,
      explanation: q.fr.explanation as string,
    };
  }
  return {
    itemId: q.itemId, revision: q.revision as number, familyId: q.familyId as string, grade: q.grade as number,
    challenge: q.challenge as string, skill: q.skill as string, answerId: q.answerId as ChoiceId, locales,
  };
}

const norm = (text: string) => text.normalize("NFC").trim().replace(/\s+/g, " ").toLocaleLowerCase();
const leaksSolution = (text: string | null, item: CatalogItem, locale: LocalizedItem) =>
  text !== null && /(answer|solution|réponse|correct)\s*[:=]/i.test(text) && text.includes(locale.choices[item.answerId]);

const localizedItem = novaLocalizedQuestion.extend({ explanation: novaExplanation });

function validateLocale(item: CatalogItem, locale: Locale, at: string, out: string[]) {
  const text = item.locales?.[locale];
  if (!text) { out.push(at + ": missing locale " + locale); return; }
  const ids = Object.keys(text.choices ?? {}).sort(compareKeys);
  if (canonicalJson(ids) !== canonicalJson(CHOICE_IDS)) {
    out.push(at + ": " + locale + " choices not keyed c01-c04");
    return;
  }
  if (!localizedItem.safeParse(text).success) {
    out.push(at + ": invalid " + locale + " text or length");
    return;
  }
  const labels = CHOICE_IDS.map(id => norm(text.choices[id]));
  if (labels.some(label => !label)) out.push(at + ": " + locale + " empty choice");
  if (new Set(labels).size !== 4) out.push(at + ": " + locale + " ambiguous choices after normalization");
  if (!norm(text.prompt)) out.push(at + ": " + locale + " empty prompt");
  if (!norm(text.explanation)) out.push(at + ": " + locale + " empty explanation");
  if (leaksSolution(text.stimulus, item, text)) out.push(at + ": " + locale + " stimulus discloses the solution");
}

function validateIdentity(item: CatalogItem, at: string, held: ReadonlySet<string>, out: string[]) {
  if (!novaItemId.safeParse(item.itemId).success) out.push(at + ": invalid item id");
  if (!novaFamilyId.safeParse(item.familyId).success) out.push(at + ": invalid family id");
  if (!novaRevision.safeParse(item.revision).success) out.push(at + ": invalid revision");
  if (held.has(item.itemId + "@" + item.revision) || held.has(item.itemId)) out.push(at + ": held or revoked revision");
}

function validateTranslations(item: CatalogItem, at: string, locales: Locale[], out: string[]) {
  if (!CHOICE_IDS.includes(item.answerId)) out.push(at + ": key is not a stable choice id");
  for (const locale of locales) validateLocale(item, locale, at, out);
  const extra = Object.keys(item.locales ?? {}).filter(l => !locales.includes(l as Locale));
  if (extra.length) out.push(at + ": unexpected locale " + extra.join(","));
}

function partitionKeys(expect: Expectation) {
  return expect.grades.flatMap(g => NOVA_CHALLENGES.map(c => g + "/" + c)).sort(compareKeys);
}

/** Validate items and cells; returns private diagnostics (empty when valid). */
export function validateItems(items: CatalogItem[], expect: Expectation, held: ReadonlySet<string> = new Set()): string[] {
  const out: string[] = [];
  const seenItems = new Set<string>();
  const seenFamilies = new Set<string>();
  const cells = new Map<string, number>();
  for (const key of partitionKeys(expect)) for (const skill of NOVA_SKILLS) cells.set(key + "/" + skill, 0);
  for (const item of items) {
    const at = item.itemId + " r" + item.revision;
    validateIdentity(item, at, held, out);
    if (seenItems.has(item.itemId)) out.push(at + ": duplicate item");
    if (seenFamilies.has(item.familyId)) out.push(at + ": duplicate family " + item.familyId);
    seenItems.add(item.itemId);
    seenFamilies.add(item.familyId);
    const cell = `${item.grade}/${item.challenge}/${item.skill}`;
    if (!novaGrade.safeParse(item.grade).success || !cells.has(cell)) out.push(at + ": unexpected cell " + cell);
    else cells.set(cell, cells.get(cell)! + 1);
    validateTranslations(item, at, expect.locales, out);
  }
  for (const [cell, n] of cells) if (n !== expect.perCell) out.push(`cell ${cell}: ${n} items, expected ${expect.perCell}`);
  return out;
}

function readQuestion(q: SourceQuestion, key: string, out: string[], items: CatalogItem[]) {
  if (!q || (q.status !== undefined && q.status !== "approved") || q.hold) {
    out.push(key + ": held or revoked source item " + q?.itemId);
    return;
  }
  if (`${q.grade}/${q.challenge}` !== key) out.push(key + " " + q.itemId + ": item in the wrong partition");
  const ids = Array.isArray(q.choices) ? q.choices.map(c => c?.id) : [];
  ids.sort(compareKeys);
  if (canonicalJson(ids) !== canonicalJson(CHOICE_IDS)) {
    out.push(key + " " + q.itemId + ": source choices not c01-c04");
    return;
  }
  if (!ids.includes(q.answerId as string)) out.push(key + " " + q.itemId + ": source key is not a choice");
  items.push(adaptV33Question(q));
}

/** Verify the original public release (map digest and every file hash) before adapting it. */
export function readSource(source: SourceRelease, expect: Expectation): { items: CatalogItem[]; diagnostics: string[] } {
  const out: string[] = [];
  const { manifest } = source;
  if (!matchesSource(manifest.releaseId, manifest.digest, expect)) out.push("source: not the pinned release");
  if (canonicalJson(manifest.grades) !== canonicalJson(expect.grades)) out.push("source: unexpected grades");
  if (partitionMapDigest(manifest.parts) !== manifest.digest) out.push("source: partition map digest mismatch");
  const keys = Object.keys(manifest.parts).sort(compareKeys);
  if (JSON.stringify(keys) !== JSON.stringify(partitionKeys(expect))) out.push("source: unexpected partition keys");
  const items: CatalogItem[] = [];
  for (const key of keys) {
    const hash = manifest.parts[key];
    const raw = source.bodies.get(hash);
    if (!raw) { out.push(key + ": missing partition"); continue; }
    if (sha256(raw) !== hash) { out.push(key + ": partition hash mismatch"); continue; }
    let bank: { releaseId?: string; questions?: SourceQuestion[] };
    try { bank = JSON.parse(raw.toString("utf8")); } catch { out.push(key + ": corrupt partition"); continue; }
    if (bank.releaseId !== manifest.releaseId || !Array.isArray(bank.questions)) { out.push(key + ": wrong release"); continue; }
    for (const q of bank.questions) readQuestion(q, key, out, items);
  }
  return { items, diagnostics: out };
}

/** Build the private release. Throws CatalogError with private diagnostics. */
export function exportRelease(source: SourceRelease, expect: Expectation = V33_EXPECTATION, held?: ReadonlySet<string>, legacy?: LegacyEdition[]): CatalogExport {
  const { items, diagnostics } = readSource(source, expect);
  diagnostics.push(...validateItems(items, expect, held));
  if (diagnostics.length) throw new CatalogError(diagnostics);
  const files = new Map<string, Buffer>();
  const partitions: Record<string, PartitionEntry> = {};
  for (const key of Object.keys(source.manifest.parts).sort(compareKeys)) {
    const rows = items.filter(item => `${item.grade}/${item.challenge}` === key)
      .sort((a, b) => (a.itemId < b.itemId ? -1 : 1));
    const body = Buffer.from(canonicalJson({ schema: CATALOG_SCHEMA, releaseId: source.manifest.releaseId, partition: key, items: rows }));
    if (expect.maxBytes && body.length > expect.maxBytes) throw new CatalogError([key + ": partition exceeds byte limit"]);
    files.set(key, body);
    partitions[key] = { sha256: sha256(body), bytes: body.length, items: rows.length };
  }
  const manifest: CatalogManifest = {
    schema: CATALOG_SCHEMA,
    releaseId: source.manifest.releaseId,
    sourceDigest: source.manifest.digest,
    locales: [...expect.locales],
    skills: [...NOVA_SKILLS],
    grades: [...expect.grades],
    challenges: [...NOVA_CHALLENGES],
    worldMap: { version: NOVA_WORLD_MAP_VERSION, worlds: Object.fromEntries(Object.entries(NOVA_WORLDS_BY_GRADE)) },
    perCell: expect.perCell,
    partitions,
    ...(legacy?.length ? { legacy: legacy.map(e => ({ ...e, items: [...e.items].sort(compareKeys) })) } : {}),
  };
  return { manifest, manifestHash: sha256(canonicalJson(manifest)), files };
}

function matchesSource(releaseId: string, digest: string, expect: Expectation) {
  return novaRelease.safeParse({ releaseId, digest }).success &&
    (!expect.source || (expect.source.releaseId === releaseId && expect.source.digest === digest));
}

const partitionEntry = z.strictObject({
  sha256: novaRelease.shape.digest,
  bytes: z.number().int().positive(),
  items: z.number().int().positive(),
});
const legacyEntry = novaRelease.extend({ items: z.array(novaItemId).min(1) });

/** A matching fingerprint proves identity, not compatibility with this server. */
export function verifyManifest(manifest: CatalogManifest, pinnedHash: string, expect: Expectation) {
  if (sha256(canonicalJson(manifest)) !== pinnedHash) throw new CatalogError(["manifest hash does not match the pinned release"]);
  if (expect.historicalManifests && !expect.historicalManifests.includes(pinnedHash)) {
    throw new CatalogError(["manifest differs from the verified historical release"]);
  }
  const expected = {
    schema: CATALOG_SCHEMA, locales: expect.locales, skills: NOVA_SKILLS, challenges: NOVA_CHALLENGES,
    worldMap: { version: NOVA_WORLD_MAP_VERSION, worlds: NOVA_WORLDS_BY_GRADE },
    grades: expect.grades, perCell: expect.perCell,
  };
  const { releaseId, sourceDigest, partitions, legacy = [], ...layout } = manifest;
  if (!matchesSource(releaseId, sourceDigest, expect) || canonicalJson(layout) !== canonicalJson(expected)) {
    throw new CatalogError(["incompatible catalog release or layout"]);
  }
  const keys = partitionKeys(expect);
  if (canonicalJson(Object.keys(partitions ?? {}).sort(compareKeys)) !== canonicalJson(keys)) {
    throw new CatalogError(["unexpected partition keys"]);
  }
  for (const key of keys) {
    const parsed = partitionEntry.safeParse(partitions[key]);
    if (!parsed.success || parsed.data.items !== expect.perCell * NOVA_SKILLS.length ||
        (expect.maxBytes && parsed.data.bytes > expect.maxBytes)) {
      throw new CatalogError([key + ": invalid partition metadata"]);
    }
  }
  const editions = z.array(legacyEntry).safeParse(legacy);
  if (!editions.success) throw new CatalogError(["invalid legacy metadata"]);
  const seen = new Set<string>();
  for (const edition of editions.data) {
    const known = NOVA_LEGACY_EDITIONS.some(e => e.digest === edition.digest && e.releaseId === edition.releaseId);
    if (!known || seen.has(edition.digest) || new Set(edition.items).size !== edition.items.length) {
      throw new CatalogError(["unknown or duplicate legacy edition or item"]);
    }
    seen.add(edition.digest);
  }
}

function validateLegacyItems(manifest: CatalogManifest, items: CatalogItem[], out: string[]) {
  const ids = new Set(items.map(item => item.itemId));
  for (const edition of manifest.legacy ?? []) {
    if (!/^[a-f0-9]{64}$/.test(edition.digest) || edition.items.some(id => !ids.has(id))) out.push("legacy edition lists unknown items");
  }
}

function parsePartition(body: Buffer, key: string, out: string[]) {
  let parsed: { schema: string; partition: string; releaseId: string; items: CatalogItem[] };
  try {
    parsed = JSON.parse(body.toString("utf8"));
  } catch {
    out.push(key + ": corrupt partition");
    return null;
  }
  if (parsed?.schema !== CATALOG_SCHEMA || !Array.isArray(parsed.items) || parsed.items.some(item => !item)) {
    out.push(key + ": invalid partition schema");
    return null;
  }
  return parsed;
}

/** Re-verify an export (as read back from storage) against a pinned manifest hash. */
export function verifyExport(exported: CatalogExport, pinnedManifestHash: string, expect: Expectation = V33_EXPECTATION): CatalogItem[] {
  const out: string[] = [];
  const { manifest } = exported;
  verifyManifest(manifest, pinnedManifestHash, expect);
  const items: CatalogItem[] = [];
  for (const [key, entry] of Object.entries(manifest.partitions)) {
    const body = exported.files.get(key);
    if (!body) { out.push(key + ": missing partition"); continue; }
    if (body.length !== entry.bytes || sha256(body) !== entry.sha256) { out.push(key + ": partition hash or length mismatch"); continue; }
    const parsed = parsePartition(body, key, out);
    if (!parsed) continue;
    if (parsed.partition !== key || parsed.releaseId !== manifest.releaseId) out.push(key + ": partition swapped or relabelled");
    if (parsed.items.length !== entry.items) out.push(key + ": item count mismatch");
    if (parsed.items.some(item => `${item.grade}/${item.challenge}` !== key)) out.push(key + ": item outside its partition");
    items.push(...parsed.items);
  }
  out.push(...validateItems(items, expect));
  validateLegacyItems(manifest, items, out);
  if (out.length) throw new CatalogError(out);
  return items;
}

/**
 * Compare exported items with the raw source questions using a separate code
 * path (no adapter): every id, revision, key, prompt, stimulus, label and
 * explanation in every locale. Returns private field-level differences.
 */
export function compareWithSource(items: CatalogItem[], sourceQuestions: SourceQuestion[]): string[] {
  const out: string[] = [];
  const exported = new Map(items.map(item => [item.itemId, item]));
  if (exported.size !== sourceQuestions.length) out.push(`count: ${exported.size} exported vs ${sourceQuestions.length} source`);
  for (const q of sourceQuestions) {
    const item = exported.get(q.itemId);
    if (!item) { out.push(q.itemId + ": missing from export"); continue; }
    const check = (field: string, a: unknown, b: unknown) => { if (a !== b) out.push(q.itemId + ": " + field + " differs"); };
    for (const f of ["revision", "familyId", "grade", "challenge", "skill", "answerId"] as const) check(f, item[f], q[f]);
    check("en.prompt", item.locales.en?.prompt, q.prompt);
    check("en.stimulus", item.locales.en?.stimulus, q.stimulus ?? null);
    check("en.explanation", item.locales.en?.explanation, q.explanation);
    for (const c of q.choices) check("en.choice " + c.id, item.locales.en?.choices[c.id as ChoiceId], c.text);
    if (q.fr) {
      check("fr.prompt", item.locales.fr?.prompt, q.fr.prompt);
      check("fr.stimulus", item.locales.fr?.stimulus, q.fr.stimulus ?? null);
      check("fr.explanation", item.locales.fr?.explanation, q.fr.explanation);
      for (const [id, text] of Object.entries(q.fr.choices ?? {})) check("fr.choice " + id, item.locales.fr?.choices[id as ChoiceId], text);
    }
  }
  return out;
}

/** Item-level comparison of two exports (e.g. two clean builds). */
export function compareExports(a: CatalogExport, b: CatalogExport): string[] {
  const out: string[] = [];
  if (a.manifestHash !== b.manifestHash) out.push("manifest hash differs");
  for (const key of new Set([...a.files.keys(), ...b.files.keys()])) {
    const left = a.files.get(key);
    const right = b.files.get(key);
    if (!left || !right) { out.push(key + ": present in one export only"); continue; }
    if (left.equals(right)) continue;
    const index = (buf: Buffer) => new Map((JSON.parse(buf.toString("utf8")).items as CatalogItem[]).map(i => [i.itemId, canonicalJson(i)]));
    const l = index(left);
    const r = index(right);
    for (const id of new Set([...l.keys(), ...r.keys()])) if (l.get(id) !== r.get(id)) out.push(key + " " + id + ": item differs");
  }
  return out;
}

export type HistoricalReport = { total: number; unchanged: number; changed: number; missing: number; diagnostics: string[] };

/**
 * Check which items of a historical English-only edition (v32) are unchanged
 * in the current release, for /resume-legacy. Changed or missing items are
 * not remapped automatically; they need a retained compatible version.
 */
export function compareHistorical(historical: SourceQuestion[], items: CatalogItem[]): HistoricalReport {
  const current = new Map(items.map(item => [item.itemId, item]));
  const report: HistoricalReport = { total: historical.length, unchanged: 0, changed: 0, missing: 0, diagnostics: [] };
  for (const q of historical) {
    const item = current.get(q.itemId);
    if (!item) { report.missing++; report.diagnostics.push(q.itemId + ": not in current release"); continue; }
    const en = item.locales.en;
    const same = item.revision === q.revision && item.familyId === q.familyId && item.answerId === q.answerId && item.skill === q.skill &&
      item.grade === q.grade && item.challenge === q.challenge && en?.prompt === q.prompt &&
      (en?.stimulus ?? null) === (q.stimulus ?? null) && en?.explanation === q.explanation &&
      Array.isArray(q.choices) && canonicalJson(q.choices.map(c => c?.id).sort(compareKeys)) === canonicalJson(CHOICE_IDS) &&
      q.choices.every(c => en?.choices[c.id as ChoiceId] === c.text);
    if (same) report.unchanged++;
    else { report.changed++; report.diagnostics.push(q.itemId + ": changed since the historical edition"); }
  }
  return report;
}

/** Safe for public issues: counts and fingerprints only. */
export function publicSummary(exported: CatalogExport) {
  const { manifest } = exported;
  const parts = Object.values(manifest.partitions);
  return {
    schema: manifest.schema,
    releaseId: manifest.releaseId,
    sourceDigest: manifest.sourceDigest,
    manifestHash: exported.manifestHash,
    locales: manifest.locales,
    partitions: parts.length,
    items: parts.reduce((n, p) => n + p.items, 0),
    bytes: parts.reduce((n, p) => n + p.bytes, 0),
    cells: manifest.grades.length * manifest.challenges.length * manifest.skills.length,
    perCell: manifest.perCell,
  };
}
