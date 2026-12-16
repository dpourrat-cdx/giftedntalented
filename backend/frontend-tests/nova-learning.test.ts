// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { sample } from "./nova-fixture";
import { skills } from "../../nova/v/20f8108aecf3b9aac2b23bb9773a178be2cc475edcc5b0aa7a12144c063926b9/js/core/catalog.js";
import { familyPanels } from "../../nova/v/20f8108aecf3b9aac2b23bb9773a178be2cc475edcc5b0aa7a12144c063926b9/js/views/insights.js";
import { playerStore, updatePlayer, avatars, defaultPlayer } from "../../nova/v/20f8108aecf3b9aac2b23bb9773a178be2cc475edcc5b0aa7a12144c063926b9/js/core/players.js";
import { startRun } from "../../nova/v/20f8108aecf3b9aac2b23bb9773a178be2cc475edcc5b0aa7a12144c063926b9/js/core/session.js";
import { summarize, suggestion, dayStamp } from "../../nova/v/20f8108aecf3b9aac2b23bb9773a178be2cc475edcc5b0aa7a12144c063926b9/js/core/learning.js";

const config={releaseId:"test",digest:"abc"};
const options={grade:3,mode:"quick",worldId:null,challenge:"standard",releaseId:"test",timed:false};
const bank=skills.flatMap(skill=>Array.from({length:42},(_,i)=>({...sample,skill,status:"approved",
  itemId:"nq-new-"+skill+"-"+i,familyId:skill+i})));
const first=()=>playerStore("guest");
const finished=(n=7,size=8,answered=size)=>{
  const full=size===64;
  const run=startRun({...options,...(full?{mode:"full",worldId:"space-mission",timed:true}:{})},bank);
  const answers=Array.from({length:answered},(_,i)=>({correct:i<n,choiceId:"hidden",chosen:"PRIVATE"}));
  return {...run,answers,state:answered<8||answered<size?"results":full?"ending":"results",remaining:answered<size?0:null};
};
afterEach(()=>{vi.useRealTimers();vi.restoreAllMocks();localStorage.clear();});

it("records only successful saves of finished games, once, without individual selections",()=>{
  const p=first();
  const entry=finished();
  const mid=p.saveRun(config,startRun(options,bank));
  expect(p.history()).toEqual([]);
  expect(p.saveRun(config,entry,mid)).toMatchObject({pending:null,last:7});
  p.saveRun(config,entry);
  expect(p.history()).toHaveLength(1);
  for(const value of Object.values(localStorage)){
    const stored=JSON.parse(value);
    expect(JSON.stringify(stored)).not.toMatch(/PRIVATE|hidden|explanation|choiceId|answerId|picks|"c0[1-4]"/);
  }
  expect(p.saveRun(config,finished(),mid)).toBeNull();
  expect(p.history()).toHaveLength(1);
  expect(p.history()[0]).toMatchObject({correct:7,answered:8,mode:"quick",grade:3});
  p.saveRun(config,finished(8,64,10));
  const data=summarize(p.history(),3,"standard");
  expect(data).toMatchObject({correct:15,answered:18,unanswered:54,complete:1,total:72});
  expect(data.rows.Verbal).toEqual({correct:9,answered:9});
  expect(data.rows.Math).toEqual({correct:1,answered:3});
  expect(data.rows.Logic).toEqual({correct:0,answered:1});
  expect(data.trend).toBeNull();
  expect(suggestion(p.history(),3)).toBeNull();
});

