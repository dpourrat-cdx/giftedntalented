// @vitest-environment jsdom
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { deliveryBank } from "./helpers/nova-delivery";
import { createRunState } from "../src/services/nova/selection.js";
import { gradeAnswer } from "../src/services/nova/grading.js";
import { resumeView, timeoutRun } from "../src/services/nova/resume.js";

const root = resolve(import.meta.dirname, "../../nova");
const settings = JSON.parse(readFileSync(resolve(root, "data/catalog.json"), "utf8"));
it("keeps recovery tied to the correct edition", () => {
  expect(Boolean(settings.api)).toBe(!settings.parts);
});

if (settings.api) describe("delivered API recovery contract", async () => {
  const base = settings.api + "/api/v2/nova/";
  const core = resolve(root, "v", settings.assetId, "js/core");
  const { createQuestionApi, boundedJson } = await import(resolve(core, "question-api.js"));
  const { present, reconcile, expire, openRun, phase } = await import(resolve(core, "api-session.js"));
  const { saveRun, savedGames, checkpointConflict, validPending } = await import(resolve(core, "progress.js"));
  const { effectiveLanguage, playableLanguages } = await import(resolve(core, "api-locale.js"));
  const bank = await deliveryBank(settings.digest);
  const setup = {grade:3, worldId:"space-mission", mode:"full", timed:true, challenge:"standard"} as const;
  const release = {releaseId: settings.releaseId, digest: settings.digest};
  const config = {...settings, guestApi: true};
  const locales = settings.locales;
  const state = createRunState(bank, randomUUID(), setup, {}, Buffer.from("synthetic"));
  const prior = state;
  const view = resumeView(bank, prior);
  const protocol = "nova-guest-2";
  const initial = {...setup, releaseId:release.releaseId, id:state.runId, slot:0, state:"question",
    receipt:"old.body.sig", total:64, questions:[view.question], answers:[], remaining:10000,
    locales, families:view.families};
  const client = (body: unknown) => createQuestionApi({base, fetchImpl: async () => Response.json(body)});
  afterEach(() => localStorage.clear());

  it("restores only an unchanged checkpoint and reconciles the exact conflicted choice", async () => {
    const choiceId = state.slots[0].choiceIds[0];
    const action = {type:"answer", requestId:randomUUID(), choiceId, conflicted:true};
    const run = {...initial, pendingAction:action};
    const saved = saveRun(config,run);
    expect(savedGames(config)[0].pending).toEqual(saved.pending);
    expect(phase(run)).toBe("recovery");
    expect(validPending({...saved.pending,action:{...action,requestId:"bad"}},64,"full",true)).toBe(false);
    const restored = await openRun(client({...view, protocol, receipt:run.receipt}),{release,setup,locales,game:saved});
    expect(restored.pendingAction).toEqual(action);
    const {itemId, revision} = state.slots[0];
    const graded = gradeAnswer(bank, prior, {slot:0,itemId,revision,choiceId});
    const advanced = {...resumeView(bank,graded.state),protocol,receipt:"new.body.sig"};
    await expect(openRun(client(advanced),{release,setup,locales,game:saved})).rejects.toMatchObject({kind:"invalid"});
    const next = await reconcile(client(advanced),restored,settings.digest);
    expect(next.answers).toEqual([graded.accepted]);
    expect(next.pendingAction).toBeNull();
    expect(present(next,"fr").answers[0].explanation).toBe(graded.accepted.explanations.fr);
    expect(present(next,"en").questions[1]).not.toHaveProperty("answerId");
    expect(present(next,"es").answers[0].explanation).toBe("Explicación de prueba.");
    expect(() => present({...next,locales:["en","fr"]},"es")).toThrow();
    expect(() => present(next,"de")).toThrow();
    expect(playableLanguages(["en","fr","es"],locales,["fr"])).toEqual(["fr"]);
    expect(effectiveLanguage("es",["fr"])).toBe("fr");
    expect(effectiveLanguage("es",[])).toBeNull();
    expect(effectiveLanguage("fr",locales)).toBe("fr");
    for (const patch of [{receipt:run.receipt}, {families:[...view.families].reverse()}, {question:view.question}]) {
      await expect(reconcile(client({...advanced,...patch}),run,settings.digest)).rejects.toMatchObject({kind:"invalid"});
    }
    expect(saveRun(config,next,saved)).toBeTruthy();
    expect(checkpointConflict(saved)).toBe("superseded");
    expect(saveRun(config,run,saved)).toBeNull();
    expect(JSON.stringify(localStorage)).not.toMatch(/solutionId|explanation|prompt/);
  });

  it("reconciles a timeout only with a consistent complete review, retaining the last score", async () => {
    const run = {...initial,remaining:0,pendingAction:{type:"timeout",requestId:randomUUID(),conflicted:true}};
    const saved = saveRun(config,run);
    const body = {...timeoutRun(bank,prior).view, protocol, receipt:"timeout.body.sig"};
    const {status,runId,receipt,cursor,totals,unanswered} = body;
    const result = {protocol,status,runId,receipt,cursor,totals,unanswered};
    const finished = await expire(client(result),run);
    expect(finished).toEqual(await reconcile(client(body),run,settings.digest));
    expect(present(finished,"fr").questions).toHaveLength(64);
    expect(finished.totals.correct).toBe(0);
    for (const patch of [{unanswered:[]}, {unanswered:unanswered!.map(() => unanswered![0])},
      {totals:{...totals,correct:64}}, {receipt:run.receipt}]) {
      await expect(expire(client({...result,...patch}),run)).rejects.toMatchObject({kind:"invalid"});
    }
    expect(saveRun(config,finished,saved)).toMatchObject({last:0,best:0,pending:null});
    expect(saveRun(config,run,saved)).toBeNull();
    expect(savedGames(config)[0].last).toBe(0);
  });

  it("rejects malformed replies and handles throttling, offline, cancellation and stale responses", async () => {
    for (const url of ["http://example.org/api/v2/nova/",base+"other",base+"?x=1",base+"#test"]) {
      expect(() => createQuestionApi({base:url})).toThrow();
    }
    for (const res of [new Response("bad"), Response.json("too long"),
      new Response("{", {headers:{"Content-Type":"application/json"}})]) {
      await expect(boundedJson(res,4)).rejects.toMatchObject({kind:"invalid"});
    }
    const fetchImpl = vi.fn();
    const api = createQuestionApi({base,fetchImpl});
    const start = (signal?:AbortSignal) => api.start({setup,release,locales,signal});
    await expect(start(AbortSignal.abort())).rejects.toMatchObject({kind:"aborted"});
    expect(fetchImpl).not.toHaveBeenCalled();
    fetchImpl.mockRejectedValueOnce(new Error("offline"));
    await expect(start()).rejects.toMatchObject({kind:"offline"});
    const error = {error:{code:"RATE_LIMITED",retryable:true,traceId:"test-request"}};
    fetchImpl.mockResolvedValueOnce(Response.json(error,{status:429,headers:{"Retry-After":"30"}}));
    await expect(start()).rejects.toMatchObject({code:"RATE_LIMITED",retryAfter:30,retryable:true});
    fetchImpl.mockResolvedValueOnce(Response.json(error,{status:500}));
    await expect(start()).rejects.toMatchObject({kind:"http",retryable:false});
    const late = Promise.withResolvers<Response>();
    fetchImpl.mockReturnValueOnce(late.promise);
    const pending = start();
    api.cancel();
    late.resolve(Response.json({}));
    await expect(pending).rejects.toMatchObject({kind:"stale"});
  });
});
