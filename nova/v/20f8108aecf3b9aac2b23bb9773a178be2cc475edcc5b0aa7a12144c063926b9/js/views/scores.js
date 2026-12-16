import { button, el, icon, image } from "./dom.js";
import { openDialog } from "./books.js";
import { levels, questionCount } from "../core/catalog.js";

import { frLevels } from "../core/locale.js";

export function resumeButton(game,fr,resume){
  const {pending,mode,challenge}=game;
  const answered=pending.picks.length;
  const total=questionCount[mode];
  const tag=(fr?frLevels:levels)[challenge];
  const line=answered+"/"+total+(fr?" · Score : ":" · Score: ")+pending.correct;
  return button("resume-game",()=>resume(game),icon("play"),
    el("span","",el("strong","",(fr?"Reprendre":"Resume")+" · "+tag),
      el("small","",line)),icon("chevron-right"));
}

function card(game,world,fr,resume){
  const {grade,challenge,mode,pending,last,best}=game;
  const total=questionCount[mode];
  const level=(fr?frLevels:levels)[challenge];
  const label=world?.title ?? (fr?"Entraînement":"Quick Practice");
  const art=world?"worlds/"+world.id+"/images/small.webp":"images/grade-"+grade+".webp";
  return el("li","saved-game",
    el("div","score-heading",image(art),el("div","",
      el("small","",(fr?"Niveau ":"Grade ")+grade+" · "+level),el("h3","",label))),
    last!==null && el("div","score-pair",
      el("span","",(fr?"Dernier score : ":"Last: ")+last+"/"+total),
      el("strong","",icon("star"),(fr?"Record : ":"Best: ")+best+"/"+total)),
    pending && resumeButton(game,fr,resume));
}

export function showScores(games,worlds,language,launch,wrap=body=>body){
  const fr=language==="fr";
  const dialog=document.querySelector("dialog");
  const resume=game=>{
    dialog.close();
    launch(game);
  };
  const list=el("ul","score-list");
  for(const game of games){
    const world=worlds.find(w=>w.id===game.worldId);
    list.append(card(game,world,fr,resume));
  }
  const empty=fr?"Pas encore de score sur cet appareil.":"No scores on this device yet.";
  openDialog(fr?"Mes scores":"My scores",wrap(games.length?list:el("p","",empty)),
    null,fr?"Retour":"Back",language);
}

export function resetControl(fr,forget,playerName=null){
  const box=el("div","score-reset");
  const clear=button("secondary",()=>{
    const confirm=button("secondary",()=>{
      const success=forget();
      const ok=fr?"Scores et parties en cours effacés.":"Scores and unfinished games cleared.";
      const failed=fr?"Effacement impossible.":"Could not clear scores.";
      box.replaceChildren(el("p","",success?ok:failed));
      document.querySelector("dialog .primary").focus();
    },fr?"Oui, effacer":"Yes, clear");
    const cancel=button("secondary",()=>{box.replaceChildren(...subject(),clear);clear.focus();},fr?"Annuler":"Cancel");
    const scope=playerName?(fr?"Effacer les scores, le bilan et les parties en cours de ce profil uniquement ? Les livres resteront débloqués.":
      "Clear scores, reports and unfinished games for this player only? Their books will stay unlocked."):null;
    box.replaceChildren(...subject(),el("p","",scope??(fr?
      "Effacer les scores et les parties en cours de ce navigateur ? Les livres débloqués resteront disponibles.":
      "Clear scores and unfinished games in this browser? Unlocked books will stay available.")),cancel,confirm);
    cancel.focus();
  },fr?"Effacer les scores et les parties":"Clear scores and saved games");
  const subject=()=>playerName?[el("strong","reset-owner",(fr?"Profil : ":"Player: ")+playerName)]:[];
  box.append(...subject(),clear);
  return box;
}
