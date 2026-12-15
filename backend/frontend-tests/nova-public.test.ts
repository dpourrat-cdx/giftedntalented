import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { cpSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { JSDOM } from "jsdom";
import { validateRelease } from "../../nova/v/2bd215d05ad12e61297611820a00f59b9ae2dd575c74ac8457c6f324ee736b7e/js/release.js";
import { startRun, result, transition, endingIndex } from "../../nova/v/2bd215d05ad12e61297611820a00f59b9ae2dd575c74ac8457c6f324ee736b7e/js/core/session.js";
import { forGrades, levels, skills, prerequisites } from "../../nova/v/2bd215d05ad12e61297611820a00f59b9ae2dd575c74ac8457c6f324ee736b7e/js/core/catalog.js";
import { evaluateChoice } from "../../nova/v/2bd215d05ad12e61297611820a00f59b9ae2dd575c74ac8457c6f324ee736b7e/js/core/score.js";

const root=resolve(import.meta.dirname,"../..");
const load=(name:string)=>readFileSync(resolve(root,name),"utf8");
const read=(name:string)=>JSON.parse(load(name));
const sha=(data:Buffer|string)=>createHash("sha256").update(data).digest("hex");
const settings=read("nova/data/catalog.json");
const prefix="nova/v/"+settings.assetId+"/";
const bank=read("nova/data/"+settings.digest+".json");
const worlds=read(prefix+"data/worlds.json");
const grades=[1,2,3,4,5];

describe("Nova Quest public build",()=>{
  it("starts at the guest game from both entry points, with a single version and no external sources",()=>{
    expect(settings).toEqual({releaseId:"family-2026-12",grades,digest:"fb04676ff0ac7e838eae08ed16c3f25ffa7bab1eef89c4cf597804df38bede1a",
      assetId:"2bd215d05ad12e61297611820a00f59b9ae2dd575c74ac8457c6f324ee736b7e",readingHash:expect.stringMatching(/^[0-9a-f]{64}$/),rehearsal:false});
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
    expect(readdirSync(resolve(root,"nova/data")).sort()).toEqual(["catalog.json",settings.digest+".json"].sort());
    expect(sha(load("nova/data/"+settings.digest+".json"))).toBe(settings.digest);
    expect(bank.releaseId).toBe(settings.releaseId);
  });
  it("rejects development releases and does not package the optional voice player",()=>{
    expect(validateRelease(settings,true)).toEqual({saveGames:true});
    expect(validateRelease(Object.fromEntries(Object.entries(settings).reverse()),true)).toEqual({saveGames:true});
    const {assetId,...withoutAsset}=settings;
    expect(()=>validateRelease({...withoutAsset,unexpected:assetId},true)).toThrow();
    expect(()=>validateRelease(settings,false)).toThrow();
    for(const change of [{rehearsal:true},{releaseId:"reader-pilot"},{digest:"0".repeat(64)},
      {readingHash:null},{allStories:true},{grades:[1,2,3]}]){
      expect(()=>validateRelease({...settings,...change},true)).toThrow();
    }
    const paths=readdirSync(resolve(root,prefix+"js"),{recursive:true,encoding:"utf8"});
    expect(paths).not.toContain("narration.js");
    for(const file of paths.filter(name=>name.endsWith(".js"))){
      const source=load(prefix+"js/"+file);
      // Safari 15 rejects the whole module graph at parse time on either lookbehind.
      expect(source,file).not.toContain("(?<!");
      expect(source,file).not.toContain("(?<=");
      expect(source,file).not.toMatch(/features\.(voice|preview)|private preview|aperçu privé/);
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
    expect(Object.keys(files)).toHaveLength(779);
    expect(sha(JSON.stringify(files,Object.keys(files).sort()))).toBe("5d31514dceb210a32905775cb48af46126f3d718d92ca842b78d42350de054f2");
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
    expect(bank.questions).toHaveLength(960);
    expect(new Set(bank.questions.map(q=>q.familyId)).size).toBe(960);
    for(const q of bank.questions){
      expect(["author","status","verification","distractorReasons","reviewer"].some(k=>Object.hasOwn(q,k))).toBe(false);
      expect(new Set(q.choices.map(c=>c.text)).size).toBe(4);
      expect(q.choices.filter(c=>evaluateChoice(q,c.id).correct)).toHaveLength(1);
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
