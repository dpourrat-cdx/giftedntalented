// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createHash, webcrypto } from "node:crypto";
import { bank, bodies, config } from "./helpers/nova-banks";
import { validateRelease } from "../../nova/v/73348a8005a5553d4ab24c92bac570a99a004fa92ae0695b875c9fbab0cbd8af/js/release.js";
import { loadBank } from "../../nova/v/73348a8005a5553d4ab24c92bac570a99a004fa92ae0695b875c9fbab0cbd8af/js/core/bank.js";
import { skills, forGrades, levels } from "../../nova/v/73348a8005a5553d4ab24c92bac570a99a004fa92ae0695b875c9fbab0cbd8af/js/core/catalog.js";
import { learningStore } from "../../nova/v/73348a8005a5553d4ab24c92bac570a99a004fa92ae0695b875c9fbab0cbd8af/js/core/learning.js";
import { savedGames, saveRun, restoreRun } from "../../nova/v/73348a8005a5553d4ab24c92bac570a99a004fa92ae0695b875c9fbab0cbd8af/js/core/progress.js";
import { startRun, transition } from "../../nova/v/73348a8005a5553d4ab24c92bac570a99a004fa92ae0695b875c9fbab0cbd8af/js/core/session.js";

const root="https://example.test/giftedntalented/nova/";
const selection={grade:1,challenge:"standard"};
const key="1/standard";
const sha=(s:string)=>createHash("sha256").update(s).digest("hex");
const old={releaseId:"family-2026-12",digest:"fb04676ff0ac7e838eae08ed16c3f25ffa7bab1eef89c4cf597804df38bede1a"};
const legacy=bank.questions.filter(q=>q.itemId.startsWith("nq-g")).map(({fr,...q})=>q);
const gate={...config,...validateRelease(config,true)};

function server(manifest=config,body?:string){
  const requests=vi.fn(async(url:URL,init:RequestInit)=>{
    expect(init.cache).toBe("no-store");
    const path=url.href.slice(root.length);
    const payload=path==="data/catalog.json"?JSON.stringify(manifest):body??bodies.get(path.slice(5));
    return new Response(payload,{status:payload?200:404});
  });
  vi.stubGlobal("fetch",requests);
  return requests;
}

beforeEach(()=>vi.stubGlobal("crypto",webcrypto));
afterEach(()=>{
  localStorage.clear();
  vi.unstubAllGlobals();
});

