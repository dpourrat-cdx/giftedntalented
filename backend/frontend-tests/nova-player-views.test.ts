// @vitest-environment jsdom
import { languageArg } from "./helpers/nova-language";
import {afterEach,expect,it,vi} from "vitest";
import {defaultPlayer,avatars,maxPlayers,players,activePlayer,updatePlayer,removePlayer,playerStore} from "@delivered/js/core/players.js";
import {playerButton,playerLabel} from "@delivered/js/views/players.js";
import {familyPanels,collectionPanel,suggestChallenge} from "@delivered/js/views/insights.js";
import {introduction} from "@delivered/js/views/explorer.js";
import {dayStamp} from "@delivered/js/core/learning.js";
import {skills} from "@delivered/js/core/catalog.js";
import worlds from "@delivered/data/worlds.json";

const get=(s:string)=>document.querySelector<HTMLElement>(s)!;
const click=(s:string)=>get(s).click();
const enter=(nickname:string,composing=false)=>{
  const field=get(".nickname") as HTMLInputElement;
  field.value=nickname;
  field.dispatchEvent(new KeyboardEvent("keydown",{key:"Enter",isComposing:composing,cancelable:true}));
};
function open(player=defaultPlayer,lang="en"){
  const dialog=document.createElement("dialog");
  dialog.showModal=()=>{dialog.open=true;};
  dialog.close=()=>{dialog.open=false;dialog.dispatchEvent(new Event("close"));};
  const selected=vi.fn();
  const btn=playerButton(player,worlds,lang,selected);
  document.body.replaceChildren(btn,dialog);
  btn.focus();
  btn.click();
  expect(dialog.open).toBe(true);
  expect(dialog.lang).toBe(lang);
  return {btn,selected,dialog};
}
afterEach(()=>{
  document.body.replaceChildren();
  vi.useRealTimers();
  vi.restoreAllMocks();
  localStorage.clear();
});

it("keeps earned and selected items across a weekly reset without storing prior visits",()=>{
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026,11,27,23,55));
  const store=playerStore(defaultPlayer.id);
  const done=vi.fn();
  const practice={mode:"quick",total:8,answered:8,correct:6,day:dayStamp()};
  const openWardrobe=()=>{
    const draft={look:store.explorer.look()};
    const view=introduction({page:"closet",player:defaultPlayer,worlds,language:"en",draft,done,
      store:{...store,history:()=>[practice]},show:vi.fn(),update:vi.fn()});
    document.body.replaceChildren(view);
  };
  openWardrobe();
  expect(get(".look-total").textContent).toContain("16/24");
  expect(document.querySelectorAll(".look-lock")).toHaveLength(8);
  expect(get(".edit-explorer")).toBeNull();
  click(".claim");
  expect(get(".claim")).toBeNull();
  expect(get(".look-total").textContent).toContain("17/24");
  expect(get(".outfit .kit-crown")).toBeTruthy();
  click(".scarf-colors [value=rainbow]");
  click(".gear [value=rocket]");
  click(".skies [value=reef]");
  expect(get(".outfit[data-sky=reef] .scarf-rainbow .kit-rocket")).toBeTruthy();
  click(".save-look");
  expect(done).toHaveBeenCalledOnce();
  for(const id of ["dinosaur-island","space-mission","dragon-academy"])store.explorer.visit(id);
  expect(store.explorer.status([])).toMatchObject({visits:3,space:true,claimed:true});
  const key="nova-quest:explorer:v1:week";
  expect(localStorage.getItem(key)).toContain("space-mission");
  vi.setSystemTime(new Date(2026,11,28,0,5));
  const returning=playerStore(defaultPlayer.id).explorer;
  expect(localStorage.getItem(key)).toBeNull();
  expect(returning.status([])).toMatchObject({visits:0,space:true,claimed:false,unlocked:["crown"]});
  expect(returning.look()).toMatchObject({gear:"rocket",scarf:"rainbow",sky:"reef"});
  openWardrobe();
  expect(get(".look-total").textContent).toContain("18/24");
  expect(get(".claim")).toBeNull();
});

