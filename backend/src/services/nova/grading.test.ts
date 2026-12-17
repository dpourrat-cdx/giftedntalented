import { readFileSync } from "node:fs";
import path from "node:path";
import express from "express";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { SYNTHETIC_EXPECTATION, syntheticExport } from "../../test/nova-synthetic.js";
import { loadExport, memorySource, publishedV33Export } from "../../test/nova-release.js";
import { memoryCodec } from "../../test/nova-codec.js";
import { createNovaRouter } from "../../routes/nova.routes.js";
import { DEFAULT_LOAD, NovaCatalogRegistry } from "./catalog-provider.js";
import { GradeError, feedbackFor, gradeAnswer, totalsFor } from "./grading.js";
import { type ChoiceId, type RunState, createRunState } from "./selection.js";
import { novaAcceptedFeedback, novaAnswerResponse, novaTotals, type NovaSetup } from "../../validators/nova.validators.js";

const KEY = Buffer.from("synthetic-seed");
const RUN = "22222222-2222-4222-8222-222222222222";
const quick: NovaSetup = { grade: 3, mode: "quick", challenge: "standard", worldId: null, timed: false };
const full: NovaSetup = { grade: 1, mode: "full", challenge: "gifted-challenge", worldId: "runaway-sock", timed: true };
const synthetic = syntheticExport();
const release = await loadExport(synthetic, SYNTHETIC_EXPECTATION);
// Hand-solved oracle for the synthetic bank: item n has key c0((n % 4) + 1).
const oracle = (itemId: string) => ("c0" + ((Number(itemId.split("-").pop()) % 4) + 1)) as ChoiceId;
const ALL: ChoiceId[] = ["c01", "c02", "c03", "c04"];

function permutations<T>(items: T[]): T[][] {
  if (items.length <= 1) return [items];
  return items.flatMap((x, i) => permutations([...items.slice(0, i), ...items.slice(i + 1)]).map(rest => [x, ...rest]));
}

function play(state: RunState, choose: (slot: number) => ChoiceId) {
  let current = state;
  let last;
  while (current.status === "active") {
    const slot = current.picks.length;
    const planned = current.slots[slot];
    last = gradeAnswer(release, current, { slot, itemId: planned.itemId, revision: planned.revision, choiceId: choose(slot) });
    current = last.state;
  }
  return { state: current, last: last! };
}

