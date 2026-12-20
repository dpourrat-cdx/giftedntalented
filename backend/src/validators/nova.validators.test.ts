import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { gradeByWorld } from "../../../nova/v/20f8108aecf3b9aac2b23bb9773a178be2cc475edcc5b0aa7a12144c063926b9/js/core/shelves.js";
import { buildNovaOpenApi } from "./nova.openapi.js";
import {
  NOVA_ERRORS,
  NOVA_OPERATIONS,
  NOVA_WORLDS_BY_GRADE,
  findForbiddenClientFields,
  findSolutionDisclosure,
  novaError,
  novaErrorResponse,
  novaGradeForWorld,
  novaLegacyResumeRequest,
  novaLegacyResumeResponse,
  novaPublicQuestion,
  novaAnswerResponse,
  novaReadyResponse,
  novaResumeResponse,
  novaStartRunRequest,
  novaStartRunResponse,
  novaTimeoutResponse,
} from "./nova.validators.js";

type Case = { op: string; kind: "request" | "response"; name: string; valid: boolean; data: unknown };
const fixtures: { cases: Case[] } = JSON.parse(
  readFileSync(path.join(import.meta.dirname, "fixtures/nova-contract.json"), "utf8"),
);

function schemaFor(c: Case) {
  if (c.op === "error") return novaErrorResponse;
  const operation = NOVA_OPERATIONS[c.op as keyof typeof NOVA_OPERATIONS] as Record<string, unknown>;
  const schema = operation?.[c.kind];
  if (!schema) throw new Error("No schema for " + c.op + " " + c.kind);
  return schema as typeof novaErrorResponse;
}

describe("Nova v2 contract fixtures", () => {
  it.each(fixtures.cases.map(c => [`${c.valid ? "accepts" : "rejects"} ${c.op} ${c.kind}: ${c.name}`, c] as const))("%s", (_, c) => {
    const result = schemaFor(c).safeParse(c.data);
    expect(result.success, JSON.stringify(result.error?.issues?.slice(0, 2))).toBe(c.valid);
  });

  it("has a valid and an invalid example for every operation", () => {
    for (const op of [...Object.keys(NOVA_OPERATIONS), "error"]) {
      const cases = fixtures.cases.filter(c => c.op === op);
      expect(cases.some(c => c.valid), op).toBe(true);
      expect(cases.some(c => !c.valid), op).toBe(true);
    }
  });

  it("keeps every valid request free of identity, totals, verdicts and keys", () => {
    for (const c of fixtures.cases.filter(x => x.valid && x.kind === "request")) {
      expect(findForbiddenClientFields(c.data), c.name).toEqual([]);
    }
  });

  it("never discloses a solution inside an unanswered question", () => {
    for (const c of fixtures.cases.filter(x => x.valid && x.kind === "response")) {
      const data = c.data as Record<string, unknown>;
      const questions = [data.question, data.next].filter(Boolean);
      for (const row of (data.review as { question: unknown }[] | undefined) ?? []) questions.push(row.question);
      for (const question of questions) expect(findSolutionDisclosure(question), c.name).toEqual([]);
    }
    expect(findSolutionDisclosure({ locales: { en: { explanation: "x" } }, nested: [{ answerId: "c01" }] }))
      .toEqual(["locales.en.explanation", "nested[0].answerId"]);
  });

  it("rejects a solution smuggled into a public question at any depth", () => {
    const valid = fixtures.cases.find(c => c.op === "POST /runs" && c.kind === "response" && c.valid)!;
    const question = structuredClone((valid.data as { question: Record<string, unknown> }).question);
    expect(novaPublicQuestion.safeParse(question).success).toBe(true);
    (question.locales as Record<string, Record<string, unknown>>).en.choices = { c01: "a", c02: "b", c03: "c", c04: "d", answer: "b" };
    expect(novaPublicQuestion.safeParse(question).success).toBe(false);
  });
});