it.each(["en","fr"])("adds and switches players by keyboard in %s without sharing progress",lang=>{
  const {btn,selected,dialog}=open(defaultPlayer,lang);
  expect(btn.getAttribute("aria-haspopup")).toBe("dialog");
  expect(get(".pick-player").getAttribute("aria-current")).toBe("true");
  click(".new-player");
  expect(document.querySelectorAll(".portraits input")).toHaveLength(avatars.length);
  expect(document.activeElement).toBe(get(".portraits input:checked"));
  expect(get(".profile-editor label[for=nickname]").textContent).toContain(lang==="fr"?"Pseudo":"Nickname");
  expect(get(".nickname").getAttribute("autocomplete")).toBe("off");
  enter("Test",true);
  expect(selected).not.toHaveBeenCalled();
  enter("A@b.fr");
  expect(document.activeElement).toBe(get(".nickname"));
  expect(get("[role=alert]").textContent).toContain("16");
  expect(players()).toHaveLength(1);
  click(".portraits input[value=fold-mountain]");
  enter("  Noe\u0308l  ");
  expect(dialog.open).toBe(false);
  expect(selected).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({nickname:"Noël",avatar:"fold-mountain"}));
  const other=activePlayer();
  expect(other.nickname).toBe("Noël");
  expect(other.id).not.toBe("guest");
  const book=playerStore(other.id).bookKey("space-mission");
  localStorage.setItem(book,"finale-2");
  const next=open(other,lang);
  expect(next.btn.getAttribute("aria-label")).toContain("Noël");
  click(".pick-player:not([aria-current])");
  expect(next.selected).toHaveBeenCalledWith(defaultPlayer);
  expect(activePlayer()).toEqual(defaultPlayer);
  expect(localStorage.getItem(book)).toBe("finale-2");
  expect(localStorage.getItem(playerStore("guest").bookKey("space-mission"))).toBeNull();
});

it.each(["en","fr"])("does not allow a duplicate or delete the default player in %s",lang=>{
  const p=updatePlayer({nickname:"Lou",avatar:avatars[1]});
  const {selected}=open(defaultPlayer,lang);
  click(".edit-player");
  expect(get(".remove-player")).toBeNull();
  enter("lóu");
  expect(get("[role=alert]").textContent).toContain(lang==="fr"?"autre pseudo":"different nickname");
  click(".profile-editor .secondary");
  expect(document.activeElement).toBe(get(".pick-player[aria-current]"));
  click(".player-line:last-child .edit-player");
  click(".remove-player");
  expect(document.activeElement?.textContent).toBe(lang==="fr"?"Annuler":"Cancel");
  click(".actions .secondary");
  expect(players()).toHaveLength(2);
  click(".player-line:last-child .edit-player");
  click(".remove-player");
  click(".confirm-remove");
  expect(players()).toEqual([defaultPlayer]);
  expect(removePlayer(p.id)).toBe(false);
  expect(selected).toHaveBeenCalledWith(defaultPlayer);
});

it.each(["en","fr"])("keeps the current player on removal, selection or save failure in %s",lang=>{
  const second=updatePlayer({nickname:"Lea",avatar:avatars[2]});
  const {selected,dialog}=open(defaultPlayer,lang);
  expect(removePlayer(second.id)).toBe(true);
  click(".player-line:last-child .pick-player");
  expect(get("[role=alert]").textContent).toContain(lang==="fr"?"indisponible":"unavailable");
  click(".player-line:last-child .edit-player");
  click(".remove-player");
  click(".confirm-remove");
  expect(get("[role=alert]").textContent).toContain(lang==="fr"?"Impossible":"Could not");
  click(".actions .secondary");
  click(".new-player");
  vi.spyOn(Storage.prototype,"setItem").mockImplementation(()=>{throw Error("quota");});
  enter("Zoé");
  expect(get("[role=alert]").textContent).toContain(lang==="fr"?"Impossible":"Could not");
  expect(dialog.open).toBe(true);
  expect(players()).toEqual([defaultPlayer]);
  expect(selected).not.toHaveBeenCalled();
});

it("keeps edits available at the profile limit and still allows an unnamed user",()=>{
  expect(maxPlayers).toBe(6);
  for(const avatar of avatars.slice(1,maxPlayers))updatePlayer({nickname:"",avatar});
  expect(players()).toHaveLength(maxPlayers);
  expect(()=>updatePlayer({avatar:avatars.at(-1),nickname:"Other"})).toThrow("limit");
  const {selected}=open();
  expect(get(".new-player")).toBeNull();
  click(".player-line:last-child .edit-player");
  const current=players().at(-1);
  expect(playerLabel(current,languageArg(false))).toBe("Player "+current.number);
  enter("Mia");
  expect(selected).toHaveBeenCalledWith(expect.objectContaining({nickname:"Mia",number:current.number,id:current.id}));
});

