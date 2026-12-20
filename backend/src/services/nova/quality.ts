import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import postgres from "postgres";
import type { RunState } from "./selection.js";

export type Outcome = "correct" | "incorrect" | "timeout";
export type Observation = {
  token: string; catalog: string; itemId: string; revision: number; lang: string;
  grade: number; challenge: string; skill: string; result: Outcome;
};
export type QualityWriter = (observation: Observation) => Promise<void>;

// One key per run and item, even if a retry changes the request ID, language or choice.
// Do not pass the receipt, run ID, picks or player details to the storage layer.
export function observe(writer: QualityWriter | undefined, state: RunState, result: Outcome,
  locales: readonly string[], language?: string) {
  if (!writer || state.status !== "active") return;
  const { itemId, revision, skill } = state.slots[state.picks.length];
  const token = createHash("sha256").update(JSON.stringify(["quality-v1", state.runId.toLowerCase(), itemId])).digest("hex");
  const lang = language && locales.includes(language) ? language : "unknown";
  const { grade, challenge } = state.setup;
  const event = { token, catalog: state.release.manifestHash, itemId, revision, lang, grade, challenge, skill, result };
  // Neither a synchronous exception nor a rejected write should affect an accepted grade.
  void Promise.resolve().then(() => writer(event)).catch(warn);
}

let nextWarning = 0;
function warn() {
  if (Date.now() < nextWarning) return;
  nextWarning = Date.now() + 60_000;
  console.warn("nova_quality_unavailable: question counts may be incomplete");
}

export function qualityDatabase(url: string, role: "writer" | "reader") {
  const target = new URL(url);
  if (!["postgres:", "postgresql:"].includes(target.protocol) || target.search || target.hash ||
      !target.password || target.username.split(".")[0] !== "nova_quality_" + role) {
    throw new Error("Expected a dedicated quality login");
  }
  const ssl = target.hostname.endsWith(".pooler.supabase.com")
    ? { ca: readFileSync(new URL("../../../scripts/quality/prod-ca-2021.crt", import.meta.url), "utf8"), rejectUnauthorized: true }
    : "verify-full";
  return postgres(url, {
    ssl, prepare: false, max: 2, connect_timeout: 3, idle_timeout: 15,
    onnotice: () => {},
  });
}

export function recordParams(o: Observation) {
  return [o.token, o.catalog, o.itemId, o.revision, o.lang, o.grade, o.challenge, o.skill, o.result];
}
export const RECORD = "select nova_quality.record_attempt($1,$2,$3,$4,$5,$6,$7,$8,$9)";

export function configuredWriter(env: Record<string, string | undefined>): QualityWriter | undefined {
  if (env.NOVA_QUALITY_ENABLED !== "true") return;
  try {
    const sql = qualityDatabase(env.NOVA_QUALITY_WRITER_URL ?? "", "writer");
    let pending = 0;
    return async event => {
      // Keep the queue bounded even if the database is unreachable.
      if (pending >= 32) return warn();
      pending++;
      try {
        await sql.unsafe(RECORD, recordParams(event));
      } finally {
        pending--;
      }
    };
  } catch {
    warn();
    return;
  }
}
