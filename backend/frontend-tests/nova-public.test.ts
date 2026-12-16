import { describe, expect, it } from "vitest";
import { bank,bodies } from "./helpers/nova-banks";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { cpSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { JSDOM } from "jsdom";
import { validateRelease } from "../../nova/v/73348a8005a5553d4ab24c92bac570a99a004fa92ae0695b875c9fbab0cbd8af/js/release.js";
import { startRun, result, transition, endingIndex } from "../../nova/v/73348a8005a5553d4ab24c92bac570a99a004fa92ae0695b875c9fbab0cbd8af/js/core/session.js";
import { forGrades, levels, skills, prerequisites } from "../../nova/v/73348a8005a5553d4ab24c92bac570a99a004fa92ae0695b875c9fbab0cbd8af/js/core/catalog.js";
import { evaluateChoice } from "../../nova/v/73348a8005a5553d4ab24c92bac570a99a004fa92ae0695b875c9fbab0cbd8af/js/core/score.js";

const root=resolve(import.meta.dirname,"../..");
const load=(name:string)=>readFileSync(resolve(root,name),"utf8");
const read=(name:string)=>JSON.parse(load(name));
const sha=(data:Buffer|string)=>createHash("sha256").update(data).digest("hex");
const settings=read("nova/data/catalog.json");
const prefix="nova/v/"+settings.assetId+"/";
const worlds=read(prefix+"data/worlds.json");
const grades=[1,2,3,4,5];

describe("Nova Quest public build",()=>{
  it("starts at the guest game from both entry points, with a single version and no external sources",()=>{
    expect(settings).toEqual({releaseId:"practice-2026-12-v2",grades,digest:"cdf034dba2d7225fd35f80aa7426ac0b5c0d6e67e80b8c729ef2b986908aa36d",parts:expect.any(Object),
      assetId:"73348a8005a5553d4ab24c92bac570a99a004fa92ae0695b875c9fbab0cbd8af",readingHash:expect.stringMatching(/^[0-9a-f]{64}$/),rehearsal:false});
    for(const path of ["index.html","nova/index.html"]){
      const html=load(path);
      const {document}=new JSDOM(html).window;
      expect(document.title).toBe("Nova Quest");
      expect(document.documentElement.getAttribute("data-nova-mount")).toBe(path==="index.html"?"nova":null);
      expect(document.querySelectorAll("main,header,dialog")).toHaveLength(3);
      expect(document.querySelectorAll("form,input,iframe")).toHaveLength(0);
      expect(document.querySelectorAll("script")).toHaveLength(1);
      expect(document.querySelector("script")?.getAttribute("src")).toMatch(/\/js\/main\.js$/);
      for(const node of document.querySelectorAll("link[href],script[src]")){
        const name=node.getAttribute("href")??node.getAttribute("src")!;
        const target=(path==="index.html"?"":"nova/")+name;
        expect(target.startsWith(prefix)).toBe(true);
        expect(statSync(resolve(root,target)).isFile()).toBe(true);
      }
      expect(html).toContain("connect-src 'self'");
      expect(html).not.toMatch(/password|adult|local-code|scoreboard|question-bank|app\.js|api\/v1/i);
    }
    expect(load("404.html")).toContain('href="/giftedntalented/"');
    expect(readdirSync(resolve(root,"nova/v"))).toEqual([settings.assetId]);
    expect(bodies.size).toBe(15);
    expect(readdirSync(resolve(root,"nova/data")).sort()).toEqual(["catalog.json",...bodies.keys()].sort());
    expect(sha(JSON.stringify(settings.parts,Object.keys(settings.parts).sort()))).toBe(settings.digest);
    for(const g of grades)for(const level of Object.keys(levels)){
      const hash=settings.parts[g+"/"+level];
      const body=bodies.get(hash+".json")!;
      expect(sha(body)).toBe(hash);
      const part=JSON.parse(body);
      expect(part.releaseId).toBe(settings.releaseId);
      expect(part.questions).toHaveLength(336);
      expect(part.questions.every(q=>q.grade===g && q.challenge===level)).toBe(true);
      for(const skill of skills)expect(part.questions.filter(q=>q.skill===skill)).toHaveLength(42);
    }
  });
  it("rejects development releases and packages only device speech",()=>{
    const features={saveGames:true,bilingual:true,profiles:true,voice:expect.any(Object),canMigrate:expect.any(Function)};
    expect(validateRelease(settings,true)).toEqual(features);
    expect(validateRelease(Object.fromEntries(Object.entries(settings).reverse()),true)).toEqual(features);
    const {assetId,...withoutAsset}=settings;
    expect(()=>validateRelease({...withoutAsset,unexpected:assetId},true)).toThrow();
    expect(()=>validateRelease(settings,false)).toThrow();
    for(const change of [{rehearsal:true},{releaseId:"reader-pilot"},{digest:"0".repeat(64)},
      {readingHash:null},{parts:undefined},{parts:[]},{parts:{...settings.parts,"3/standard":settings.parts["3/advanced"]}},
      {parts:{...settings.parts,unknown:"x"}},{allStories:true},{grades:[1,2,3]}]){
      expect(()=>validateRelease({...settings,...change},true)).toThrow();
    }
    const paths=readdirSync(resolve(root,prefix+"js"),{recursive:true,encoding:"utf8"});
    expect(paths).not.toContain("narration.js");
    expect(paths).toContain("device.js");
    expect(load(prefix+"js/device.js")).toContain("localService===true");
    for(const file of paths.filter(name=>name.endsWith(".js"))){
      const source=load(prefix+"js/"+file);
      // Safari 15 rejects the whole module graph at parse time on either lookbehind.
      expect(source,file).not.toContain("(?<!");
      expect(source,file).not.toContain("(?<=");
      expect(source,file).not.toMatch(/features\.preview|@local|@device|private preview|aperçu privé/);
      expect(source).not.toMatch(/\/adult\/|local-rehearsal|reader-pilot|grade3-pilot|Read aloud/);
    }
  });
  it("has exactly the tested game bytes, with the private tools excluded from Pages",()=>{
    const files:Record<string,string>={};
    function inspect(relative:string){
      const file=resolve(root,relative);
      if(statSync(file).isDirectory()){
        for(const name of readdirSync(file))inspect(relative+"/"+name);
      }else files[relative]=sha(readFileSync(file));
    }
    for(const entry of ["index.html","404.html","nova"])inspect(entry);
    expect(Object.keys(files)).toHaveLength(799);
    expect(sha(JSON.stringify(files,Object.keys(files).sort()))).toBe("2690fc9d366a021ee6c9f0d3ca28f6180bb50dd2655091f06fecea517df931fc");
    for(const key of ["backend","docs","scripts","supabase","privacy.html","app.js","question-bank.js"])
      expect(load("_config.yml")).toContain("  - "+key+"\n");
  });
  it("builds a standalone Render site and changes only the recovery links",()=>{
    const temp=mkdtempSync(resolve(tmpdir(),"nova-render-"));
    const output=resolve(temp,"render-static");
    const script="scripts/render-static-build.mjs";
    try{
      for(const path of ["index.html","404.html","nova",script]){
        cpSync(resolve(root,path),resolve(temp,path),{recursive:true});
      }
      execFileSync(process.execPath,[script],{cwd:temp});
      expect(readdirSync(output).sort()).toEqual(["404.html","index.html","nova"]);
      expect(readFileSync(resolve(output,"404.html"),"utf8")).toBe(load("404.html").replaceAll("/giftedntalented/","/"));
      for(const path of ["index.html","nova/index.html","nova/data/catalog.json",prefix+"js/main.js"]){
        expect(readFileSync(resolve(output,path),"utf8")).toBe(load(path));
      }
      expect(readFileSync(resolve(output,"404.html"),"utf8")).not.toContain("/giftedntalented/");
      writeFileSync(resolve(temp,"nova/.DS_Store"),"unreviewed");
      expect(()=>execFileSync(process.execPath,[script],{cwd:temp,stdio:"pipe"})).toThrow(/content changed/);
      expect(readFileSync(resolve(output,"index.html"),"utf8")).toBe(load("index.html"));
    }finally{rmSync(temp,{recursive:true,force:true});}
  },30000);
  it("offers exactly 25 bilingual stories with eight chapters, default endings and five earned endings",()=>{
    expect(worlds.map(w=>w.id)).toEqual(forGrades(grades,true));
    for(const grade of grades){
      const shelf=worlds.filter(w=>w.grade===grade);
      expect(shelf).toHaveLength(5);
      for(const [i,w] of shelf.entries()){
        expect(prerequisites(w.id)).toEqual(i<2?[]:shelf.slice(0,i).map(item=>item.id));
        const story=read(prefix+"worlds/"+w.id+"/story.json");
        for(const edition of [story,story.fr]){
          expect(edition.chapters).toHaveLength(8);
          const french=edition===story.fr;
          const words=(s:string)=>s.trim().split(/\s+/).filter(t=>!french||/\p{L}|\d/u.test(t)).length;
          const passages=edition.chapters.map(c=>c.readerText);
          expect(new Set(passages).size).toBe(8);
          for(const [index,c] of edition.chapters.entries()){
            expect(c.readerText.length).toBeGreaterThan(c.text.length);
            expect(c.readerText.split("\n\n").length).toBeGreaterThanOrEqual(french?3:2);
            if(french){
              expect(c.readerText.startsWith(c.text+"\n\n")).toBe(true);
              expect(c.readerText).not.toEqual(story.chapters[index].readerText);
            }
          }
          const pace=[0,60,77,92,106,120][grade];
          expect(edition.finales).toHaveLength(5);
          for(const end of edition.finales){
            expect(words(end.after)).toBeGreaterThanOrEqual(20);
            const minutes=words([...passages,end.text,end.after].join(" "))/pace;
            expect(minutes).toBeGreaterThanOrEqual(8.75);
            expect(minutes).toBeLessThanOrEqual(11.25);
          }
          expect(new Set(edition.finales.map(f=>f.heading)).size).toBe(5);
          expect(edition.ending.text.length).toBeGreaterThan(0);
        }
      }
    }
  });
  it("selects every cell and covers eight skills at each level without authoring data",()=>{
    expect(bank.questions).toHaveLength(5040);
    expect(new Set(bank.questions.map(q=>q.familyId)).size).toBe(5040);
    for(const q of bank.questions){
      expect(["author","status","verification","distractorReasons","reviewer"].some(k=>Object.hasOwn(q,k))).toBe(false);
      expect(new Set(q.choices.map(c=>c.text)).size).toBe(4);
      expect(q.choices.filter(c=>evaluateChoice(q,c.id).correct)).toHaveLength(1);
      expect(Object.keys(q.fr).sort()).toEqual(["choices","explanation","prompt","stimulus"]);
      expect(new Set(Object.values(q.fr.choices)).size).toBe(4);
      expect(q.choices.every(c=>q.fr.choices[c.id]?.trim())).toBe(true);
      expect(q.fr.prompt.trim()).not.toBe("");
      expect(q.fr.explanation.trim()).not.toBe("");
      expect(q.fr.stimulus===null).toBe(q.stimulus===null);
    }
    for(const grade of grades)for(const challenge of Object.keys(levels)){
      const options={grade,challenge,releaseId:bank.releaseId,timed:false};
      const practice=startRun({...options,worldId:null,mode:"quick"},bank.questions);
      expect(practice.questions.map(q=>q.skill)).toEqual(skills);
      for(const worldId of forGrades([grade],true)){
        let run=startRun({...options,worldId,mode:"full"},bank.questions);
        expect(run.questions).toHaveLength(64);
        for(const skill of skills)expect(run.questions.filter(q=>q.skill===skill)).toHaveLength(8);
        const step=(type:string,choiceId?:string)=>{run=transition(run,{type,choiceId,slot:run.slot,runId:run.id});};
        for(const q of run.questions){
          if(run.state==="intro")step("begin");
          step("answer",q.answerId);
          step("continue");
        }
        expect(run.state).toBe("ending");
        expect(result(run).correct).toBe(64);
        expect(endingIndex(run)).toBe(4);
      }
    }
  });
});
