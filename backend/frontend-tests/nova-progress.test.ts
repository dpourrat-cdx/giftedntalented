// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { sample } from "./nova-fixture";
import { skills } from "../../nova/v/2bd215d05ad12e61297611820a00f59b9ae2dd575c74ac8457c6f324ee736b7e/js/core/catalog.js";
import { startRun, transition, result } from "../../nova/v/2bd215d05ad12e61297611820a00f59b9ae2dd575c74ac8457c6f324ee736b7e/js/core/session.js";
import { saveRun, savedGames, forgetGames, restoreRun } from "../../nova/v/2bd215d05ad12e61297611820a00f59b9ae2dd575c74ac8457c6f324ee736b7e/js/core/progress.js";

const bank=skills.flatMap(skill=>Array.from({length:8},(_,i)=>({...sample,skill,status:"approved",
  itemId:"nq-"+skill+"-"+i,familyId:skill+i})));
const options={mode:"full",grade:3,worldId:"space-mission",challenge:"standard",releaseId:"testing",timed:true};
const config={digest:"abc",releaseId:"testing"};
const step=(run,type,more={})=>transition(run,{type,runId:run.id,slot:run.slot,...more});
const answer=(run,correct=true)=>step(run,"answer",{choiceId:correct?"c02":"c01"});
const quick=()=>startRun({...options,mode:"quick",worldId:null,timed:false},bank);
const finish=(run,correct=true)=>{
  for(let i=0;i<run.questions.length;i++){
    if(run.state==="intro")run=step(run,"begin");
    run=step(answer(run,correct),"continue");
  }
  return run;
};
afterEach(()=>{vi.restoreAllMocks();localStorage.clear();});

it("rebuilds the exact timed run from IDs and recomputes feedback from the bank",()=>{
  let run=step(startRun(options,bank),"begin");
  run=step(run,"tick",{ms:9123});
  run=answer(run);
  const stored=saveRun(config,run);
  expect(stored).toBeTruthy();
  expect(JSON.stringify(localStorage)).not.toContain(sample.prompt);
  const [game]=savedGames(config);
  const copy=restoreRun(game,bank);
  expect(copy.id).not.toBe(run.id);
  expect(copy.questions).toEqual(run.questions);
  expect(copy.answers).toEqual(run.answers);
  expect(copy.remaining).toBe(1920000-9123);
  expect(copy.state).toBe("feedback");
  expect(answer(copy)).toBe(copy);
  expect(result(copy).correct).toBe(1);
  expect(savedGames({...config,digest:"different"})).toEqual([]);
  expect(()=>restoreRun(game,[])).toThrow();
  expect(savedGames(config)[0].pending).toBeTruthy();
});

it("keeps best and latest scores separate by activity and removes completed answers",()=>{
  const win=finish(quick());
  saveRun(config,win);
  saveRun(config,finish(quick(),false));
  saveRun(config,finish(startRun(options,bank)));
  const list=savedGames(config);
  expect(list).toHaveLength(2);
  expect(list.find(x=>x.mode==="quick")).toMatchObject({best:8,last:0,pending:null});
  expect(list.find(x=>x.mode==="full")).toMatchObject({best:64,last:64,pending:null});
  expect(JSON.stringify(localStorage)).not.toMatch(/choiceId|nq-|explanation|c02/);
  localStorage.setItem("other","keep");
  localStorage.setItem("nova-quest:reader:v1:space-mission","finale-2");
  expect(forgetGames()).toBe(true);
  expect(savedGames(config)).toEqual([]);
  expect(localStorage.length).toBe(2);
});

it("keeps completed scores but never resumes a game from another bank",()=>{
  saveRun(config,finish(quick()));
  saveRun(config,answer(quick()));
  const next={digest:"next",releaseId:"revised"};
  expect(savedGames(next)[0]).toMatchObject({best:8,last:8,pending:null});
  saveRun(next,finish({...quick(),releaseId:"revised"},false));
  expect(savedGames(next)[0]).toMatchObject({best:8,last:0,pending:null});
});

it("does not let a stale tab restore a finished or cleared game",()=>{
  const run=answer(quick());
  const saved=saveRun(config,run);
  expect(saveRun(config,finish(quick()),saved)).toBeTruthy();
  expect(saveRun(config,run,saved)).toBeNull();
  const newer=saveRun(config,run);
  forgetGames();
  expect(saveRun(config,run,newer)).toBeNull();
  expect(savedGames(config)).toEqual([]);
});

it("handles corrupt or unavailable storage without interrupting gameplay",()=>{
  saveRun(config,answer(quick()));
  const [game]=savedGames(config);
  game.pending.order[1]=game.pending.order[0];
  expect(()=>restoreRun(game,bank)).toThrow();
  localStorage.setItem(localStorage.key(0)!,"{");
  expect(savedGames(config)).toEqual([]);
  vi.spyOn(Storage.prototype,"setItem").mockImplementation(()=>{throw new Error("quota");});
  expect(saveRun(config,quick())).toBeNull();
  vi.spyOn(Storage.prototype,"getItem").mockImplementation(()=>{throw new Error("blocked");});
  expect(savedGames(config)).toEqual([]);
});

it("records a timed out score without granting a book or a resumable attempt",()=>{
  const timed=step(step(answer(step(startRun(options,bank),"begin")),"continue"),"tick",{ms:2000000});
  saveRun(config,timed);
  expect(savedGames(config)[0]).toMatchObject({last:1,best:1,pending:null});
  expect(localStorage.getItem("nova-quest:reader:v1:space-mission")).toBeNull();
});
