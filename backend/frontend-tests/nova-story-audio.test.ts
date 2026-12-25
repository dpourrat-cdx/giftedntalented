// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { recorded as voice } from "@delivered/js/device.js";
import { spread } from "@delivered/js/views/play.js";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import world from "@delivered/worlds/space-mission/story.json";

const root=resolve(import.meta.dirname,"../../nova");
const dir=resolve(root,"v",JSON.parse(readFileSync(resolve(root,"data/catalog.json"),"utf8")).assetId);
class Clip {
  play=vi.fn().mockResolvedValue(undefined);
  pause=vi.fn();
  removeAttribute=vi.fn();
  onerror?:()=>void;
  onended?:()=>void;
  constructor(public src:string){clips.push(this);}
}
let clips:Clip[];
const mount=(box:HTMLElement)=>{
  document.body.replaceChildren(box);
  return (label="Read page aloud")=>box.querySelector<HTMLButtonElement>('button[aria-label="'+label+'"]')!.click();
};
beforeEach(()=>{
  clips=[];
  vi.stubGlobal("Audio",Clip);
});
afterEach(()=>{
  voice.stopNarration();
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});
it.each([
  ["en","audio","Read page aloud"],
  ["fr","audio/fr","Écouter la page"],
  ["es","audio/es","Escuchar la página"],
])("binds every %s track to the right world, chapter, edition and ending",(lang,folder,label)=>{
  const worlds=JSON.parse(readFileSync(resolve(dir,"data/worlds.json"),"utf8"));
  expect(worlds).toHaveLength(25);
  for(const {id} of worlds){
    const path=resolve(dir,"worlds",id);
    const original=JSON.parse(readFileSync(resolve(path,"story.json"),"utf8"));
    const story=lang==="en"?original:{...original,...original[lang],lang,recordingLocale:lang};
    const expected:string[]=[];
    const check=(view:HTMLElement,name:string)=>{
      const length=clips.length;
      const click=mount(view);
      expect(clips).toHaveLength(length);
      click(label);
      expect(clips).toHaveLength(length+1);
      expect(clips.at(-1)!.src.endsWith("/worlds/"+id+"/"+folder+"/"+name+".mp3")).toBe(true);
      expected.push(name+".mp3");
      voice.stopNarration();
    };
    for(let i=0;i<8;i++){
      check(voice.narration(story,story.chapters[i]),"a"+i);
      check(voice.closing(story,i),"c"+i);
      check(voice.pageControls(story,story.chapters[i].readerText),"r"+i);
    }
    for(let i=0;i<5;i++){
      const f=story.finales[i];
      check(voice.narration(story,f),"f"+i);
      check(voice.pageControls(story,f.text+"\n\n"+f.after),"book-f"+i);
    }
    check(voice.pageControls(story,story.ending.text),"E");
    if(lang==="en")expected.push("fr","es");
    expect(readdirSync(resolve(path,folder)).sort()).toEqual(expected.sort());
  }
},15000);

it("ends every Spanish passage with a complete sentence, including Glassback Whale chapter eight",()=>{
  const worlds=JSON.parse(readFileSync(resolve(dir,"data/worlds.json"),"utf8"));
  for(const {id} of worlds){
    const {es}=JSON.parse(readFileSync(resolve(dir,"worlds",id,"story.json"),"utf8"));
    const check=(text:string)=>expect(text.trimEnd(),id).toMatch(/[.!?…»]$/u);
    for(const chapter of es.chapters){
      check(chapter.text);
      check(chapter.readerText);
      check(chapter.close);
    }
    for(const finale of es.finales){
      check(finale.text);
      check(finale.after);
    }
    check(es.ending.text);
  }
});

it("does not preload, duplicate, or keep playing a detached clip",async()=>{
  const click=mount(spread(world,0,{voice,next:vi.fn()}));
  expect(clips).toHaveLength(0);
  expect(document.querySelectorAll(".listen")).toHaveLength(1);
  click();
  const first=clips[0];
  const late=first.onerror!;
  click("Pause reading");
  expect(first.pause).toHaveBeenCalledOnce();
  click("Resume reading");
  expect(first.play).toHaveBeenCalledTimes(2);
  click("Replay reading");
  expect(first.removeAttribute).toHaveBeenCalledWith("src");
  late();
  expect(clips).toHaveLength(2);
  click("Stop reading");
  expect(clips[1].pause).toHaveBeenCalledOnce();
  click();
  clips[2].onended!();
  click();
  clips[3].onerror!();
  expect(document.body.textContent).toContain("Reading unavailable.");
  expect(document.querySelector<HTMLButtonElement>(".primary")!.disabled).toBe(false);
});

