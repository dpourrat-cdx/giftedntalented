// @vitest-environment jsdom
import { it, expect, afterEach, vi } from "vitest";
import { pageControls, stopNarration, splitPassage } from "../../nova/v/20f8108aecf3b9aac2b23bb9773a178be2cc475edcc5b0aa7a12144c063926b9/js/device.js";

const local={lang:"fr-FR",name:"français",localService:true};
const other={lang:"en-US",name:"English",localService:true};
const remote={lang:"fr-CA",name:"cloud",localService:false};
const chars="Je rêve. Qui est là ? L’étoile !\n\nJe vois une lumière.";
class FakeUtterance{constructor(public text:string){}}
function fake(voices:any[]){
  const engine=Object.assign(new EventTarget(),{getVoices:()=>voices,
    speak:vi.fn(),cancel:vi.fn(),pause:vi.fn(),resume:vi.fn()});
  vi.stubGlobal("speechSynthesis",engine);
  vi.stubGlobal("SpeechSynthesisUtterance",FakeUtterance);
  return engine;
}
const open=(text=chars)=>{
  const box=pageControls({lang:"fr"},text);
  document.body.replaceChildren(box);
  return box;
};
afterEach(()=>{stopNarration();vi.unstubAllGlobals();document.body.replaceChildren();});

it("does not offer off-device speech or a mismatched language, including a late voice load",()=>{
  const voices=[remote,other];
  const engine=fake(voices);
  const ui=open();
  expect(ui.hidden).toBe(true);
  expect(engine.speak).not.toHaveBeenCalled();
  voices.push(local);
  engine.dispatchEvent(new Event("voiceschanged"));
  expect(ui.hidden).toBe(false);
  expect(engine.speak).not.toHaveBeenCalled();
  voices.pop();
  ui.querySelector("button").click();
  expect(engine.speak).not.toHaveBeenCalled();
});

it("reads only the page text, in short chunks, and ignores callbacks from a departed page",()=>{
  const engine=fake([remote,other,local]);
  const text=chars.repeat(8);
  const ui=open(text);
  const act=(name:string)=>ui.querySelector('[aria-label="'+name+'"]').click();
  act("Écouter la page");
  const first=engine.speak.mock.calls[0][0];
  expect(first.lang).toBe("fr-FR");
  expect(first.voice).toBe(local);
  act("Mettre en pause");
  expect(engine.pause).toHaveBeenCalled();
  act("Reprendre la lecture");
  expect(engine.resume).toHaveBeenCalled();
  act("Recommencer la lecture");
  expect(engine.speak.mock.calls).toHaveLength(2);
  first.onend();
  expect(engine.speak.mock.calls).toHaveLength(2);
  const current=engine.speak.mock.calls[1][0];
  current.onend();
  expect(engine.speak.mock.calls).toHaveLength(3);
  act("Arrêter la lecture");
  engine.speak.mock.calls[2][0].onend();
  expect(engine.speak.mock.calls).toHaveLength(3);
  expect(engine.cancel).toHaveBeenCalled();
  act("Écouter la page");
  engine.speak.mock.calls.at(-1)![0].onerror({error:"PRIVATE"});
  expect(ui.textContent).not.toContain("PRIVATE");
  expect(ui.textContent).toContain("Lecture indisponible");
  for(const raw of [text,"It’s nearly time!\n"+chars.repeat(32),"Ah?".repeat(200)]){
    const groups=splitPassage(raw);
    expect(groups.join("")).toBe(raw);
    expect(groups.every((s:string)=>s.trim()&&s.length<=185)).toBe(true);
  }
});

it("uses the last complete sentence when splitting, without breaking a character",()=>{
  const lead="a".repeat(40)+"!";
  const text=lead+"\n"+"b".repeat(200);
  expect(splitPassage(text)[0]).toBe(lead);
  const unbroken="a".repeat(179)+"\u{1f680}"+"b".repeat(4);
  expect(splitPassage(unbroken)).toEqual(["a".repeat(179),unbroken.slice(179)]);
  const punctuation=lead+" ".repeat(70)+"fin."+"c".repeat(120);
  expect(splitPassage(punctuation)[0]).toBe(punctuation.slice(0,111));
});