describe("Nova practice partitions",()=>{
  it("loads only the requested grade and level, with 42 entries in each skill",async()=>{
    const reordered=Object.fromEntries(Object.entries(config.parts).reverse());
    const requests=server({...config,parts:reordered});
    const signal=new AbortController().signal;
    for(const grade of config.grades)for(const challenge of Object.keys(levels)){
      requests.mockClear();
      const rows=await loadBank(config,signal,root,{grade,challenge});
      expect(requests.mock.calls.map(([url])=>url.href)).toEqual([
        root+"data/catalog.json",root+"data/"+config.parts[grade+"/"+challenge]+".json",
      ]);
      expect(requests.mock.calls.every(([,options])=>options.signal===signal)).toBe(true);
      expect(rows).toHaveLength(336);
      expect(rows.every(q=>q.grade===grade && q.challenge===challenge)).toBe(true);
      for(const skill of skills)expect(rows.filter(q=>q.skill===skill)).toHaveLength(42);
    }
  });
  it("blocks a withdrawn catalog or a changed map before requesting a bank",async()=>{
    const parts={...config.parts,[key]:config.parts["2/standard"]};
    for(const patch of [{releaseId:"withdrawn"},{parts},{parts:undefined},{assetId:"stale"}]){
      const changed={...config,...patch};
      const requests=server(changed);
      await expect(loadBank(config,undefined,root,selection)).rejects.toThrow(/Catalog changed|Changed partition/);
      expect(requests).toHaveBeenCalledTimes(1);
    }
    server({...config,parts});
    await expect(loadBank({...config,parts},undefined,root,selection)).rejects.toThrow("Invalid partition map");
  });
  it("refuses a missing cell, damaged bytes or a valid file for a different grade",async()=>{
    const requests=server();
    await expect(loadBank(config,undefined,root,{...selection,grade:6})).rejects.toThrow("Missing partition");
    expect(requests).toHaveBeenCalledTimes(1);
    server(config,bodies.get(config.parts[key]+".json")+" ");
    await expect(loadBank(config,undefined,root,selection)).rejects.toThrow("Stale bank");
    const parts={...config.parts,[key]:config.parts["2/standard"]};
    const forged={...config,parts,digest:sha(JSON.stringify(parts,Object.keys(parts).sort()))};
    expect(()=>validateRelease(forged,true)).toThrow();
    server(forged);
    await expect(loadBank(forged,undefined,root,selection)).rejects.toThrow("Wrong partition");
  });
  it("rotates all five stories and two more practices without repeating a family",()=>{
    const store=learningStore("",()=>true);
    for(const grade of config.grades)for(const challenge of Object.keys(levels)){
      const rows=bank.questions.filter(q=>q.grade===grade && q.challenge===challenge);
      const used=[];
      for(const worldId of [...forGrades([grade],true),null,null]){
        const prefs={mode:worldId?"full":"quick",grade,challenge,worldId,timed:false,releaseId:config.releaseId};
        const run=startRun({...prefs,history:store.recent(prefs)},rows,()=>0.5);
        store.note(run,true);
        used.push(...run.questions.map(q=>q.familyId));
      }
      expect(used).toHaveLength(336);
      expect(new Set(used).size).toBe(336);
    }
  });
});

describe("Continuation of original guest games",()=>{
  it("preserves all 960 original English rows, including keys, choice IDs and explanations",()=>{
    // Independent v32 bank fingerprint, sorted by item ID to ignore file partition order.
    const sorted=legacy.toSorted((a,b)=>a.itemId<b.itemId?-1:1);
    expect(sorted).toHaveLength(960);
    expect(sha(JSON.stringify(sorted))).toBe("7a9a9ebd08b50382e72949753ad2bc88dd1cf58ea5f3a4d3e88f0c5264a25356");
  });
  it("resumes a timed game with a fresh score without transferring it to a sibling",()=>{
    let run=startRun({...selection,releaseId:old.releaseId,mode:"full",timed:true,worldId:forGrades([1],true)[0]},legacy);
    const step=(type:string,choiceId?:string)=>transition(run,{type,choiceId,slot:run.slot,runId:run.id});
    run=step("begin");
    run=step("answer",run.questions[0].answerId);
    const record=saveRun(old,run);
    expect(record).not.toBeNull();
    expect(saveRun(old,run,undefined,"sibling:")).not.toBeNull();
    expect(savedGames(gate,"sibling:")).toEqual([]);
    const [game]=savedGames(gate);
    expect(game.releaseId).toBe(config.releaseId);
    expect(game.digest).toBe(old.digest);
    game.pending.correct=0;
    const restored=restoreRun(game,bank.questions);
    expect(restored.answers[0].correct).toBe(true);
    expect(restored.remaining).toBe(run.remaining);
    expect(restored.state).toBe("feedback");
    expect(restored.questions.map(q=>q.itemId)).toEqual(run.questions.map(q=>q.itemId));
    expect(saveRun(gate,restored,game)?.digest).toBe(config.digest);
  });
  it("does not resume arbitrary releases, unrelated grades, or unrecognized destinations",()=>{
    const game={...old,grade:1,pending:{order:[[legacy.find(q=>q.grade===1).itemId]]}};
    expect(gate.canMigrate(game,config.digest)).toBe(true);
    for(const patch of [{...old,digest:"unknown"},{releaseId:"other"},{grade:2},{pending:null},{pending:{order:[]}}]){
      expect(gate.canMigrate({...game,...patch},config.digest)).toBe(false);
    }
    expect(gate.canMigrate(game,"other")).toBe(false);
  });
});