describe("phase and release invariants", () => {
  function example(name: string) {
    return structuredClone(fixtures.cases.find(c => c.name === name && c.kind === "response" && c.valid)!.data);
  }

  it("allows only numeric chapterSize 4 on Full starts, never inside setup or on other requests", () => {
    const full = novaStartRunRequest.parse(fixtures.cases.find(c => c.name === "timed full start")!.data);
    const untimed = { ...full, setup: { ...full.setup, timed: false } };
    expect(novaStartRunRequest.safeParse(untimed).success).toBe(true); // Legacy starts
    expect(novaStartRunRequest.safeParse({ ...untimed, chapterSize: 4 }).success).toBe(false);
    for (const chapterSize of [null, true, "4", 0, 1, 3, 5, 8, 32]) {
      expect(novaStartRunRequest.safeParse({ ...full, chapterSize }).success).toBe(false);
    }
    expect(novaStartRunRequest.safeParse({ ...full, setup: { ...full.setup, chapterSize: 4 } }).success).toBe(false);
    for (const c of fixtures.cases.filter(c => c.valid && c.kind === "request" && c.op !== "POST /runs")) {
      expect(schemaFor(c).safeParse({ ...c.data as object, chapterSize: 4 }).success, c.name).toBe(false);
    }
  });

  it("binds the 32-question plan to Full and excludes it from legacy imports", () => {
    const start = novaStartRunResponse.parse(example("32-question Full start"));
    const quick = novaStartRunResponse.parse(example("start"));
    for (const changes of [
      { setup: quick.setup }, { layout: start.layout.map(row => ({ ...row, count: 8 })) },
      { families: start.families.slice(1) }, { setup: { ...start.setup, chapterSize: 4 } },
    ]) expect(novaStartRunResponse.safeParse({ ...start, ...changes }).success).toBe(false);
    const resume = { ...start, review: [] };
    expect(novaResumeResponse.safeParse(resume).success).toBe(true);
    expect(novaLegacyResumeResponse.safeParse(resume).success).toBe(false);
    const legacy = novaLegacyResumeRequest.parse(fixtures.cases.find(c => c.name === "v32 guest timed full question")!.data);
    expect(novaLegacyResumeRequest.safeParse({ ...legacy, order: legacy.order.slice(0, 32), picks: [], slot: 0 }).success).toBe(false);
  });

  it("requires an active release and consistent start and drain capabilities", () => {
    const ready = novaReadyResponse.parse(example("ready"));
    const noActive = ready.releases.map(r => ({ ...r, state: "resume-only" }));
    for (const changes of [{ status: "drain" }, { start: false }, { resume: false }, { releases: noActive },
      { releases: [...ready.releases, ...ready.releases] }, { locales: ["en", "en"] }]) {
      expect(novaReadyResponse.safeParse({ ...ready, ...changes }).success).toBe(false);
    }
  });

  it("binds the initial slot, layout, total and unique family count to the setup", () => {
    const start = novaStartRunResponse.parse(example("start"));
    for (const changes of [{ total: 64 }, { families: Array(8).fill(start.families[0]) },
      { layout: [...start.layout].reverse() }, { question: { ...start.question, slot: 1 } }]) {
      expect(novaStartRunResponse.safeParse({ ...start, ...changes }).success).toBe(false);
    }
  });

  it("requires localized feedback and a complete terminal tally", () => {
    const active = novaAnswerResponse.parse(example("accepted with next"));
    const completed = novaAnswerResponse.parse(example("completed"));
    const accepted = { ...active.accepted, explanations: { en: "Only English" } };
    expect(novaAnswerResponse.safeParse({ ...active, accepted }).success).toBe(false);
    expect(novaAnswerResponse.safeParse({ ...completed, accepted: { ...completed.accepted, explanations: {} } }).success).toBe(false);
    expect(novaAnswerResponse.safeParse({ ...completed, cursor: 7, accepted: { ...completed.accepted, slot: 6 } }).success).toBe(false);
  });

  it("checks the next skill against all possible layouts before the mode is known", () => {
    const active = novaAnswerResponse.parse(example("accepted with next"));
    const withSkill = (skill: string) => novaAnswerResponse.safeParse({ ...active, next: { ...active.next, skill } }).success;
    expect(withSkill("Math")).toBe(true); // Quick, slot 1
    expect(withSkill("Verbal")).toBe(true); // Full, slot 1
    expect(withSkill("Logic")).toBe(false);
    const boundary = { ...active, cursor: 4, accepted: { ...active.accepted, slot: 3 } };
    const atFour = (skill: string) => novaAnswerResponse.safeParse({ ...boundary, next: { ...active.next, slot: 4, skill } }).success;
    expect(atFour("Patterns")).toBe(true); // Quick
    expect(atFour("Math")).toBe(true); // 32
    expect(atFour("Verbal")).toBe(true); // 64
    expect(atFour("Nonverbal")).toBe(false);
  });

  it("cannot contradict the last verdict in the final skill's total", () => {
    const completed = novaAnswerResponse.parse(example("completed"));
    const totals = completed.totals!;
    const accepted = { ...completed.accepted, correct: true, choiceId: completed.accepted.solutionId };
    expect(novaAnswerResponse.safeParse({ ...completed, accepted }).success).toBe(false);
    totals.correct++;
    totals.bySkill.Logic.correct++;
    expect(novaAnswerResponse.safeParse({ ...completed, accepted }).success).toBe(true);
    expect(novaAnswerResponse.safeParse(completed).success).toBe(false);
  });

  it("checks the ordered review prefix, revision, languages and terminal cursor", () => {
    const data = novaResumeResponse.parse(example("active resume"));
    const [one, two] = data.review;
    for (const changes of [
      { review: [one, one] },
      { review: [one, { ...two, feedback: { ...two.feedback, revision: two.feedback.revision + 1 } }] },
      { review: [one, { ...two, feedback: { ...two.feedback, explanations: { en: "Only English" } } }] },
      { status: "completed", question: null, totals: novaAnswerResponse.parse(example("completed")).totals },
    ]) expect(novaResumeResponse.safeParse({ ...data, ...changes }).success).toBe(false);
  });

  it("requires a complete chronological timeout tail in every advertised locale", () => {
    const response = novaTimeoutResponse.parse(example("timed out"));
    const [first] = response.unanswered;
    const duplicate = [first, first, ...response.unanswered.slice(2)];
    const missing = [{ ...first, explanations: { en: "No French" } }, ...response.unanswered.slice(1)];
    for (const unanswered of [duplicate, missing]) {
      expect(novaTimeoutResponse.safeParse({ ...response, unanswered }).success).toBe(false);
    }
  });
});