it("falls back to local French only, never English or a remote voice",()=>{
  const speak=vi.fn();
  const local={lang:"fr-FR",localService:true};
  const voices=[{lang:"fr-CA",localService:false},{lang:"en-US",localService:true},local];
  vi.stubGlobal("speechSynthesis",{getVoices:()=>voices,speak,cancel:vi.fn()});
  vi.stubGlobal("SpeechSynthesisUtterance",class {constructor(public text:string){}});
  const fr={...world,...world.fr,lang:"fr",recordingLocale:"fr"};
  const click=mount(voice.narration(fr,fr.chapters[0]));
  click("Écouter la page");
  expect(speak).not.toHaveBeenCalled();
  clips[0].onerror!();
  expect(speak.mock.calls[0][0]).toMatchObject({text:fr.chapters[0].text,lang:"fr-FR",voice:local});
  click("Arrêter la lecture");
  voices.pop();
  click("Écouter la page");
  clips[1].onerror!();
  expect(speak).toHaveBeenCalledOnce();
  expect(document.body.textContent).toContain("Lecture indisponible.");
  expect(voice.pageControls(fr,world.chapters[0].readerText).hidden).toBe(true);
  for(const lang of ["en","es"]){
    expect(voice.narration({...fr,lang},fr.chapters[0])).toBeNull();
  }
});

it("only falls back to on-device Spanish for the exact passage, including after a replay",()=>{
  const speak=vi.fn(),cancel=vi.fn();
  const local={lang:"es-MX",localService:true};
  const voices=[{lang:"es-ES",localService:false},{lang:"fr-FR",localService:true},local];
  vi.stubGlobal("speechSynthesis",{getVoices:()=>voices,speak,cancel});
  vi.stubGlobal("SpeechSynthesisUtterance",class {constructor(public text:string){}});
  const es={...world,...world.es,lang:"es",recordingLocale:"es"};
  const click=mount(voice.closing(es,1));
  click("Escuchar la página");
  const late=clips[0].onerror!;
  click("Volver a empezar la lectura");
  late();
  expect(speak).not.toHaveBeenCalled();
  clips[1].onerror!();
  expect(speak.mock.calls[0][0]).toMatchObject({text:es.chapters[1].close,lang:"es-MX",voice:local});
  click("Detener la lectura");
  expect(cancel).toHaveBeenCalledOnce();
  voices.pop();
  click("Escuchar la página");
  clips[2].onerror!();
  expect(speak).toHaveBeenCalledOnce();
  expect(document.body.textContent).toContain("Lectura no disponible.");
  expect(voice.pageControls(es,world.chapters[0].readerText).hidden).toBe(true);
  for(const lang of ["en","fr"]){
    expect(voice.narration({...es,lang},es.chapters[0])).toBeNull();
  }
  for(const lang of ["de","../es","constructor"]){
    expect(voice.narration({...es,lang,recordingLocale:lang},es.chapters[0])).toBeNull();
  }
});

it("releases a French clip when the English version starts and ignores late failures",()=>{
  const fr={...world,...world.fr,lang:"fr",recordingLocale:"fr"};
  mount(voice.closing(fr,3))("Écouter la page");
  const late=clips[0].onerror!;
  mount(voice.closing(world,3))();
  late();
  expect(clips[0].src).toMatch(/\/audio\/fr\/c3\.mp3$/);
  expect(clips[1].src).toMatch(/\/audio\/c3\.mp3$/);
  expect(clips[0].pause).toHaveBeenCalledOnce();
  expect(clips[0].removeAttribute).toHaveBeenCalledWith("src");
  expect(clips[1].pause).not.toHaveBeenCalled();
  expect(document.body.textContent).not.toContain("indisponible");
});

it("offers English studio audio for matching prose only and falls back to a local voice",()=>{
  const speak=vi.fn();
  vi.stubGlobal("speechSynthesis",{getVoices:()=>[{lang:"en-US",localService:true}],speak,cancel:vi.fn()});
  vi.stubGlobal("SpeechSynthesisUtterance",class {constructor(public text:string){}});
  for(const lang of ["fr","es"]){
    const translated={...world,lang};
    expect(voice.narration(translated,world.chapters[0])).toBeNull();
    expect(voice.closing(translated,0)).toBeNull();
    expect(voice.pageControls(translated,world.chapters[0].readerText).hidden).toBe(true);
  }
  expect(voice.narration(world,{...world.chapters[0],text:"Other"})).toBeNull();
  const view=spread(world,0,{voice,intro:true,next:vi.fn()});
  mount(view)();
  expect(speak).not.toHaveBeenCalled();
  clips[0].onerror!();
  expect(speak.mock.calls[0][0].text).toBe(world.chapters[0].text);
  expect(clips).toHaveLength(1);
});
