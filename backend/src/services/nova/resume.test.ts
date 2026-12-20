import express from "express";
import { exportJWK, generateKeyPair } from "jose";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { SYNTHETIC_EXPECTATION, syntheticExport } from "../../test/nova-synthetic.js";
import { loadExport, memorySource, publishedV33Export } from "../../test/nova-release.js";
import { createNovaRouter } from "../../routes/nova.routes.js";
import { DEFAULT_LOAD, NovaCatalogRegistry } from "./catalog-provider.js";
import { GradeError, gradeAnswer } from "./grading.js";
import { NovaReceiptCodec, type ReceiptKeyConfig } from "./receipt.js";
import { resumeView, timeoutRun, unansweredRows } from "./resume.js";
import { type ChoiceId, createRunState, type RunState } from "./selection.js";
import {
  NOVA_SKILLS, novaAnswerResponse, novaResumeResponse, novaStartRunResponse, novaTimeoutResponse, type NovaSetup,
} from "../../validators/nova.validators.js";

const SEED = Buffer.from("synthetic-selection-seed");
const RUN = "22222222-2222-4222-8222-222222222222";
const full: NovaSetup = { grade: 3, mode: "full", challenge: "standard", worldId: "monster-hotel", timed: true };
const quick: NovaSetup = { grade: 1, mode: "quick", challenge: "advanced", worldId: null, timed: false };
const exported = syntheticExport();
const oracle = (itemId: string) => ("c0" + ((Number(itemId.split("-").pop()) % 4) + 1)) as ChoiceId;

async function key(kid: string, state: ReceiptKeyConfig["state"]): Promise<ReceiptKeyConfig> {
  const { privateKey } = await generateKeyPair("EdDSA", { crv: "Ed25519", extractable: true });
  return { kid, state, jwk: (await exportJWK(privateKey)) as Record<string, string> };
}
const keyA = await key("syn-a", "active");
const keyB = await key("syn-b", "active");

async function stack(keys: ReceiptKeyConfig[] = [keyA]) {
  const registry = new NovaCatalogRegistry({ mode: "ready", source: { kind: "file", dir: "/unused" },
    releases: [{ releaseId: exported.manifest.releaseId, manifestHash: exported.manifestHash, state: "active" }] },
  memorySource(exported), { ...DEFAULT_LOAD, expectation: SYNTHETIC_EXPECTATION });
  await registry.start();
  const codec = await NovaReceiptCodec.create(keys, h => registry.forResume(h));
  const app = express();
  app.use("/api/v2/nova", createNovaRouter({ registry, receipts: codec, seedKey: SEED, publicReleases: new Set([exported.manifestHash]) }));
  return { registry, codec, app, release: registry.forStart() };
}
const { release, codec, app } = await stack();

function answered(state: RunState, count: number, choose = (s: RunState, i: number) => oracle(s.slots[i].itemId)): RunState {
  let s = state;
  for (let i = 0; i < count; i++) s = gradeAnswer(release, s, { slot: i, itemId: s.slots[i].itemId, revision: s.slots[i].revision, choiceId: choose(s, i) }).state;
  return s;
}
const body = (receipt: string, extra = {}) => ({ protocol: "nova-guest-2", requestId: "44444444-4444-4444-8444-444444444444", receipt, ...extra });

describe("timeout service", () => {
  it.each([[32, 4], [64, undefined]] as const)("times out at every position of a %i-question Full run", (total, chapterSize) => {
    let state = createRunState(release, RUN, full, undefined, SEED, chapterSize);
    for (let k = 0; k < total; k++) {
      const { state: ended, view } = timeoutRun(release, state);
      expect(ended.status).toBe("timed-out");
      expect(view.unanswered).toHaveLength(total - k);
      expect(view.review).toHaveLength(k);
      expect(view.totals).toMatchObject({ total, answered: k, unanswered: total - k, correct: Math.ceil(k / 2) });
      expect(novaTimeoutResponse.safeParse({ protocol: "nova-guest-2", runId: RUN, status: "timed-out", receipt: "a.b.c", cursor: k, unanswered: view.unanswered, totals: view.totals }).success).toBe(true);
      // Alternate correct and wrong answers.
      state = gradeAnswer(release, state, { slot: k, itemId: state.slots[k].itemId, revision: 1,
        choiceId: k % 2 ? (oracle(state.slots[k].itemId) === "c01" ? "c02" : "c01") : oracle(state.slots[k].itemId) }).state;
    }
    expect(state.status).toBe("completed");
    expect(() => timeoutRun(release, state)).toThrow(/RUN_TERMINAL/);
  });

  it("is idempotent on a timed-out run and refuses untimed or Quick runs", () => {
    const ended = timeoutRun(release, answered(createRunState(release, RUN, full, undefined, SEED), 10)).state;
    expect(timeoutRun(release, ended).view).toEqual(timeoutRun(release, ended).view);
    expect(() => timeoutRun(release, createRunState(release, RUN, { ...full, timed: false }, undefined, SEED))).toThrow(/NOT_TIMED/);
    expect(() => timeoutRun(release, createRunState(release, RUN, quick, undefined, SEED))).toThrow(/NOT_TIMED/);
    expect(() => unansweredRows(release, createRunState(release, RUN, full, undefined, SEED))).toThrow(GradeError);
  });
});

