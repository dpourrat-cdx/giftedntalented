// @vitest-environment jsdom
import { it,expect,vi,afterEach } from "vitest";
import { spread, puzzle } from "../../nova/v/75d97a9440e98cc08ac461ac89421d2e21dcb8714521f987606e65de722fe8fe/js/views/play.js";
import { sample } from "./nova-fixture";
import { stopNarration } from "../../nova/v/75d97a9440e98cc08ac461ac89421d2e21dcb8714521f987606e65de722fe8fe/js/narration.js";
import space from "../../nova/v/75d97a9440e98cc08ac461ac89421d2e21dcb8714521f987606e65de722fe8fe/worlds/space-mission/story.json";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const item={locale:"en-US",sha256:"1".repeat(64),transcript:space.chapters[0].text};
const controls=clip=>{
  const chapter={...space.chapters[0],narration:clip};
  const world={...space,chapters:[chapter]};
  const view=spread(world,0,{next:vi.fn(),intro:true});
  document.body.replaceChildren(view);
  return view;
};
afterEach(()=>{stopNarration();vi.restoreAllMocks();});

it("never requests voice without matching text or during Quick practice",()=>{
  const audio=vi.spyOn(HTMLMediaElement.prototype,"play");
  for(const recording of [undefined,{...item,transcript:"different"},{...item,locale:"fr"},{...item,sha256:""}]){
    expect(controls(recording).querySelector(".listen")).toBeNull();
  }
  const world={...space,chapters:[{...space.chapters[0],narration:item}]};
  const quick=puzzle(world,{mode:"quick",slot:0,questions:[sample],answers:[]},vi.fn());
  expect(quick.querySelector(".listen,audio")).toBeNull();
  expect(audio).not.toHaveBeenCalled();
  const html=readFileSync(resolve(import.meta.dirname,"../../nova/index.html"),"utf8");
  expect(html).toContain("media-src 'self'");
});

it("never substitutes a Full introduction for the reader page or its recording",async()=>{
  vi.spyOn(HTMLMediaElement.prototype,"play").mockResolvedValue();
  vi.spyOn(HTMLMediaElement.prototype,"pause").mockImplementation(()=>{});
  const chapter={...space.chapters[0],narration:item};
  const page=readerNarration=>spread({...space,chapters:[{...chapter,readerNarration}]},0,{next:vi.fn()});
  expect(page(undefined).querySelector(".listen")).toBeNull();
  expect(page(item).querySelector(".listen")).toBeNull();
  const view=page({...item,transcript:chapter.readerText});
  document.body.replaceChildren(view);
  expect(view.querySelector("p").textContent).toBe(chapter.readerText);
  view.querySelector(".listen button").click();
  await Promise.resolve();
  expect(view.querySelector("audio").src).toContain("worlds/space-mission/audio/reader-1.mp3");
  expect(view.textContent).not.toContain(item.transcript);
});

it("plays on request, pauses, resumes, replays and stops on exit without losing the transcript",async()=>{
  const play=vi.spyOn(HTMLMediaElement.prototype,"play").mockResolvedValue();
  const pause=vi.spyOn(HTMLMediaElement.prototype,"pause").mockImplementation(()=>{});
  const view=controls(item);
  const action=(name:string)=>view.querySelector('[aria-label="'+name+'"]');
  const audio=view.querySelector("audio");
  expect(audio.hasAttribute("src")).toBe(false);
  expect(audio.autoplay).toBe(false);
  action("Read aloud").click();
  await Promise.resolve();
  expect(audio.src).toContain("worlds/space-mission/audio/chapter-1.mp3");
  expect(play).toHaveBeenCalledTimes(1);
  audio.currentTime=3;
  action("Pause reading").click();
  expect(pause).toHaveBeenCalled();
  expect(audio.currentTime).toBe(3);
  action("Resume reading").click();
  await Promise.resolve();
  action("Replay reading").click();
  expect(audio.currentTime).toBe(0);
  expect(play).toHaveBeenCalledTimes(3);
  await Promise.resolve();
  action("Mute reading").click();
  expect(audio.muted).toBe(true);
  action("Unmute reading").click();
  expect(audio.muted).toBe(false);
  audio.dispatchEvent(new Event("ended"));
  expect(action("Read aloud")).toBeTruthy();
  action("Read aloud").click();
  stopNarration();
  await Promise.resolve();
  expect(audio.hasAttribute("src")).toBe(false);
  expect(view.textContent).toContain(item.transcript);
});

it("keeps text and navigation available on audio errors",async()=>{
  vi.spyOn(HTMLMediaElement.prototype,"play").mockRejectedValue(Error("secret"));
  vi.spyOn(HTMLMediaElement.prototype,"pause").mockImplementation(()=>{});
  const view=controls(item);
  view.querySelector(".listen button").click();
  await Promise.resolve();
  expect(view.textContent).toContain("Audio unavailable");
  expect(view.textContent).not.toContain("secret");
  expect(view.querySelector(".primary").disabled).toBe(false);
});
