// @vitest-environment jsdom
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { bodies,config } from "./helpers/nova-banks";
import { readFileSync } from "node:fs";
import { webcrypto } from "node:crypto";
import { resolve } from "node:path";
import registry from "../../nova/v/20f8108aecf3b9aac2b23bb9773a178be2cc475edcc5b0aa7a12144c063926b9/data/worlds.json";
import space from "../../nova/v/20f8108aecf3b9aac2b23bb9773a178be2cc475edcc5b0aa7a12144c063926b9/worlds/space-mission/story.json";
import pyramid from "../../nova/v/20f8108aecf3b9aac2b23bb9773a178be2cc475edcc5b0aa7a12144c063926b9/worlds/egyptian-pyramid/story.json";
import sky from "../../nova/v/20f8108aecf3b9aac2b23bb9773a178be2cc475edcc5b0aa7a12144c063926b9/worlds/sky-buffalo/story.json";

vi.mock("../../nova/v/20f8108aecf3b9aac2b23bb9773a178be2cc475edcc5b0aa7a12144c063926b9/js/views/dom.js",async original=>({
  ...await original(),asset:(name:string)=>new URL("v/"+config.assetId+"/"+name,document.baseURI).href,
}));
const root=resolve(import.meta.dirname,"../..");
const standard=config.parts["3/standard"]+".json";
const banks=(log:string[])=>log.filter(name=>bodies.has(name));
const by=(selector:string)=>document.querySelector<HTMLElement>(selector)!;
const click=(selector:string)=>by(selector).click();
const until=async(selector:string)=>vi.waitFor(()=>expect(by(selector)).toBeTruthy(),{timeout:2500,interval:10});
const navigate=(path:string)=>{
  history.pushState(null,"",path);
  window.dispatchEvent(new HashChangeEvent("hashchange"));
};
let failedAsset="";
let delayedAsset: {file:string,until:Promise<void>} | undefined;
const log:string[]=[];
const bookKey="nova-quest:reader:v1:space-mission";
const dialog=()=>by("dialog") as HTMLDialogElement;

beforeAll(async()=>{
  vi.stubGlobal("crypto",webcrypto);
  vi.stubGlobal("AudioContext",class {resume(){throw new Error("Playback denied");}});
  vi.stubGlobal("fetch",async(url:URL|string)=>{
    const file=String(url).split("/").at(-1)!;
    log.push(file);
    if(delayedAsset?.file===file)await delayedAsset.until;
    if(file===failedAsset)return new Response("No network",{status:500});
    if(file==="worlds.json")return Response.json(registry);
    if(file==="catalog.json")return Response.json(config);
    if(file==="story.json"){
      const storyId=String(url).split("/").at(-2);
      const story=[space,pyramid,sky].find(item=>item.id===storyId);
      if(!story)throw new Error("Missing story fixture: "+storyId);
      return Response.json(story);
    }
    if(bodies.has(file))return new Response(bodies.get(file));
    throw Error("Unexpected fetch in guest game");
  });
  const source=readFileSync(resolve(root,"nova/index.html"),"utf8");
  const shell=new DOMParser().parseFromString(source,"text/html");
  document.body.replaceChildren(...shell.body.childNodes);
  window.scrollTo=vi.fn();
  HTMLElement.prototype.scrollIntoView=vi.fn();
  dialog().showModal=()=>dialog().open=true;
  dialog().close=()=>{dialog().open=false;dialog().dispatchEvent(new Event("close"));};
  await import("../../nova/v/20f8108aecf3b9aac2b23bb9773a178be2cc475edcc5b0aa7a12144c063926b9/js/main.js");
  await until(".grade");
});
const practiceKey="nova-quest:game:v1:3:practice:standard";
afterEach(()=>localStorage.clear());
afterAll(()=>{window.dispatchEvent(new Event("pagehide"));vi.unstubAllGlobals();});

it("restores focus after parent information and safely handles unavailable audio",()=>{
  click(".skip");
  expect(document.activeElement).toBe(by("main"));
  by(".parents").focus();
  click(".parents");
  expect(dialog().open).toBe(true);
  expect(by(".family-report").getAttribute("aria-pressed")).toBe("true");
  click(".family-settings");
  expect(dialog().textContent).toContain("grades 1 to 5");
  dialog().dispatchEvent(new Event("cancel",{cancelable:true}));
  expect(document.activeElement).toBe(by(".parents"));
  click("[title='Turn sound on']");
  expect(by("[title='Turn sound on']")).toBeTruthy();
  expect(location.hash).toBe("");
});

