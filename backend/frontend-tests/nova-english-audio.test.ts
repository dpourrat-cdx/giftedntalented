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
it("binds every shipped track to its own world, chapter, edition and ending",()=>{
  const worlds=JSON.parse(readFileSync(resolve(dir,"data/worlds.json"),"utf8"));
  expect(worlds).toHaveLength(25);
  for(const {id} of worlds){
    const path=resolve(dir,"worlds",id);
    const story=JSON.parse(readFileSync(resolve(path,"story.json"),"utf8"));
    const expected:string[]=[];
    const check=(view:HTMLElement,name:string)=>{
      const length=clips.length;
      const click=mount(view);
      expect(clips).toHaveLength(length);
      click();
      expect(clips).toHaveLength(length+1);
      expect(clips.at(-1)!.src.endsWith("/worlds/"+id+"/audio/"+name+".mp3")).toBe(true);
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
    expect(readdirSync(resolve(path,"audio")).sort()).toEqual(expected.sort());
  }
},15000);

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