describe("resume service", () => {
  it.each([
    ["Quick at 7/8", quick, 7, "active"],
    ["Quick at 8/8", quick, 8, "completed"],
    ["Full at 63/64", full, 63, "active"],
    ["Full at 64/64", full, 64, "completed"],
  ] as const)("rebuilds %s", (_, setup, count, status) => {
    const state = answered(createRunState(release, RUN, setup, undefined, SEED), count);
    const view = resumeView(release, state);
    expect(view).toMatchObject({ status, cursor: count });
    expect(view.review).toHaveLength(count);
    expect(view.review.at(-1)!.feedback.slot).toBe(count - 1);
    if (status === "active") {
      expect(view.question!.slot).toBe(count);
      expect(view.totals).toBeUndefined();
      expect(JSON.stringify(view.question)).not.toMatch(/solutionId|explanation/);
    } else {
      expect(view.question).toBeNull();
      expect(view.totals).toMatchObject({ answered: count, correct: count, unanswered: 0 });
    }
    expect(novaResumeResponse.safeParse({ protocol: "nova-guest-2", ...view, receipt: "a.b.c" }).success).toBe(true);
    expect(resumeView(release, state)).toEqual(view);
  });
});

describe("HTTP resume and timeout", () => {
  function startRequest(setup: unknown, chapterSize?: 4) {
    return request(app).post("/api/v2/nova/runs").send({
      protocol: "nova-guest-2", requestId: "11111111-1111-4111-8111-111111111111", runId: RUN,
      release: { releaseId: exported.manifest.releaseId, digest: exported.manifestHash }, setup, chapterSize,
    });
  }
  async function started(setup: NovaSetup = full, chapterSize?: 4) {
    return (await startRequest(setup, chapterSize)).body;
  }
  async function answer(receipt: string, q: { slot: number; itemId: string; revision: number }, choiceId: string) {
    return request(app).post("/api/v2/nova/answers").send({
      protocol: "nova-guest-2", requestId: "33333333-3333-4333-8333-333333333333", runId: RUN, receipt,
      slot: q.slot, itemId: q.itemId, revision: q.revision, choiceId,
    });
  }

  it.each(NOVA_SKILLS)("signs, grades and resumes focused Quick: %s", async focus => {
    const setup = { ...quick, focus };
    const layout = [{ skill: focus, count: 8 }];
    const start = await started(setup);
    expect(start).toMatchObject({ setup, layout, total: 8, cursor: 0 });
    expect(new Set(start.families).size).toBe(8);
    expect((await started(setup)).families).toEqual(start.families);
    expect((await codec.verify(start.receipt)).setup).toEqual(setup);
    const items = new Set<string>();
    let { question, receipt } = start;
    for (let slot = 0; slot < 8; slot++) {
      expect(question).toMatchObject({ slot, skill: focus });
      items.add(question.itemId);
      const key = oracle(question.itemId);
      const choice = slot % 2 ? (key === "c01" ? "c02" : "c01") : key;
      const res = await answer(receipt, question, choice);
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ setup, cursor: slot + 1, accepted: { slot, correct: slot % 2 === 0 } });
      receipt = res.body.receipt;
      question = res.body.next;
      if (slot < 7) expect(res.body.totals).toBeUndefined();
      else {
        const bySkill = Object.fromEntries(NOVA_SKILLS.map(skill => [skill, skill === focus
          ? { total: 8, answered: 8, correct: 4, unanswered: 0 }
          : { total: 0, answered: 0, correct: 0, unanswered: 0 }]));
        expect(res.body.status).toBe("completed");
        expect(question).toBeNull();
        expect(res.body.totals).toEqual({ total: 8, answered: 8, correct: 4, unanswered: 0, bySkill });
      }
      if (slot === 3 || slot === 7) {
        const resumed = await request(app).post("/api/v2/nova/resume").send(body(receipt)).expect(200);
        expect(resumed.body).toMatchObject({ setup, layout, question, cursor: slot + 1, families: start.families });
        expect(resumed.body.review.map((row: { question: { itemId: string } }) => row.question.itemId)).toEqual([...items]);
        expect(resumed.body.totals).toEqual(res.body.totals);
      }
    }
    expect(items.size).toBe(8);
  });

  it("rejects malformed focus, Full focus and incompatible Quick settings", async () => {
    for (const focus of [null, "", "math", "Math ", "Science", ["Math"], ["Math", "Logic"], 1, {}]) {
      const res = await startRequest({ ...quick, focus }).expect(400);
      expect(res.body.error.code, JSON.stringify(focus)).toBe("INVALID_REQUEST");
    }
    for (const setup of [full, { ...full, timed: false }, { ...quick, timed: true }, { ...quick, worldId: "dinosaur-island" }]) {
      await startRequest({ ...setup, focus: "Math" }).expect(400);
    }
    await startRequest({ ...quick, focus: "Math" }, 4).expect(400);
  });

  it("rejects signed mismatches between focus and the pinned slots", async () => {
    const s = await started({ ...quick, focus: "Math" });
    const state = await codec.verify(s.receipt);
    const mixed = await codec.verify((await started(quick)).receipt);
    for (const change of [
      { setup: quick }, { setup: { ...quick, focus: "Logic" as const } }, { slots: mixed.slots },
      { slots: [state.slots[1], ...state.slots.slice(1)] },
    ]) {
      const receipt = await codec.sign({ ...state, ...change });
      const res = await request(app).post("/api/v2/nova/resume").send(body(receipt)).expect(403);
      expect(res.body.error.code).toBe("INVALID_RECEIPT");
      expect((await answer(receipt, s.question, "c01")).status).toBe(403);
    }
    await request(app).post("/api/v2/nova/timeout").send(body(s.receipt)).expect(400);
  });

  it("binds focused layouts, next skill, final verdict and totals to setup", async () => {
    const s = await started({ ...quick, focus: "Spatial" });
    const mixed = await started(quick);
    expect(novaStartRunResponse.safeParse({ ...s, layout: mixed.layout }).success).toBe(false);
    expect(novaStartRunResponse.safeParse({ ...s, question: mixed.question }).success).toBe(false);
    const a = (await answer(s.receipt, s.question, "c01")).body;
    expect(novaAnswerResponse.safeParse({ ...a, next: { ...a.next, skill: "Math" } }).success).toBe(false);
    expect(novaAnswerResponse.safeParse({ ...a, setup: undefined }).success).toBe(false);
    const state = answered(await codec.verify(s.receipt), 7);
    const q = state.slots[7];
    const end = (await answer(await codec.sign(state), { ...q, slot: 7 }, oracle(q.itemId))).body;
    expect(novaAnswerResponse.safeParse(end).success).toBe(true);
    const wrong = { ...end.accepted, correct: false, choiceId: end.accepted.solutionId === "c01" ? "c02" : "c01" };
    expect(novaAnswerResponse.safeParse({ ...end, accepted: wrong }).success).toBe(false);
    const totals = structuredClone(end.totals);
    [totals.bySkill.Math, totals.bySkill.Spatial] = [totals.bySkill.Spatial, totals.bySkill.Math];
    expect(novaAnswerResponse.safeParse({ ...end, totals }).success).toBe(false);
    const resume = await request(app).post("/api/v2/nova/resume").send(body(end.receipt)).expect(200);
    expect(novaResumeResponse.safeParse({ ...resume.body, totals }).success).toBe(false);
  });

  it("rejects untimed 32-question starts but preserves older untimed games", async () => {
    const setup = { ...full, timed: false };
    expect(await started(setup, 4)).toMatchObject({ error: { code: "INVALID_REQUEST" } });
    const legacy = await started(setup);
    expect(legacy.total).toBe(64);
    expect((await request(app).post("/api/v2/nova/timeout").send(body(legacy.receipt))).status).toBe(400);
  });

  it("grades and resumes 32 questions in four-question chapters without changing setup", async () => {
    const setup = full;
    const start = await started(setup, 4);
    const layout = NOVA_SKILLS.map(skill => ({ skill, count: 4 }));
    expect(start).toMatchObject({ total: 32, layout, cursor: 0 });
    expect(start.setup).toEqual(setup);
    expect(start).not.toHaveProperty("chapterSize");
    expect(new Set(start.families).size).toBe(32);
    const retry = await started(setup, 4);
    expect(retry.families).toEqual(start.families);
    expect(retry.question).toEqual(start.question);
    let { question, receipt } = start;
    for (let slot = 0; slot < 32; slot++) {
      expect(question).toMatchObject({ slot, skill: NOVA_SKILLS[Math.floor(slot / 4)] });
      const res = await answer(receipt, question, oracle(question.itemId));
      expect(res.status).toBe(200);
      receipt = res.body.receipt;
      question = res.body.next;
      if (slot < 31) expect(res.body.totals).toBeUndefined();
      else expect(res.body).toMatchObject({ status: "completed", next: null, totals: { total: 32, answered: 32, correct: 32 } });
      if (slot === 3 || slot === 31) {
        const resumed = await request(app).post("/api/v2/nova/resume").send(body(receipt));
        expect(resumed.status).toBe(200);
        expect(resumed.body.setup).toEqual(setup);
        expect(resumed.body).toMatchObject({ total: 32, layout, families: start.families, question, cursor: slot + 1 });
        expect(resumed.body.review).toHaveLength(slot + 1);
        expect(resumed.body.totals).toEqual(res.body.totals);
      }
    }
  });

  it("resumes repeatedly without advancing and after a restart", async () => {
    const s = await started();
    const a = await answer(s.receipt, s.question, "c01");
    const r1 = await request(app).post("/api/v2/nova/resume").send(body(a.body.receipt));
    const r2 = await request(app).post("/api/v2/nova/resume").send(body(a.body.receipt));
    expect(r1.status).toBe(200);
    expect(r1.body).toEqual(r2.body);
    expect(r1.body).toMatchObject({ status: "active", cursor: 1, receipt: a.body.receipt, question: a.body.next });
    expect(r1.body.review[0].feedback).toEqual(a.body.accepted);
    const restarted = await stack();
    const r3 = await request(restarted.app).post("/api/v2/nova/resume").send(body(a.body.receipt));
    expect(r3.body).toEqual(r1.body);
  });

  it.each([[32, 4], [64, undefined]] as const)("recovers a lost timeout and resumes the %i-question review", async (total, chapterSize) => {
    const s = await started(full, chapterSize);
    const a = await answer(s.receipt, s.question, oracle(s.question.itemId));
    const t1 = await request(app).post("/api/v2/nova/timeout").send(body(a.body.receipt));
    const t2 = await request(app).post("/api/v2/nova/timeout").send(body(a.body.receipt));
    expect(t1.status).toBe(200);
    expect(t2.body.unanswered).toEqual(t1.body.unanswered);
    expect(t2.body.totals).toEqual(t1.body.totals);
    expect(t1.body.totals).toMatchObject({ total, answered: 1, correct: 1, unanswered: total - 1 });
    expect(t1.body.totals.bySkill.Verbal).toEqual({ total: total / 8, answered: 1, correct: 1, unanswered: total / 8 - 1 });
    const again = await request(app).post("/api/v2/nova/timeout").send(body(t1.body.receipt));
    expect(again.body.unanswered).toEqual(t1.body.unanswered);
    const resumed = await request(app).post("/api/v2/nova/resume").send(body(t1.body.receipt));
    expect(resumed.body).toMatchObject({ status: "timed-out", cursor: 1, question: null, total, layout: s.layout });
    expect(resumed.body.review).toHaveLength(1);
    expect(resumed.body.unanswered).toEqual(t1.body.unanswered);
    // No more answers after a timeout or a completion.
    const late = await answer(t1.body.receipt, a.body.next, "c01");
    expect(late.status).toBe(409);
    expect(late.body.error.code).toBe("RUN_TERMINAL");
  });

  it("rejects timeout for Quick, untimed runs, completed runs and client elapsed time", async () => {
    const q = await started(quick);
    expect((await request(app).post("/api/v2/nova/timeout").send(body(q.receipt))).body.error.code).toBe("INVALID_REQUEST");
    expect((await request(app).post("/api/v2/nova/timeout").send(body(q.receipt, { elapsed: 1920000 }))).status).toBe(400);
    expect((await request(app).post("/api/v2/nova/resume").send(body(q.receipt, { score: 8 }))).status).toBe(400);
    let receipt = q.receipt;
    let question = q.question;
    for (let i = 0; i < 8; i++) {
      const res = await answer(receipt, question, "c01");
      receipt = res.body.receipt;
      question = res.body.next;
    }
    expect((await request(app).post("/api/v2/nova/timeout").send(body(receipt))).body.error.code).toBe("RUN_TERMINAL");
    const completed = await answer(receipt, q.question, "c01");
    expect(completed.body.error.code).toBe("RUN_TERMINAL");
    expect((await request(app).post("/api/v2/nova/resume").send(body("x.y.z"))).status).toBe(403);
  });

  it("re-signs a receipt from a retained key on resume", async () => {
    const s = await started();
    const { d: _d, ...publicA } = keyA.jwk;
    const rotated = await stack([keyB, { kid: "syn-a", state: "verify", jwk: publicA }]);
    const res = await request(rotated.app).post("/api/v2/nova/resume").send(body(s.receipt));
    expect(res.status).toBe(200);
    expect(NovaReceiptCodec.kidOf(res.body.receipt)).toBe("syn-b");
    expect(await codec.refresh(s.receipt, await codec.verify(s.receipt))).toBe(s.receipt);
  });
});