it("prevents chapter links and leaving an incomplete Full run from opening Story Only",async()=>{
  navigate("#/read/space-mission/8");
  await until(".mode");
  expect(location.hash).toBe("#/story/space-mission");
  expect(by(".route-notice").textContent).toContain("Full Adventure");
  expect(by(".mode:last-child").matches(":disabled")).toBe(true);
  expect(by(".spread")).toBeNull();
  expect(banks(log)).toEqual([]);
  expect(localStorage.length).toBe(0);
  click("[data-mode=full]");
  await until(".clock");
  click(".configure .primary");
  await until(".spread");
  click(".spread .primary");
  click(".answer");
  navigate("#/read/space-mission/1");
  expect(dialog().open).toBe(true);
  click("dialog .secondary");
  await until(".mode");
  expect(location.hash).toBe("#/story/space-mission");
  expect(by(".mode:last-child").matches(":disabled")).toBe(true);
  click("[title='Choose grade']");
});

it("completes the reader, revisits a chapter and recovers a missing story without a bank request",async()=>{
  localStorage.setItem(bookKey,"1");
  const before=log.length;
  navigate("#/read/space-mission/7");
  await until(".spread");
  click("[title='Previous page']");
  expect(location.hash).toBe("#/read/space-mission/6");
  click(".spread .primary");
  click(".spread .primary");
  click(".spread .primary");
  expect(by("h1").textContent).toBe(space.ending.heading);
  expect(by(".finale p").textContent).toBe(space.ending.text);
  click(".spread .primary");
  expect(by("h1").textContent).toBe(space.chapters[0].heading);
  click("header .pill");
  await until(".mode");
  click("header .pill");
  await until(".story");
  failedAsset="story.json";
  click("[data-world='egyptian-pyramid']");
  await until(".results");
  expect(by("h1").textContent).toMatch(/couldn't load/);
  click(".results button");
  failedAsset="";
  expect(banks(log.slice(before))).toEqual([]);
  expect(by(".grade")).toBeTruthy();
});

it("never substitutes the Full introduction when a reader page is missing",async()=>{
  localStorage.setItem(bookKey,"1");
  const before=log.length;
  const incomplete=structuredClone(space);
  incomplete.chapters[5].readerText=" ";
  const interceptor=vi.spyOn(globalThis,"fetch").mockResolvedValueOnce(Response.json(incomplete));
  try {
    navigate("#/read/space-mission/6");
    await until(".results");
  } finally {interceptor.mockRestore();}
  expect(by("h1").textContent).toMatch(/couldn't load/);
  expect(by(".spread")).toBeNull();
  expect(banks(log.slice(before))).toEqual([]);
  click(".results button");
  expect(by(".grade")).toBeTruthy();
});

it("turns every reader page but coalesces rapid bookmarks without overwriting a later exit",async()=>{
  localStorage.setItem(bookKey,"1");
  navigate("#/read/space-mission/1");
  await until(".spread");
  const writes=vi.spyOn(history,"replaceState");
  vi.useFakeTimers({toFake:["setTimeout","clearTimeout"]});
  const clock=vi.spyOn(performance,"now").mockReturnValue(performance.now()+1000);
  try {
    for(let i=1;i<=6;i++){
      click(".spread .primary");
      expect(by("h1").textContent).toBe(space.chapters[i].heading);
    }
    expect(writes.mock.calls.length).toBeLessThanOrEqual(1);
    vi.advanceTimersByTime(250);
    expect(location.hash).toBe("#/read/space-mission/7");
    expect(writes.mock.calls.length).toBeLessThanOrEqual(2);
    click(".spread .primary");
    click("[title='Previous page']");
    vi.advanceTimersByTime(250);
    expect(location.hash).toBe("#/read/space-mission/7");
    click("[title='Previous page']");
    click("[title='Previous page']");
    click("header .pill");
    vi.advanceTimersByTime(500);
    expect(location.hash).toBe("#/story/space-mission");
  } finally {
    clock.mockRestore();
    writes.mockRestore();
    vi.useRealTimers();
  }
  await until(".mode");
  click("header .pill");
  await until(".story");
});

it("bookmarks Read again immediately even after a fast finish",async()=>{
  localStorage.setItem(bookKey,"1");
  navigate("#/read/space-mission/7");
  await until(".spread");
  vi.useFakeTimers({toFake:["setTimeout","clearTimeout"]});
  const clock=vi.spyOn(performance,"now").mockReturnValue(performance.now()+1000);
  try {
    click(".spread .primary");
    vi.advanceTimersByTime(250);
    expect(location.hash).toBe("#/read/space-mission/8");
    click(".spread .primary");
    expect(by("h1").textContent).toBe(space.ending.heading);
    click(".spread .primary");
    expect(by("h1").textContent).toBe(space.chapters[0].heading);
    expect(location.hash).toBe("#/read/space-mission/1");
    vi.advanceTimersByTime(250);
    expect(location.hash).toBe("#/read/space-mission/1");
  } finally {
    clock.mockRestore();
    vi.useRealTimers();
  }
  click("header .pill");
  await until(".mode");
  click("header .pill");
  await until(".story");
});

it("protects the active guest run and resumes after Back without charging a duplicate selection",async()=>{
  const before=log.filter(file=>file==="story.json").length;
  navigate("#/setup/space-mission/quick");
  await until(".level");
  failedAsset=standard;
  click(".configure .primary");
  await until("dialog[open]");
  expect(dialog().textContent).toContain("Puzzles unavailable");
  click("dialog .primary");
  failedAsset="";
  click(".configure .primary");
  await until(".answer");
  expect(document.body.dataset.world).toBeUndefined();
  expect(log.filter(file=>file==="story.json")).toHaveLength(before);
  expect(history.state).toEqual({setup:"#/setup/space-mission/quick"});
  const lowerChoice=by(".answer:nth-child(3)");
  lowerChoice.scrollIntoView=vi.fn();
  document.dispatchEvent(new KeyboardEvent("keydown",{key:"Tab",bubbles:true}));
  lowerChoice.focus();
  expect(document.activeElement).toBe(lowerChoice);
  expect(lowerChoice.matches(":focus-visible")).toBe(true);
  expect(lowerChoice.scrollIntoView).toHaveBeenCalledWith({block:"nearest",inline:"nearest"});
  expect(by(".feedback")).toBeNull();
  const unload=new Event("beforeunload",{cancelable:true});
  window.dispatchEvent(unload);
  expect(unload.defaultPrevented).toBe(false);
  expect(JSON.parse(localStorage.getItem(practiceKey)!).pending.picks).toEqual([]);
  navigate("#/grades");
  expect(dialog().open).toBe(true);
  click("dialog .primary");
  for(let i=0;i<8;i++){
    expect(by(".play-meta").textContent).toContain("Puzzle "+(i+1)+" of 8");
    expect(by(".spread,.journey,.scene-strip,.chapter-label,.connection,.prize")).toBeNull();
    const answer=by(".answer");
    click("[title='Pause']");
    answer.click();
    expect(by(".feedback")).toBeNull();
    click("dialog .primary");
    answer.click();
    answer.click();
    expect(document.activeElement).toBe(by(".feedback h2"));
    by(".feedback h2").dispatchEvent(new KeyboardEvent("keydown",{key:"Tab"}));
    expect(document.activeElement).toBe(by(".feedback button"));
    expect(by(".feedback button").textContent).toBe(i===7?"See results":"Next puzzle");
    click(".feedback button");
  }
  expect(location.hash).toBe("#/results");
  expect(by(".counts").textContent).toBe("8 answered, 0 unanswered");
  expect(by(".read-story")).toBeNull();
  expect(Object.keys(localStorage).sort()).toEqual([practiceKey,"nova-quest:learning:v2:3","nova-quest:rotation:v2:3:standard:quick"].sort());
  expect(banks(log).at(-1)).toBe(standard);
  const points=parseInt(by("h1").textContent!,10);
  expect(JSON.parse(localStorage.getItem(practiceKey)!)).toMatchObject({last:points,best:points,pending:null});
  click(".results .primary");
  await until(".answer");
  click("[title='Choose grade']");
  click("dialog .secondary");
  expect(by(".grade")).toBeTruthy();
  expect(document.body.dataset.world).toBeUndefined();
});

it("keeps practice on the grade picker and Back returns there from either story",async()=>{
  for(const id of ["space-mission","egyptian-pyramid"]){
    navigate("#/story/"+id);
    await until(".mode-list");
    expect(by("main").textContent).not.toContain("Quick Practice");
    expect(by(".mode-list").querySelectorAll(".mode")).toHaveLength(2);
    click("header .pill");
    await until(".practice-link");
    expect(location.hash).toBe("#/grade/3");
    click(".practice-link");
    await until(".practice-setup");
    expect(location.hash).toBe("#/practice/3");
    expect(document.body.dataset.world).toBeUndefined();
    click("header .pill");
    await until(".story");
    expect(location.hash).toBe("#/grade/3");
  }
});

it("allows a grade to practice even when story requests fail, then returns to the correct grade",async()=>{
  failedAsset="story.json";
  try {
    navigate("#/grade/3");
    await until(".practice-link");
    click(".practice-link");
    await until(".level");
    expect(location.hash).toBe("#/practice/3");
    click(".configure .primary");
    await until(".answer");
    expect(history.state).toEqual({setup:"#/practice/3"});
    click("[title=Pause]");
    expect(dialog().textContent).not.toMatch(/adventure|story/i);
    click("dialog .secondary");
    await until(".story");
    expect(location.hash).toBe("#/grade/3");
    history.replaceState({setup:"#/practice/3"},"","#/play");
    window.dispatchEvent(new PageTransitionEvent("pageshow",{persisted:true}));
    await until(".level");
    expect(location.hash).toBe("#/practice/3");
    expect(by(".route-notice").hidden).toBe(true);
    expect(by(".resume-game")).toBeTruthy();
  } finally { failedAsset=""; }
});

it("ignores rapid repeat taps across a screen change, not distinct, later or keyboard choices",async()=>{
  navigate("#/practice/3");
  await until(".practice-setup");
  let time=1000;
  const touch=(selector:string,x=110,y=460)=>{
    const e=new MouseEvent("click",{bubbles:true,cancelable:true,detail:1,clientX:x,clientY:y});
    Object.defineProperty(e,"timeStamp",{value:time});
    by(selector).dispatchEvent(e);
    time+=65;
  };
  try {
    touch(".configure .primary");
    await until(".answer");
    touch(".answer",101,451);
    expect(by(".feedback")).toBeNull();
    touch(".answer",195,340);
    touch(".feedback .primary",201,343);
    expect(by(".feedback")).toBeTruthy();
    touch(".feedback .primary");
    touch(".answer",112,458);
    touch(".answer",108,465);
    expect(by(".feedback")).toBeNull();
    expect(by("progress").getAttribute("value")).toBe("1");
    time+=500;
    touch(".answer");
    expect(by("progress").getAttribute("value")).toBe("2");
    click(".feedback .primary");
    touch(".answer");
    expect(by("progress").getAttribute("value")).toBe("3");
    click(".feedback .primary");
    click(".answer");
    expect(by("progress").getAttribute("value")).toBe("4");
  } finally {
    click("[title=Pause]");
    click("dialog .secondary");
    await until(".story");
  }
});

it("guards the physical touch even when WebKit moves the click onto the next answer",async()=>{
  navigate("#/practice/3");
  await until(".practice-setup");
  click(".configure .primary");
  await until(".answer");
  const touch=(target:string,x:number,y:number,time:number,dx=0,dy=0)=>{
    const raw=new MouseEvent("pointerup",{bubbles:true,clientX:x,clientY:y});
    Object.defineProperties(raw,{pointerType:{value:"touch"},isPrimary:{value:true},timeStamp:{value:time}});
    by(dx||dy?".puzzle-copy":target).dispatchEvent(raw);
    const adjusted=new MouseEvent("click",{bubbles:true,cancelable:true,detail:1,clientX:x+dx,clientY:y+dy});
    Object.defineProperty(adjusted,"timeStamp",{value:time+1});
    by(target).dispatchEvent(adjusted);
  };
  try {
    click(".answer");
    touch(".feedback .primary",195,782,405);
    touch(".answer",195,782,414,-13,-13);
    expect(by(".feedback")).toBeNull();
    expect(by("progress").getAttribute("value")).toBe("1");
    // A genuinely different touch may snap back to the previous button's center.
    touch(".answer",220,782,445,-25,0);
    expect(by("progress").getAttribute("value")).toBe("2");
    touch(".feedback .primary",200,460,515,12,13);
    touch(".answer",200,460,530,-12,-13);
    expect(by(".feedback")).toBeNull();
    touch(".answer",200,460,1000,-12,-13);
    expect(by("progress").getAttribute("value")).toBe("3");
  } finally {
    click("[title=Pause]");
    click("dialog .secondary");
    await until(".story");
  }
});

it("advances Full, revisits feedback on the map and unlocks only the completed story",async()=>{
  navigate("#/setup/space-mission/full");
  await until(".clock");
  click(".configure .primary");
  await until(".spread");
  for(const [i,chapter] of space.chapters.entries()){
    expect(by("h1").textContent).toBe(chapter.heading);
    click(".spread .primary");
    for(let n=0;n<8;n++){
      click(".answer");
      if(n<7){
        expect(by(".feedback .secondary")).toBeNull();
        click(".feedback .primary");
      }
    }
    const feedback=by(".feedback").textContent;
    expect(feedback).toContain(chapter.close);
    if(i>0){
      click(".feedback .secondary");
      click(".station");
      expect(by(".memory").textContent).toContain(space.chapters[0].text);
      click("dialog .tool");
      click(".journey .secondary");
      expect(by(".feedback").textContent).toBe(feedback);
    }
    click(".feedback .primary");
  }
  const title=by(".finale h1").textContent;
  const tap=(selector:string,time:number)=>{
    const event=new MouseEvent("click",{bubbles:true,cancelable:true,detail:1,clientX:195,clientY:765});
    Object.defineProperty(event,"timeStamp",{value:time});
    return by(selector).dispatchEvent(event);
  };
  expect(tap(".finale .primary",500)).toBe(true);
  expect(tap(".read-story",545)).toBe(false);
  expect(location.hash).toBe("#/results");
  const points=Number(by("h1").textContent!.split(" ")[0]);
  const ending=space.finales[[39,48,55,61,65].findIndex(n=>points<n)];
  expect(title).toBe(ending.heading);
  const gameKey="nova-quest:game:v1:3:space-mission:standard";
  const rotation="nova-quest:rotation:v2:3:standard:full";
  const skills="nova-quest:learning:v2:3";
  expect(Object.keys(localStorage).sort()).toEqual([gameKey,bookKey,rotation,skills].sort());
  expect(JSON.parse(localStorage.getItem(rotation)!)).toHaveLength(64);
  expect(JSON.parse(localStorage.getItem(skills)!)[0]).toMatchObject({correct:points,answered:64});
  expect(localStorage.getItem(bookKey)).toBe(ending.image);
  expect(JSON.parse(localStorage.getItem(gameKey)!)).toMatchObject({last:points,best:points,pending:null});
  const before=log.length;
  expect(tap(".read-story",900)).toBe(true);
  await until(".spread");
  expect(location.hash).toBe("#/read/space-mission/1");
  expect(by("h1").textContent).toBe(space.chapters[0].heading);
  for(const chapter of space.chapters){
    expect(by(".book-page p").textContent).toBe(chapter.readerText);
    click(".book-page .primary");
  }
  expect(by(".finale h1").textContent).toBe(ending.heading);
  expect(by(".finale p").textContent).toBe(ending.text+"\n\n"+ending.after);
  click("header .pill");
  await until(".mode");
  expect(by(".mode:last-child").matches(":enabled")).toBe(true);
  click("header .pill");
  await until(".story");
  click("[data-world='egyptian-pyramid']");
  await until(".mode");
  expect(by(".mode:last-child").matches(":disabled")).toBe(true);
  expect(banks(log.slice(before))).toEqual([]);
  click("[title='Choose grade']");
});

it("ends a timed run once, recovers from suspension, and rejects forged hashes",async()=>{
  navigate("#/setup/egyptian-pyramid/full");
  await until(".clock");
  click(".clock input");
  click(".configure .primary");
  await until(".spread");
  click(".spread .primary");
  expect(by("time").textContent).toBe("32:00");
  document.dispatchEvent(new Event("visibilitychange"));
  const now=vi.spyOn(performance,"now").mockReturnValue(performance.now()+2000000);
  click(".answer");
  now.mockRestore();
  expect(by(".counts").textContent).toBe("0 answered, 64 unanswered");
  expect(by(".time-ending").textContent).toContain(pyramid.finales[0].text);
  expect(by(".prize,.read-story")).toBeNull();
  const details=by(".review") as HTMLDetailsElement;
  expect(details.querySelectorAll(".review-row")).toHaveLength(64);
  expect(details.open).toBe(false);
  for(const open of [false,true]){
    details.open=open;
    window.dispatchEvent(new Event("beforeprint"));
    window.dispatchEvent(new Event("beforeprint"));
    expect(details.open).toBe(true);
    window.dispatchEvent(new Event("afterprint"));
    expect(details.open).toBe(open);
  }
  click(".results .secondary");
  expect(by(".story")).toBeTruthy();
  navigate("#/read/egyptian-pyramid/4");
  await until(".mode");
  expect(location.hash).toBe("#/story/egyptian-pyramid");
  expect(by(".mode:last-child").matches(":disabled")).toBe(true);
  history.replaceState({setup:"#/setup/space-mission/full"},"","#/play");
  window.dispatchEvent(new PageTransitionEvent("pageshow",{persisted:true}));
  await until(".level");
  expect(by(".route-notice").textContent).toContain("ended");
  navigate("#/setup/space-mission/bad");
  await until(".mode");
  expect(location.hash).toBe("#/story/space-mission");
  navigate("#/grade/42");
  expect(location.hash).toBe("#/grades");
});

it.each(["Pause","Choose grade","Back"])("lets expiration win over %s without pausing replay",async action=>{
  navigate("#/setup/space-mission/full");
  await until(".clock");
  click(".clock input");
  click(".configure .primary");
  await until(".spread");
  click(".spread .primary");
  const now=vi.spyOn(performance,"now").mockReturnValue(performance.now()+1920001);
  try{
    if(action==="Back")navigate("#/grades");
    else click(`header [aria-label='${action}']`);
  }finally{
    now.mockRestore();
  }
  expect(location.hash).toBe("#/results");
  expect(by(".counts").textContent).toBe("0 answered, 64 unanswered");
  expect(by(".time-ending").textContent).toContain(space.finales[0].text);
  expect.soft(dialog().open).toBe(false);
  if(dialog().open)dialog().close();
  click(".results .primary");
  await until(".spread");
  click(".spread .primary");
  expect(by("time").textContent).toBe("32:00");
  click(".answer");
  expect(by(".feedback")).toBeTruthy();
  click("[title='Choose grade']");
  click("dialog .secondary");
  await until(".grade");
});

it("prevents a delayed navigation from reactivating a departed setup",async()=>{
  navigate("#/setup/space-mission/quick");
  await until(".level");
  const start=by(".configure .primary");
  const before=banks(log).length;
  const slow=Promise.withResolvers<void>();
  delayedAsset={file:"story.json",until:slow.promise};
  try {
    click("header .pill");
    start.click();
    await vi.waitFor(()=>expect(by("main").getAttribute("aria-busy")).toBe("true"),{timeout:450});
    expect(by("main").inert).toBe(true);
    await until(".route-notice:not([hidden])");
    expect(banks(log)).toHaveLength(before);
  } finally {
    delayedAsset=undefined;
    slow.resolve();
  }
  await until(".mode");
  expect(location.hash).toBe("#/story/space-mission");
  expect(by("[title=Pause]")).toBeNull();
  expect(by("main").inert).toBe(false);
  expect(by("main").hasAttribute("aria-busy")).toBe(false);
  expect(by(".route-notice").hidden).toBe(true);
});

it("keeps a slow start from changing the next view or exposing stale busy state",async()=>{
  navigate("#/setup/egyptian-pyramid/full");
  await until(".clock");
  const slow=Promise.withResolvers<void>();
  const before=log.length;
  delayedAsset={file:standard,until:slow.promise};
  try {
    click(".configure .primary");
    await vi.waitFor(()=>expect(log.slice(before)).toContain(standard));
    expect(by("main").inert).toBe(true);
    click("[title='Choose grade']");
    expect(by(".grade")).toBeTruthy();
    expect(by("main").inert).toBe(false);
    expect(by("main").hasAttribute("aria-busy")).toBe(false);
  } finally {
    delayedAsset=undefined;
    slow.resolve();
  }
  await new Promise(resolve=>setTimeout(resolve,300));
  expect(by(".grade")).toBeTruthy();
  expect(by(".route-notice").hidden).toBe(true);
  expect(dialog().open).toBe(false);
});

it("retires both the question and Pause when leaving even if the next story fails",async()=>{
  navigate("#/setup/egyptian-pyramid/quick");
  await until(".level");
  click(".configure .primary");
  await until(".answer");
  click("[title=Pause]");
  failedAsset="story.json";
  try {
    click("dialog .secondary");
    expect(by(".answer")).toBeNull();
    expect(by("[title=Pause]")).toBeNull();
    await until(".results");
    expect(by("h1").textContent).toMatch(/couldn't load/);
    expect(by("[title=Pause]")).toBeNull();
    click(".results .primary");
    expect(by(".grade")).toBeTruthy();
  } finally {failedAsset="";}
});

it("clears paused content and dismisses the dialog across a page cache restoration",async()=>{
  navigate("#/setup/space-mission/quick");
  await until(".level");
  click(".configure .primary");
  await until(".answer");
  click("[title=Pause]");
  window.dispatchEvent(new PageTransitionEvent("pagehide",{persisted:true}));
  expect(by(".answer")).toBeNull();
  expect(by("[title=Pause]")).toBeNull();
  window.dispatchEvent(new PageTransitionEvent("pageshow",{persisted:true}));
  await until(".level");
  expect(dialog().open).toBe(false);
  expect(location.hash).toBe("#/setup/space-mission/quick");
  expect(by(".route-notice").hidden).toBe(true);
  expect(by(".resume-game")).toBeTruthy();
});

it("uses the same earned page across language changes and restores normal locks after a failed parent code",async()=>{
  localStorage.setItem(bookKey,"finale-2");
  navigate("#/read/space-mission/3");
  await until(".book-page");
  const change=(value:string)=>{
    const pick=by(".story-language") as HTMLSelectElement;
    pick.value=value;
    pick.dispatchEvent(new Event("change"));
  };
  change("fr");
  await until("main[lang=fr] .book-page");
  expect(by("h1").textContent).toBe(space.fr.chapters[2].heading);
  expect(location.hash).toBe("#/read/space-mission/3");
  click(".parents");
  expect(by("#dialog-title").textContent).toBe("Pour les parents");
  expect(by(".family-settings").textContent).toBe("Réglages");
  click(".family-settings");
  expect(dialog().textContent).toContain("Safari");
  const field=by("#reading-code") as HTMLInputElement;
  field.value="invalid";
  click(".reading-access button");
  await until("#reading-code[aria-invalid=true]");
  expect(field.value).toBe("");
  expect(by(".reading-status").textContent).toContain("incorrect");
  dialog().close();
  expect(localStorage.getItem(bookKey)).toBe("finale-2");
  expect(document.body.hasAttribute("data-reading")).toBe(false);
  change("en");
  await until("main[lang=en] .book-page");
  expect(by("h1").textContent).toBe(space.chapters[2].heading);
  navigate("#/grade/3");
  await until(".story");
  expect(document.querySelectorAll(".story:disabled")).toHaveLength(3);
});

it("does not mount an intro, reward or quiz for a locked expansion linked directly",async()=>{
  for(const route of ["setup/fold-mountain/full","story/sky-buffalo","read/monster-hotel/4"]){
    const previous=log.length;
    navigate("#/"+route);
    await until(".story:disabled");
    expect(location.hash).toBe("#/grade/3");
    expect(by(".route-notice").textContent).toContain("earlier Full Adventures");
    expect(by(".spread,.configure,.puzzle")).toBeNull();
    expect(log.slice(previous)).toEqual([]);
  }
});

it("reconciles the shelf when sibling tabs earn or remove books",async()=>{
  navigate("#/grade/3");
  await until(".story");
  const second="nova-quest:reader:v1:egyptian-pyramid";
  const update=(key:string)=>window.dispatchEvent(new StorageEvent("storage",{key}));
  try{
    localStorage.setItem(bookKey,"1");
    update(bookKey);
    expect(by(".completed-count").textContent).toBe("1 of 5 complete");
    localStorage.setItem(second,"finale-3");
    update(second);
    expect(by("[data-world=sky-buffalo]").matches(":disabled")).toBe(false);
    click("[data-world=sky-buffalo]");
    await until(".mode");
    localStorage.removeItem(second);
    update(second);
    await until(".story:disabled");
    expect(location.hash).toBe("#/grade/3");
    expect(by("[data-world=sky-buffalo]").matches(":disabled")).toBe(true);
  }finally{localStorage.removeItem(second);}
});

async function practiceSetup(){
  navigate("#/practice/3");
  await until(".practice-setup");
}
async function leaveGame(next:string){
  click("[title=Pause]");
  click("dialog .secondary");
  await until(next);
}

it("keeps scores on Cancel and clears scores and resume controls without removing books on confirmation",async()=>{
  localStorage.setItem(bookKey,"finale-2");
  await practiceSetup();
  click(".configure .primary");
  await until(".answer");
  for(let i=0;i<8;i++){
    click(".answer");
    click(".feedback .primary");
  }
  const points=parseInt(by("h1").textContent!,10);
  click(".results .primary");
  await until(".answer");
  click(".answer");
  await leaveGame(".story");
  navigate("#/grades");
  click(".scores");
  expect(by(".score-pair span").textContent).toBe("Last: "+points+"/8");
  expect(by(".score-pair strong").textContent).toContain("Best: "+points+"/8");
  click("dialog .primary");
  await practiceSetup();
  await until(".resume-game");
  const before=localStorage.getItem(practiceKey);
  click(".parents");
  click(".family-settings");
  expect(dialog().textContent).toContain("Safari");
  click(".score-reset button");
  click(".score-reset button:first-of-type");
  expect(localStorage.getItem(practiceKey)).toBe(before);
  expect(by(".resume-game")).toBeTruthy();
  click(".score-reset button");
  click(".score-reset button:last-of-type");
  expect(localStorage.getItem(practiceKey)).toBeNull();
  expect(localStorage.getItem(bookKey)).toBe("finale-2");
  expect(by(".resume-game")).toBeNull();
  click("dialog .primary");
  navigate("#/grades");
  click(".scores");
  expect(dialog().textContent).toContain("No scores");
  click("dialog .primary");
});

it("resumes the same timed question, choice order and feedback from My scores",async()=>{
  navigate("#/setup/space-mission/full");
  await until(".clock");
  click(".clock input");
  click(".configure .primary");
  await until(".spread .primary");
  const clock=vi.spyOn(performance,"now").mockReturnValue(1000);
  try{
    click(".spread .primary");
    clock.mockReturnValue(12000);
    click(".answer");
    const snapshot=()=>({
      question:by(".puzzle h1").textContent,
      choices:Array.from(document.querySelectorAll(".answer"),item=>item.textContent),
      feedback:by(".feedback").textContent,
      time:by("time").textContent,
    });
    const before=snapshot();
    expect(before.time).toBe("31:49");
    await leaveGame(".mode");
    navigate("#/grades");
    click(".scores");
    click("dialog .resume-game");
    await until(".feedback");
    expect(snapshot()).toEqual(before);
    expect(document.querySelectorAll(".answer:disabled")).toHaveLength(4);
    await leaveGame(".mode");
  }finally{clock.mockRestore();}
});

it("stops saving immediately when another tab clears scores, even after a new game starts there",async()=>{
  await practiceSetup();
  click(".configure .primary");
  await until(".answer");
  const oldValue=localStorage.getItem(practiceKey);
  expect(oldValue).toBeTruthy();
  localStorage.removeItem(practiceKey);
  window.dispatchEvent(new StorageEvent("storage",{key:practiceKey,oldValue,storageArea:localStorage}));
  expect(by(".route-notice").hidden).toBe(false);
  expect(by(".route-notice").textContent).toContain("Scores were cleared");
  click(".answer");
  expect(localStorage.getItem(practiceKey)).toBeNull();
  localStorage.setItem(practiceKey,oldValue!);
  await leaveGame(".story");
  expect(localStorage.getItem(practiceKey)).toBe(oldValue);
});

it("shows a save error instead of a reset message when storage is full",async()=>{
  await practiceSetup();
  const write=vi.spyOn(Storage.prototype,"setItem").mockImplementation(()=>{throw new Error("quota");});
  try{
    click(".configure .primary");
    await until(".answer");
    expect(by(".route-notice").hidden).toBe(false);
    expect(by(".route-notice").textContent).toContain("Could not save");
    expect(window.dispatchEvent(new Event("beforeunload",{cancelable:true}))).toBe(false);
  }finally{write.mockRestore();}
  await leaveGame(".story");
});
