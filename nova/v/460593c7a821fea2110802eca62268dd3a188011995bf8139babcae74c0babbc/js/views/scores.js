import { button, el, icon, image, timeLabel } from "./dom.js";
import { openDialog } from "./books.js";
import { savedTotal } from "../core/catalog.js";

import { strings } from "../core/locale.js";

export function resumeButton(game,language,resume){
  const t=strings(language);
  const {pending,mode,challenge}=game;
  const answered=pending.picks.length;
  const total=savedTotal(mode,pending.total);
  const tag=(game.focus?t.skills[game.focus]+" · ":"")+t.levels[challenge];
  const line=answered+"/"+total+t.scores.score+pending.correct;
  const clock=mode==="full" && Number.isFinite(pending.remaining) &&
    el("small","remaining",icon("timer"),t.scores.timeLeft(timeLabel(pending.remaining)));
  return button("resume-game",()=>resume(game),icon("play"),
    el("span","",el("strong","",t.scores.resume+" · "+tag),
      el("small","",line),clock),icon("chevron-right"));
}

function card(game,world,language,resume){
  const t=strings(language);
  const {grade,challenge,mode,pending,last,best}=game;
  const level=t.levels[challenge];
  const label=world?.title ?? t.scores.quickPractice+(game.focus?" · "+t.skills[game.focus]:"");
  const art=world?"worlds/"+world.id+"/images/small.webp":"images/grade-"+grade+".webp";
  return el("li","saved-game",
    el("div","score-heading",image(art),el("div","",
      el("small","",t.grade(grade)+" · "+level),el("h3","",label))),
    last!==null && el("div","score-pair",
      el("span","",t.scores.last+last+"/"+savedTotal(mode,game.lastTotal)),
      el("strong","",icon("chart-no-axes-combined"),t.scores.best+best+"/"+savedTotal(mode,game.bestTotal))),
    pending && resumeButton(game,language,resume));
}

export function scoreList(games,worlds,language,launch){
  const t=strings(language);
  const dialog=document.querySelector("dialog");
  const resume=game=>{
    dialog.close();
    launch(game);
  };
  const list=el("ul","score-list");
  for(const game of games){
    const world=worlds.find(w=>w.id===game.worldId);
    list.append(card(game,world,language,resume));
  }
  return games.length?list:el("p","",t.scores.empty);
}

export function showScores(games,worlds,language,launch){
  const t=strings(language);
  openDialog(t.app.myScores,scoreList(games,worlds,language,launch),null,t.back,language);
}

export function resetControl(language,forget,playerName=null){
  const t=strings(language);
  const box=el("div","score-reset");
  const clear=button("secondary",()=>{
    const confirm=button("secondary",()=>{
      const success=forget();
      box.replaceChildren(el("p","",success?t.scores.clearDone:t.scores.clearFailed));
      document.querySelector("dialog .primary").focus();
    },t.scores.confirmClear);
    const cancel=button("secondary",()=>{box.replaceChildren(...subject(),clear);clear.focus();},t.cancel);
    const scope=playerName?t.scores.clearPlayer:t.scores.clearBrowser;
    box.replaceChildren(...subject(),el("p","",scope),cancel,confirm);
    cancel.focus();
  },t.scores.clear);
  const subject=()=>playerName?[el("strong","reset-owner",t.scores.player+playerName)]:[];
  box.append(...subject(),clear);
  return box;
}