describe("world map and errors", () => {
  it("matches the public shelves world map exactly", () => {
    const fromShelves: Record<number, string[]> = {};
    for (const [world, grade] of Object.entries(gradeByWorld as Record<string, number>)) (fromShelves[grade] ??= []).push(world);
    expect(fromShelves).toEqual(NOVA_WORLDS_BY_GRADE);
    expect(novaGradeForWorld("two-skies")).toBe(5);
    expect(novaGradeForWorld("atlantis")).toBeUndefined();
  });

  it("builds stable, detail-free errors for every code", () => {
    for (const code of Object.keys(NOVA_ERRORS) as (keyof typeof NOVA_ERRORS)[]) {
      const { status, body } = novaError(code, "trace-0001-synthetic");
      expect(status).toBe(NOVA_ERRORS[code].status);
      expect(novaErrorResponse.safeParse(body).success).toBe(true);
      expect(Object.keys(body.error).sort()).toEqual(["code", "retryable", "traceId"]);
    }
    expect(NOVA_ERRORS.RATE_LIMITED.status).toBe(429);
    expect(NOVA_ERRORS.RELEASE_REVOKED.status).toBe(410);
  });
});

describe("OpenAPI document", () => {
  it("groups shared HTTP errors once, in numeric status order", () => {
    const answers = buildNovaOpenApi().paths["/answers"].post as { responses: Record<string, { description: string }> };
    expect(Object.keys(answers.responses).map(Number)).toEqual([200, 400, 403, 409, 410, 413, 415, 422, 429, 500, 503]);
    expect(answers.responses[409].description).toBe("STALE_RELEASE, SLOT_MISMATCH, RUN_TERMINAL");
  });

  it("is generated from the validators and committed unchanged", () => {
    const file = path.resolve(import.meta.dirname, "../../../docs/api/nova-v2.openapi.json");
    const committed = JSON.parse(readFileSync(file, "utf8"));
    expect(committed).toEqual(JSON.parse(JSON.stringify(buildNovaOpenApi())));
  });

  it("documents every operation with strict bodies", () => {
    const doc = buildNovaOpenApi();
    expect(Object.keys(doc.paths).sort()).toEqual(["/answers", "/ready", "/resume", "/resume-legacy", "/runs", "/timeout"]);
    const runs = doc.paths["/runs"].post as { requestBody: { content: Record<string, { schema: Record<string, unknown> }> } };
    expect(runs.requestBody.content["application/json"].schema.additionalProperties).toBe(false);
  });
});
