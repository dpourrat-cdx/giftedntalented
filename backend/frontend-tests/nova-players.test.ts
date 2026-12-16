// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { sample } from "./nova-fixture";
import { skills } from "../../nova/v/73348a8005a5553d4ab24c92bac570a99a004fa92ae0695b875c9fbab0cbd8af/js/core/catalog.js";
import { startRun, transition } from "../../nova/v/73348a8005a5553d4ab24c92bac570a99a004fa92ae0695b875c9fbab0cbd8af/js/core/session.js";
import { savedGames, saveRun } from "../../nova/v/73348a8005a5553d4ab24c92bac570a99a004fa92ae0695b875c9fbab0cbd8af/js/core/progress.js";
import { playerLabel } from "../../nova/v/73348a8005a5553d4ab24c92bac570a99a004fa92ae0695b875c9fbab0cbd8af/js/views/players.js";
import { players, updatePlayer, removePlayer, selectPlayer, activePlayer, playerStore, defaultPlayer, avatars } from "../../nova/v/73348a8005a5553d4ab24c92bac570a99a004fa92ae0695b875c9fbab0cbd8af/js/core/players.js";

const bank=skills.flatMap(skill=>Array.from({length:8},(_,i)=>({...sample,skill,status:"approved",
  itemId:"nq-"+skill+"-"+i,familyId:skill+i})));
const options={mode:"quick",grade:3,worldId:null,challenge:"standard",releaseId:"testing",timed:false};
const config={digest:"abc",releaseId:"testing"};
const quick=()=>startRun(options,bank);
const score=(n=6)=>{
  let run=quick();
  for(let i=0;i<8;i++){
    run=transition(run,{type:"answer",runId:run.id,slot:i,choiceId:i<n?"c02":"c01"});
    run=transition(run,{type:"continue",runId:run.id,slot:i});
  }
  return run;
};
afterEach(()=>{vi.restoreAllMocks();localStorage.clear();sessionStorage.clear();});

it("inherits the original local slots and keeps every sibling isolated through switching and clearing",()=>{
  saveRun(config,score(4));
  localStorage.setItem("nova-quest:reader:v1:space-mission","finale-2");
  const first=playerStore(activePlayer().id);
  expect(first.savedGames(config)[0].best).toBe(4);
  expect(localStorage.getItem(first.bookKey("space-mission"))).toBe("finale-2");
  expect(players()).toHaveLength(1);
  const other=updatePlayer({nickname:"  Zoé  ",avatar:avatars[2]});
  expect(other.nickname).toBe("Zoé");
  expect(players()).toHaveLength(2);
  expect(selectPlayer(other.id)).toBe(true);
  expect(activePlayer().nickname).toBe("Zoé");
  const second=playerStore(other.id);
  expect(second.savedGames(config)).toEqual([]);
  expect(localStorage.getItem(second.bookKey("space-mission"))).toBeNull();
  localStorage.setItem(second.bookKey("space-mission"),"finale-5");
  second.saveRun(config,score(7));
  const mid=second.saveRun(config,quick());
  expect(second.savedGames(config)[0]).toMatchObject({last:7,best:7,pending:{slot:0}});
  expect(savedGames(config)[0]).toMatchObject({last:4,best:4});
  expect(second.forgetGames()).toBe(true);
  expect(second.saveRun(config,quick(),mid)).toBeNull();
  expect(first.savedGames(config)[0].last).toBe(4);
  expect(localStorage.getItem(second.bookKey("space-mission"))).toBe("finale-5");
  expect(selectPlayer(defaultPlayer.id)).toBe(true);
  expect(activePlayer().id).toBe(defaultPlayer.id);
  expect(localStorage.getItem(first.bookKey("space-mission"))).toBe("finale-2");
});

it("never creates progress for a removed profile, even through a stale reference",()=>{
  const p=updatePlayer({nickname:"",avatar:avatars[3]});
  selectPlayer(p.id);
  const store=playerStore(p.id);
  const mid=store.saveRun(config,quick());
  localStorage.setItem(store.bookKey("dinosaur-island"),"1");
  localStorage.setItem("unrelated","ok");
  expect(removePlayer(defaultPlayer.id)).toBe(false);
  expect(removePlayer(p.id)).toBe(true);
  expect(store.checkpointConflict(mid)).toBe("removed");
  expect(store.saveRun(config,quick(),mid)).toBeNull();
  expect(store.saveRun(config,score())).toBeNull();
  expect(selectPlayer(p.id)).toBe(false);
  expect(activePlayer().id).toBe(defaultPlayer.id);
  expect(localStorage.getItem(store.bookKey("dinosaur-island"))).toBeNull();
  expect(localStorage.getItem("unrelated")).toBe("ok");
});

it("keeps the same unnamed number when a sibling is removed or renamed in either language",()=>{
  const two=updatePlayer({nickname:"",avatar:avatars[1]});
  const three=updatePlayer({nickname:"",avatar:avatars[2]});
  expect(playerLabel(three,true)).toBe("Joueur 3");
  expect(removePlayer(two.id)).toBe(true);
  expect(playerLabel(players()[1],false)).toBe("Player 3");
  const next=updatePlayer({nickname:"",avatar:avatars[1]});
  expect(playerLabel(next,true)).toBe("Joueur 2");
  updatePlayer({...three,nickname:"Milo"});
  const empty=updatePlayer({...three,nickname:""});
  expect(playerLabel(empty,true)).toBe("Joueur 3");
  for(const nickname of ["player 1","Joueur  3","PLAYER 4","Jôueur 5"]){
    expect(()=>updatePlayer({nickname,avatar:avatars[4]})).toThrow("duplicate");
  }
});

it("bounds the local roster and rejects invalid names, invalid IDs and avatar paths",()=>{
  for(const nickname of ["0123456789@example.com","<b>me</b>","x".repeat(17),"\u202eZoé","0123456789"]){
    expect(()=>updatePlayer({nickname,avatar:avatars[1]})).toThrow();
  }
  expect(()=>updatePlayer({nickname:"A",avatar:"../../x"})).toThrow();
  expect(()=>playerStore("../")).toThrow();
  expect(()=>updatePlayer({id:"other",nickname:"A",avatar:avatars[1]})).toThrow();
  for(let i=1;i<6;i++)updatePlayer({nickname:"Alex "+i,avatar:avatars[i]});
  expect(players()).toHaveLength(6);
  expect(()=>updatePlayer({avatar:avatars[1],nickname:"Other"})).toThrow();
  const edited=updatePlayer({...players()[1],nickname:"Léo"});
  expect(players().find(p=>p.id===edited.id)?.nickname).toBe("Léo");
  vi.spyOn(Storage.prototype,"getItem").mockImplementation(()=>{throw Error("blocked");});
  expect(activePlayer()).toEqual(defaultPlayer);
  expect(players()).toEqual([defaultPlayer]);
});
