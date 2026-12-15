import { it, expect, describe } from "vitest";
import { skills, levels } from "../../nova/v/bf398bc0d9d85633a29384b44922d05e5bb19438aada5c601dba7bbf0205b035/js/core/catalog.js";
import { routeFor } from "../../nova/v/bf398bc0d9d85633a29384b44922d05e5bb19438aada5c601dba7bbf0205b035/js/router.js";
import { startRun, transition, result, endingIndex } from "../../nova/v/bf398bc0d9d85633a29384b44922d05e5bb19438aada5c601dba7bbf0205b035/js/core/session.js";
import { sample } from "./nova-fixture";
const grade=3;
const worlds=[{id:"space-mission",grade},{id:"egyptian-pyramid",grade}];
const rows = skills.flatMap(skill=>Array.from({length:8},(_,i)=>({...sample,skill,status:"approved",
  itemId:"nq-"+skill+"-"+i, familyId:skill+i})));
const options={mode:"quick",grade,worldId:worlds[0].id,challenge:"standard",releaseId:"testing",timed:false};
const start=(custom={},bank=rows)=>startRun({...options,...custom},bank,()=>0.33);
const step=(run,event,more={})=>transition(run,{type:event,runId:run.id,slot:run.slot,...more});
const answer=(run,correct=true)=>step(run,"answer",{choiceId:correct?"c02":"c04"});
const enter=run=>step(run,"begin");
const travel=run=>step(run,"continue");
const finish=(run,correct=true)=>{
  for(let i=0;i<run.questions.length;i++) {
    if(run.state==="intro")run=enter(run);
    run=travel(answer(run,correct));
  }
  return run;
};
describe("routing",()=>{
  it("prevents accidental grade, world and run access",()=>{
    expect(routeFor("#/grade/3",worlds)).toEqual({page:"grade",grade:3});
    expect(routeFor("#/story/space-mission",worlds).world).toBe(worlds[0]);
    expect(routeFor("#/setup/space-mission/full",worlds).mode).toBe("full");
    expect(routeFor("#/practice/3",worlds)).toEqual({page:"practice",grade:3,mode:"quick"});
    for(const link of ["#/practice/1","#/practice/03","#/practice/3/full","#/practice/3/"]){
      expect(routeFor(link,worlds)).toEqual({page:"grades",fallback:"grades"});
    }
    expect(routeFor("#/read/space-mission/8",worlds).chapter).toBe(7);
    for(const hash of ["#/play","#/results","#/grade/9","#/story/invented","#/grade/1/extra"]) {
      expect(routeFor(hash,worlds)).toMatchObject({page:"grades",fallback:"grades"});
    }
    expect(routeFor("#/play",worlds,"play").page).toBe("play");
  });
  it("rejects invalid modes and chapters without losing a valid world",()=>{
    expect(routeFor("",worlds)).toEqual({page:"grades"});
    expect(routeFor("#/grades",worlds)).toEqual({page:"grades"});
    for(const hash of ["#/read/space-mission/9","#/setup/space-mission/reader","#/read/space-mission/1/2"]) {
      expect(routeFor(hash,worlds)).toEqual({page:"story",world:worlds[0],fallback:"story/space-mission"});
    }
    expect(routeFor("#/grade/3/extra",worlds)).toEqual({page:"grade",grade:3,fallback:"grade/3"});
  });
});

describe("guest selection",()=>{
  it("takes one per skill without mutation or borrowing from another challenge",()=>{
    const run=start();
    expect(run.questions.map(q=>q.skill)).toEqual(skills);
    expect(run.questions[0].choices).not.toEqual(sample.choices);
    expect(rows[0].choices).toEqual(sample.choices);
    expect(run.timed).toBe(false);
    expect(Object.keys(levels)).toEqual(["standard","advanced","gifted-challenge"]);
    for(const params of [{mode:"reader"},{mode:"quick",timed:true},{mode:"fake"},{challenge:"advanced"},{grade:2},
      {worldId:"dinosaur-island"},{worldId:"forged"},{worldId:"constructor"},{mode:"full",timed:"false"}]) {
      expect(()=>start(params)).toThrow();
    }
  });
  it("rejects depleted pools, repeated families, retired items and bad revisions",()=>{
    expect(()=>start({mode:"full"},rows.slice(1))).toThrow(/Verbal/);
    for(const patch of [{familyId: rows[0].familyId},{status:"held"},{status:"draft"},{status:"retired"},{revision:0}]) {
      expect(()=>start({mode:"full"},rows.map((q,i)=>i===1?{...q,...patch}:q))).toThrow();
    }
  });
  it("places unseen families first and does not select the same family twice",()=>{
    const run=start({seen:rows.filter(q=>!q.itemId.endsWith("-7")).map(q=>q.familyId)});
    expect(run.questions.every(q=>q.itemId.endsWith("-7"))).toBe(true);
    const full=start({mode:"full"});
    expect(new Set(full.questions.map(q=>q.familyId)).size).toBe(64);
    expect(full.questions[8].skill).toBe("Math");
    expect(full.id).not.toBe(run.id);
  });
});