const record=(correct:number,mode="quick")=>{
  const n=mode==="quick"?1:8;
  return {day:dayStamp(),grade:3,challenge:"standard",mode,correct,answered:8*n,
    points:skills.map((_,i)=>[n,Math.max(0,Math.min(n,correct-i*n))])};
};
it.each([false,true])("shows scoped progress, suggestions, trends and earned art (French: %s)",fr=>{
  const history=[record(7),record(8),record(5)];
  const store={history:()=>history,adaptive:()=>true,setAdaptive:vi.fn(()=>false),stars:()=>2};
  const print=vi.spyOn(window,"print").mockImplementation(()=>{});
  const report=familyPanels(defaultPlayer,store,languageArg(fr))(document.createElement("div"));
  document.body.replaceChildren(report);
  expect(get(".family-counts strong").textContent).toBe("20/24");
  expect(get(".progress-trend").textContent).toContain("8/8 → 7/8");
  expect(get(".family-tip").textContent).toContain(fr?"cachettes":"toy");
  expect(get(".family-feedback").textContent).toContain(fr?"Point fort":"Strength");
  click(".print-report");
  expect(print).toHaveBeenCalledTimes(1);
  const enabled=get(".adaptive input") as HTMLInputElement;
  enabled.click();
  expect(enabled.checked).toBe(true);
  expect(get(".profile-error").textContent).toContain(fr?"non enregistré":"Could not");
  store.setAdaptive.mockReturnValue(true);
  enabled.click();
  expect(get(".profile-error").textContent).toBe("");
  const input=get(".report-grade") as HTMLSelectElement;
  input.value="1";
  input.dispatchEvent(new Event("change"));
  expect(get(".family-empty")).toBeTruthy();
  expect((get(".print-report") as HTMLButtonElement).disabled).toBe(true);
  input.value="3";
  input.dispatchEvent(new Event("change"));
  const picker=get(".report-level") as HTMLSelectElement;
  picker.value="advanced";
  picker.dispatchEvent(new Event("change"));
  expect(get(".family-empty")).toBeTruthy();
  const form=document.createElement("div");
  form.innerHTML='<label><input type="radio" value="advanced"><span></span></label>';
  suggestChallenge(form,store,3,languageArg(fr));
  expect(form.querySelector("input")!.checked).toBe(true);
  expect(form.querySelector(".suggested")!.textContent).toContain(fr?"Suggestion":"Suggested");
  const books=collectionPanel(defaultPlayer,store,worlds,id=>id==="space-mission",languageArg(fr));
  document.body.replaceChildren(books);
  expect(get(".panel-switch,.collection-tab,.score-tab,.score-list")).toBeNull();
  expect(document.querySelectorAll(".passport-nav button")).toHaveLength(3);
  expect(get(".passport-nav button:first-child")).toBe(get(".shelf-link[aria-pressed=true]"));
  expect(get(".book-spine").getAttribute("href")).toBe("#/read/space-mission/1");
  click(".passport-link");
  expect(get(".today")).toBeNull();
  expect(document.querySelectorAll(".souvenir")).toHaveLength(25);
  expect(document.querySelectorAll(".souvenir img")).toHaveLength(1);
  expect(get(".souvenir:first-child").classList.contains("earned")).toBe(true);
  expect(get(".prizes h3").textContent).toContain("1/25");
  if(typeof languageArg(fr)==="string"){
    expect(get(".star-total").textContent).toBe("2/75");
    expect(document.querySelectorAll(".souvenir .story-stars .filled")).toHaveLength(2);
    expect(get(".story-level").textContent).toBe(fr?"Avancé":"Advanced");
  }
  click(".shelf-link");
  expect(get(".prizes")).toBeNull();
  const build=vi.fn(()=>document.createElement("ul"));
  const family=familyPanels(defaultPlayer,store,languageArg(fr),build)(document.createElement("div"));
  document.body.replaceChildren(family);
  expect(build).not.toHaveBeenCalled();
  click(".score-tab");
  expect(build).toHaveBeenCalledOnce();
  click(".family-settings");
  click(".score-tab");
  expect(build).toHaveBeenCalledTimes(2);
});