describe("grading a synthetic run", () => {
  it("grades every choice in all 24 option orders by stable ID against a hand-solved oracle", () => {
    const base = createRunState(release, RUN, quick, undefined, KEY);
    const orders = permutations(ALL);
    expect(orders).toHaveLength(24);
    let cases = 0;
    for (const order of orders) {
      const state: RunState = { ...base, slots: base.slots.map((s, i) => (i === 0 ? { ...s, choiceIds: order } : s)) };
      for (const choiceId of ALL) {
        const planned = state.slots[0];
        const graded = gradeAnswer(release, state, { slot: 0, itemId: planned.itemId, revision: planned.revision, choiceId });
        expect(graded.accepted.correct).toBe(choiceId === oracle(planned.itemId));
        expect(graded.accepted.solutionId).toBe(oracle(planned.itemId));
        expect(novaAcceptedFeedback.safeParse(graded.accepted).success).toBe(true);
        // The next prompt keeps its own presented order in every locale.
        expect(graded.next!.choiceIds).toEqual(state.slots[1].choiceIds);
        for (const locale of ["en", "fr"] as const) expect(Object.keys(graded.next!.locales[locale]!.choices).sort()).toEqual(ALL);
        cases++;
      }
    }
    expect(cases).toBe(96);
  });

  it("advances the cursor, returns one next question and terminal totals only at the end", () => {
    const state = createRunState(release, RUN, full, undefined, KEY);
    // Correct on even slots, wrong (the next ID) on odd slots.
    const choose = (slot: number) => {
      const key = oracle(state.slots[slot].itemId);
      return slot % 2 ? ALL[(ALL.indexOf(key) + 1) % 4] : key;
    };
    const first = gradeAnswer(release, state, { slot: 0, itemId: state.slots[0].itemId, revision: 1, choiceId: choose(0) });
    expect(first).toMatchObject({ cursor: 1, status: "active", totals: undefined, next: { slot: 1 } });
    const { state: done, last } = play(state, choose);
    expect(done.status).toBe("completed");
    expect(last).toMatchObject({ cursor: 64, status: "completed", next: null });
    expect(last.totals).toMatchObject({ total: 64, answered: 64, correct: 32, unanswered: 0 });
    expect(Object.values(last.totals!.bySkill).every(t => t.total === 8 && t.correct === 4)).toBe(true);
    expect(novaTotals.safeParse(last.totals).success).toBe(true);
  });

  it("counts unanswered slots in partial totals", () => {
    const state = createRunState(release, RUN, full, undefined, KEY);
    const partial = { ...state, picks: state.slots.slice(0, 10).map(s => oracle(s.itemId)) };
    expect(totalsFor(release, partial)).toMatchObject({ total: 64, answered: 10, correct: 10, unanswered: 54 });
    expect(totalsFor(release, partial).bySkill.Verbal).toEqual({ total: 8, answered: 8, correct: 8, unanswered: 0 });
    expect(totalsFor(release, partial).bySkill.Math).toEqual({ total: 8, answered: 2, correct: 2, unanswered: 6 });
  });

  it.each([
    ["a wrong slot", { slot: 1 }, "SLOT_MISMATCH"],
    ["a mismatched revision", { revision: 2 }, "SLOT_MISMATCH"],
    ["another item", { itemId: "nq-syn-3-standard-verbal-0-other" }, "SLOT_MISMATCH"],
  ])("rejects %s", (_, change, code) => {
    const state = createRunState(release, RUN, quick, undefined, KEY);
    const planned = state.slots[0];
    expect(() => gradeAnswer(release, state, { slot: 0, itemId: planned.itemId, revision: planned.revision, choiceId: "c01", ...change }))
      .toThrow(expect.objectContaining({ code }));
  });

  it("rejects a repeat on an advanced cursor, answers on a terminal run and inconsistent state", () => {
    const state = createRunState(release, RUN, quick, undefined, KEY);
    const p0 = state.slots[0];
    const advanced = gradeAnswer(release, state, { slot: 0, itemId: p0.itemId, revision: 1, choiceId: "c01" }).state;
    expect(() => gradeAnswer(release, advanced, { slot: 0, itemId: p0.itemId, revision: 1, choiceId: "c02" })).toThrow(/SLOT_MISMATCH/);
    const done = play(state, () => "c01").state;
    expect(() => gradeAnswer(release, done, { slot: 7, itemId: done.slots[7].itemId, revision: 1, choiceId: "c01" })).toThrow(/RUN_TERMINAL/);
    const restricted = { ...state, slots: state.slots.map((s, i) => (i === 0 ? { ...s, choiceIds: ["c01", "c02", "c03", "c03"] as ChoiceId[] } : s)) };
    expect(() => gradeAnswer(release, restricted, { slot: 0, itemId: p0.itemId, revision: 1, choiceId: "c04" })).toThrow(/INVALID_CHOICE/);
    for (const broken of [
      { ...state, release: { ...state.release, manifestHash: "f".repeat(64) } },
      { ...state, slots: state.slots.slice(1) },
      { ...state, slots: state.slots.map((s, i) => (i === 2 ? { ...s, revision: 5 } : s)) },
      { ...state, slots: state.slots.map((s, i) => (i === 2 ? { ...s, itemId: "nq-missing" } : s)) },
      { ...state, slots: [...state.slots].reverse() },
      { ...state, status: "completed" as const },
      { ...state, picks: Array(8).fill("c01") as ChoiceId[] },
    ]) {
      expect(() => gradeAnswer(release, broken, { slot: 0, itemId: p0.itemId, revision: 1, choiceId: "c01" })).toThrow(GradeError);
    }
  });
});

describe("grading against the published v33 keys (independent oracle)", () => {
  it("matches the raw published answer keys for every choice of sampled runs in each partition", async () => {
    const v33 = await loadExport(publishedV33Export(), { grades: [1, 2, 3, 4, 5], perCell: 42, locales: ["en", "fr"] });
    // Oracle read straight from the published JSON, not from the catalog index.
    const dataDir = path.resolve(import.meta.dirname, "../../../../nova/data");
    const manifest = JSON.parse(readFileSync(path.join(dataDir, "catalog.json"), "utf8"));
    const keys = new Map<string, string>();
    for (const hash of Object.values<string>(manifest.parts)) {
      for (const q of JSON.parse(readFileSync(path.join(dataDir, hash + ".json"), "utf8")).questions) keys.set(q.itemId, q.answerId);
    }
    let checked = 0;
    for (const grade of [1, 2, 3, 4, 5]) for (const challenge of ["standard", "advanced", "gifted-challenge"] as const) {
      const state = createRunState(v33, RUN, { grade, mode: "quick", challenge, worldId: null, timed: false }, undefined, KEY);
      state.slots.forEach((planned, slot) => {
        const prefix = { ...state, picks: state.slots.slice(0, slot).map(() => "c01" as ChoiceId) };
        for (const choiceId of ALL) {
          const graded = gradeAnswer(v33, prefix, { slot, itemId: planned.itemId, revision: planned.revision, choiceId });
          expect(graded.accepted.correct).toBe(keys.get(planned.itemId) === choiceId);
          expect(graded.accepted.solutionId).toBe(keys.get(planned.itemId));
          checked++;
        }
      });
    }
    expect(checked).toBe(15 * 8 * 4);
  });
});