it("compares same-mode games at a single difficulty and never crosses grades",()=>{
  const p=first();
  expect(p.adaptive()).toBe(false);
  p.saveRun(config,finished(7));
  p.saveRun(config,finished(64,64));
  expect(suggestion(p.history(),3)).toBeNull();
  p.saveRun(config,finished(59,64));
  expect(suggestion(p.history(),3)).toBe("advanced");
  expect(suggestion(p.history(),4)).toBeNull();
  expect(summarize(p.history(),3,"standard").trend).toEqual({previous:64,latest:59,total:64});
  expect(summarize(p.history(),3,"standard").practice).toBe("Logic");
  p.saveRun(config,{...finished(3),challenge:"advanced"});
  expect(suggestion(p.history(),3)).toBeNull();
  p.saveRun(config,{...finished(2),challenge:"advanced"});
  expect(suggestion(p.history(),3)).toBe("standard");
  p.saveRun(config,{...finished(6),challenge:"advanced"});
  expect(suggestion(p.history(),3)).toBe("advanced");
  expect(p.setAdaptive(true)).toBe(true);
  expect(first().adaptive()).toBe(true);
  const other=playerStore(updatePlayer({nickname:"Sam",avatar:avatars[1]}).id);
  expect(other.adaptive()).toBe(false);
  expect(other.history()).toEqual([]);
  p.forgetGames();
  expect(p.history()).toEqual([]);
  expect(dayStamp(new Date(2026,0,2,0,1))).toBe("2026-01-02");
});

it("opens a same-day report on the last grade played, including after a restart",()=>{
  const save=(grade:number)=>first().saveRun(config,{...finished(),grade});
  vi.useFakeTimers().setSystemTime(new Date(2026,11,15,12));
  save(1);
  save(5);
  expect(first().history().map(r=>r.grade)).toEqual([5,1]);
  save(3);
  save(1);
  expect(first().history().map(r=>r.grade)).toEqual([1,3,5,1]);
  const entries=first().history();
  expect(new Set(entries.map(r=>r.day)).size).toBe(1);
  expect(JSON.stringify(entries)).not.toMatch(/\d{2}:\d{2}:\d{2}|\d{13}/);
});

it("bounds history by grade, skips damaged entries and tolerates unavailable storage",()=>{
  const p=first();
  for(let i=0;i<25;i++)p.saveRun(config,finished(i%9));
  expect(p.history()).toHaveLength(20);
  const key=Object.keys(localStorage).find(key=>key.includes("learning"))!;
  const list=JSON.parse(localStorage.getItem(key)!);
  localStorage.setItem(key,JSON.stringify([{...list[0],correct:88},null,{...list[0],points:[]},...list]));
  expect(p.history()).toHaveLength(20);
  localStorage.setItem(key,"null");
  expect(p.history()).toEqual([]);
  vi.spyOn(Storage.prototype,"getItem").mockImplementation(()=>{throw Error("offline");});
  expect(p.history()).toEqual([]);
  expect(p.adaptive()).toBe(false);
});

it("exhausts forty full families per skill before reuse, across reloads and interleaved practice",()=>{
  const seen=new Set();
  const quick=new Set();
  for(let i=0;i<5;i++){
    for(const mode of ["quick","full"]){
      const p=first();
      const worldId=mode==="quick"?null:"space-mission";
      const opt={...options,mode,worldId};
      const run=startRun({...opt,history:p.recent(opt)},bank,()=>.123);
      p.saveRun(config,run);
      const bucket=mode==="quick"?quick:seen;
      for(const q of run.questions){
        expect(bucket.has(q.familyId)).toBe(false);
        bucket.add(q.familyId);
      }
    }
  }
  expect(seen.size).toBe(320);
  expect(quick.size).toBe(40);
  const prior=first().recent(options);
  expect(prior.full.length).toBe(320);
  expect(prior.quick.length).toBe(40);
  first().forgetGames();
  expect(first().recent(options)).toEqual({full:[],quick:[]});
});

it.each([true,false])("refreshes the report when returning from Settings after a reset (French: %s)",fr=>{
  const store=first();
  store.saveRun(config,finished(7));
  const settings=document.createElement("div");
  const view=familyPanels(defaultPlayer,store,fr)(settings);
  document.body.replaceChildren(view);
  const find=(selector:string)=>view.querySelector(selector);
  expect(find(".family-counts").textContent).toContain("7/8");
  find(".family-settings").click();
  expect(view.contains(settings)).toBe(true);
  expect(store.forgetGames()).toBe(true);
  find(".family-report").click();
  expect(find(".family-counts")).toBeNull();
  expect(find(".skill-bars")).toBeNull();
  expect(find(".print-report").disabled).toBe(true);
  expect(find(".family-empty").textContent).toContain(fr?"Pas encore de bilan":"No results");
  expect(find(".report-grade").value).toBe("3");
});