describe("review payload size", () => {
  it("keeps the largest real terminal review (Full timeout before any answer) bounded", async () => {
    const v33 = await loadExport(publishedV33Export(), { grades: [1, 2, 3, 4, 5], perCell: 42, locales: ["en", "fr"] });
    const { view } = timeoutRun(v33, createRunState(v33, RUN, { grade: 5, mode: "full", challenge: "gifted-challenge", worldId: "two-skies", timed: true }, undefined, SEED));
    const bytes = Buffer.byteLength(JSON.stringify(view));
    expect(view.unanswered).toHaveLength(64);
    expect(bytes).toBeLessThan(256 * 1024);
  });
});

describe("B2: timeout bound for nonpublic releases (US18)", () => {
  it.each([[32, 4], [64, undefined]] as const)("enforces the full 32 minutes for %i questions", async (total, chapterSize) => {
    const registry = new NovaCatalogRegistry({ mode: "ready", source: { kind: "file", dir: "/unused" },
      releases: [{ releaseId: exported.manifest.releaseId, manifestHash: exported.manifestHash, state: "active" }] },
    memorySource(exported), { ...DEFAULT_LOAD, expectation: SYNTHETIC_EXPECTATION });
    await registry.start();
    let clock = Date.UTC(2026, 11, 17, 9) + 998;
    const codec = await NovaReceiptCodec.create([keyA], h => registry.forResume(h), () => clock);
    const app = express();
    app.use("/api/v2/nova", createNovaRouter({ registry, receipts: codec, seedKey: SEED, now: () => clock, publicReleases: new Set() }));
    const start = await request(app).post("/api/v2/nova/runs").send({
      protocol: "nova-guest-2", requestId: "11111111-1111-4111-8111-111111111111", runId: RUN,
      release: { releaseId: exported.manifest.releaseId, digest: exported.manifestHash }, setup: full, chapterSize,
    });
    const early = await request(app).post("/api/v2/nova/timeout").send(body(start.body.receipt));
    expect(early.status).toBe(400);
    expect(JSON.stringify(early.body)).not.toMatch(/solutionId|explanation/);
    clock += 1_920_000 - 1;
    expect((await request(app).post("/api/v2/nova/timeout").send(body(start.body.receipt))).status).toBe(400);
    clock += 1;
    const late = await request(app).post("/api/v2/nova/timeout").send(body(start.body.receipt));
    expect(late.status).toBe(200);
    expect(late.body.unanswered).toHaveLength(total);
    // A receipt without a start time (older signing) cannot time out a nonpublic release.
    const legacy = await codec.sign({ ...(await codec.verify(start.body.receipt)), startedAt: undefined });
    expect((await request(app).post("/api/v2/nova/timeout").send(body(legacy))).status).toBe(400);
  });
});