describe("POST /answers", () => {
  async function app() {
    const registry = new NovaCatalogRegistry({ mode: "ready", source: { kind: "file", dir: "/unused" },
      releases: [{ releaseId: synthetic.manifest.releaseId, manifestHash: synthetic.manifestHash, state: "active" }] },
    memorySource(synthetic), { ...DEFAULT_LOAD, expectation: SYNTHETIC_EXPECTATION });
    await registry.start();
    const codec = memoryCodec();
    const server = express();
    server.use("/api/v2/nova", createNovaRouter({ registry, receipts: codec, seedKey: KEY, traceId: () => "trace-0001-synthetic" }));
    const started = await request(server).post("/api/v2/nova/runs").send({
      protocol: "nova-guest-2", requestId: "11111111-1111-4111-8111-111111111111", runId: RUN,
      release: { releaseId: synthetic.manifest.releaseId, digest: synthetic.manifestHash }, setup: quick,
    });
    return { server, codec, started: started.body };
  }
  const answer = (receipt: string, q: { slot: number; itemId: string; revision: number }, choiceId: string, extra = {}) => ({
    protocol: "nova-guest-2", requestId: "33333333-3333-4333-8333-333333333333", runId: RUN, receipt,
    slot: q.slot, itemId: q.itemId, revision: q.revision, choiceId, ...extra,
  });

  it("completes a Quick run over HTTP with server verdicts and terminal totals", async () => {
    const { server, started } = await app();
    let receipt = started.receipt;
    let question = started.question;
    let correct = 0;
    for (let i = 0; i < 8; i++) {
      const res = await request(server).post("/api/v2/nova/answers").send(answer(receipt, question, oracle(question.itemId)));
      expect(res.status).toBe(200);
      expect(novaAnswerResponse.safeParse(res.body).success).toBe(true);
      expect(res.body.accepted.correct).toBe(true);
      correct++;
      receipt = res.body.receipt;
      question = res.body.next;
      if (i < 7) expect(JSON.stringify(question)).not.toMatch(/solutionId|answerId|explanation/);
      else expect(res.body).toMatchObject({ status: "completed", next: null, totals: { correct, total: 8 } });
    }
  });

  it("distinguishes an incorrect selection from a service failure", async () => {
    const { server, started } = await app();
    const q = started.question;
    const wrong = ALL.find(id => id !== oracle(q.itemId))!;
    const res = await request(server).post("/api/v2/nova/answers").send(answer(started.receipt, q, wrong));
    expect(res.status).toBe(200);
    expect(res.body.accepted).toMatchObject({ correct: false, choiceId: wrong, solutionId: oracle(q.itemId) });
  });

  it.each([
    ["a stale receipt on an advanced cursor", "stale", 409, "SLOT_MISMATCH"],
    ["an unknown receipt", "unknown", 403, "INVALID_RECEIPT"],
    ["another run's id", "run", 403, "INVALID_RECEIPT"],
    ["client totals", "totals", 400, "INVALID_REQUEST"],
    ["a client verdict", "verdict", 400, "INVALID_REQUEST"],
  ])("rejects %s", async (_, kind, status, code) => {
    const { server, started } = await app();
    const q = started.question;
    let body = answer(started.receipt, q, "c01");
    if (kind === "stale") {
      await request(server).post("/api/v2/nova/answers").send(body);
      const next = await request(server).post("/api/v2/nova/answers").send(answer(started.receipt, q, "c01"));
      expect(next.status).toBe(200); // same receipt + same choice is a safe retry
      const advanced = next.body.receipt;
      body = answer(advanced, q, "c02");
    }
    if (kind === "unknown") body = answer("eyJ4IjoxfQ.eyJ5IjoxfQ.bm9wZQ", q, "c01");
    if (kind === "run") body = { ...body, runId: "44444444-4444-4444-8444-444444444444" };
    if (kind === "totals") body = answer(started.receipt, q, "c01", { totals: { correct: 8 } });
    if (kind === "verdict") body = answer(started.receipt, q, "c01", { correct: true });
    const res = await request(server).post("/api/v2/nova/answers").send(body);
    expect(res.status).toBe(status);
    expect(res.body.error.code).toBe(code);
  });

  it("does not grade on an invalid media type", async () => {
    const { server } = await app();
    expect((await request(server).post("/api/v2/nova/answers").set("Content-Type", "text/plain").send("x")).status).toBe(415);
  });

  it("keeps feedback helpers consistent with the schema", () => {
    const state = createRunState(release, RUN, quick, undefined, KEY);
    expect(novaAcceptedFeedback.safeParse(feedbackFor(release, 0, state.slots[0], "c03")).success).toBe(true);
  });
});