describe("safe session transitions",()=>{
  it("practices without a world, chapter event, timer or finale",()=>{
    const direct=start({worldId:null});
    expect(direct.worldId).toBeNull();
    expect(()=>start({worldId:null,mode:"full"})).toThrow();
    expect(()=>start({worldId:null,grade:8})).toThrow();
    let run=direct;
    for(let i=0;i<8;i++){
      expect(run).toMatchObject({state:"question",slot:i});
      expect(enter(run)).toBe(run);
      expect(travel(run)).toBe(run);
      run=answer(run,i%2===0);
      expect(run.state).toBe("feedback");
      run=travel(run);
    }
    expect(run.state).toBe("results");
    expect(result(run)).toMatchObject({correct:4,answered:8,unanswered:0});
    expect(endingIndex(run)).toBeNull();
  });
  it("selects a Full ending from final points using Classic's rounded bands, never mid-run",()=>{
    for(let points=0;points<=64;points++){
      let state=start({mode:"full"});
      for(let i=0;i<64;i++){
        if(i%8===0){
          expect(state.state).toBe("intro");
          state=enter(state);
        }
        expect(state.state).toBe("question");
        if(i===63)expect(endingIndex(state)).toBeNull();
        state=travel(answer(state,i<points));
      }
      const expected=points<39?0:points<48?1:points<55?2:points<61?3:4;
      expect(state.state).toBe("ending");
      expect(endingIndex(state)).toBe(expected);
      expect(endingIndex(travel(state))).toBe(expected);
      expect(result(state).correct).toBe(points);
    }
  });
  it("keeps the map optional and preserves the exact feedback and next chapter",()=>{
    for(const mode of ["quick","full"]){
      let run=start({mode});
      for(let i=0;i<run.questions.length;i++){
        if(run.state==="intro")run=enter(run);
        expect(step(run,"map")).toBe(run);
        const feedback=answer(run,false);
        const map=step(feedback,"map");
        if(mode==="full"&&i%8===7){
          expect(map.state).toBe("chapter");
          expect(step(map,"return")).toEqual(feedback);
          expect(answer(map)).toBe(map);
          expect(travel(map)).toEqual(travel(feedback));
        }else expect(map).toBe(feedback);
        run=travel(feedback);
      }
    }
  });
  it("locks a response, ignores stale events and does not advance on an extra answer",()=>{
    const intro=start({mode:"full"});
    expect(answer(intro)).toBe(intro);
    const run=enter(intro);
    expect(transition(run,{type:"answer",runId:"old",slot:0,choiceId:"c02"})).toBe(run);
    expect(step(run,"answer",{choiceId:"c02",slot:1})).toBe(run);
    expect(step(run,"answer",{choiceId:"c05"})).toBe(run);
    const feedback=answer(run,false);
    expect(feedback.answers[0]).toMatchObject({correct:false,chosen:"6",solution:"4",explanation:sample.explanation});
    expect(answer(feedback)).toBe(feedback);
    const arrived=travel(feedback);
    expect(arrived).toMatchObject({state:"question",slot:1});
    expect(travel(arrived)).toBe(arrived);
    expect(step(arrived,"continue",{slot:0})).toBe(arrived);
    expect(run.answers).toHaveLength(0);
    expect(result(feedback).correct).toBe(0);
  });
  it.each(["quick","full"])("finishes %s with all hits or misses",mode=>{
    for (const correct of [true,false]){
      const run=finish(start({mode}),correct);
      const total=mode==="quick"?8:64;
      expect(run.state).toBe(mode==="full"?"ending":"results");
      expect(result(run)).toMatchObject({correct:correct?total:0,total,answered:total,unanswered:0});
      expect(result(run).bySkill.Verbal.answered).toBe(total/8);
      expect(travel(run).state).toBe("results");
      expect(answer(run)).toBe(run);
    }
  });
  it("only charges active timed Full question time, with exact expiry once",()=>{
    const intro=start({mode:"full",timed:true});
    const tick=(run,ms)=>step(run,"tick",{ms});
    expect(tick(intro,90000)).toBe(intro);
    const run=enter(intro);
    expect(tick(run,-100)).toBe(run);
    const feedback=answer(tick(run,1000));
    expect(tick(feedback,5000)).toBe(feedback);
    const next=travel(feedback);
    const almost=tick(next,1918999);
    expect(almost.remaining).toBe(1);
    const ended=tick(almost,1);
    expect(result(ended)).toMatchObject({correct:1,total:64,unanswered:63});
    expect(endingIndex(ended)).toBe(0);
    expect(answer(ended)).toBe(ended);
    expect(tick(ended,999)).toBe(ended);
    expect(tick(enter(start()),999)).toMatchObject({state:"question",remaining:null});
  });
});
