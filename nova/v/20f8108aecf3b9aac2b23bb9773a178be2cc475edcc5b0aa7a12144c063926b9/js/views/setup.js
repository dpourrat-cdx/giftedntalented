import { button, el, icon, title, guide } from "./dom.js";
import { levels, modes, prerequisites } from "../core/catalog.js";
import { frLevels as frenchLevels, frModes as frenchModes } from "../core/locale.js";
import { cover, bookCards } from "./books.js";
export { cover, grades } from "./books.js";

function unlockTask(shelf,index,missing,fr){
  if(index===2 && missing.length===2)return fr?"Termine les histoires 1 et 2":"Finish stories 1 and 2";
  const number=index===2?shelf.findIndex(item=>item.id===missing[0])+1:index;
  return (fr?"Termine l’histoire ":"Finish story ")+number;
}

function showCard(card,shelf,index,missing,finished,fr){
  const locked=missing.length>0;
  card.disabled=locked;
  card.classList.toggle("finished",finished);
  const slot=card.querySelector(".slot");
  slot.replaceChildren(finished?icon("check"):String(index+1));
  if(finished)slot.append(el("span","sr",fr?"Histoire "+(index+1)+" terminée":"Story "+(index+1)+" complete"));
  const status=card.querySelector(".story-status");
  if(locked) {
    const task=unlockTask(shelf,index,missing,fr);
    status.replaceChildren(icon("lock"),el("span","sr",fr?"Verrouillée. ":"Locked. "),task);
  }else status.replaceChildren(icon("arrow-right"));
}

export function refreshShelf(choices, shelf, completed, accessible=completed) {
  const fr=shelf[0]?.lang==="fr";
  let done=0;
  for(const [index,w] of shelf.entries()){
    const card=choices.children[index];
    const missing=prerequisites(w.id).filter(id=>!accessible(id));
    const locked=missing.length>0;
    const finished=!locked && completed(w.id);
    if(finished)done++;
    showCard(card,shelf,index,missing,finished,fr);
  }
  const count=choices.closest(".pick")?.querySelector(".completed-count");
  if(count)count.textContent=fr?done+" / "+shelf.length+" terminées":done+" of "+shelf.length+" complete";
}

export function stories(grade, worlds, go, playable=false, completed=()=>false, accessible=completed) {
  const shelf=worlds.filter(w=>w.grade===grade);
  const fr=shelf[0]?.lang==="fr";
  const choices=bookCards(shelf,w=>go("story/"+w.id),playable);
  const practice=playable && button("practice-link",()=>go("practice/"+grade),
    icon("zap"),el("strong","",fr?"Entraînement":modes.quick),el("span","",fr?(shelf[0].bilingual?"8 questions":"8 questions en anglais"):"8 puzzles"),icon("arrow-right"));
  const section=el("section","pick",
    el("div","shelf-top",el("div","",el("span","kicker",(fr?"Niveau ":"Grade ")+grade,
      playable && el("span","completed-count")),title(fr?"Choisis ton aventure":"Pick your adventure")),practice),choices);
  refreshShelf(choices,shelf,completed,accessible);
  return section;
}

const choices = {
  full:["map","A story in 8 chapters, 64 puzzles and 5 possible endings"],
  reader:["book-open","About 10 minutes without puzzles"],
};
const frenchChoices={
  full:["map","8 chapitres, 64 questions et 5 fins possibles"],
  reader:["book-open","Environ 10 minutes, sans questions"],
};
const frenchHints={standard:"Une idée à la fois",advanced:"Relie deux idées","gifted-challenge":"Combine plusieurs indices"};
const hints = {
  standard:"One idea at a time",
  advanced:"Connect two ideas",
  "gifted-challenge":"Work through several clues",
};

export function setReaderAccess(btn, unlocked) {
  btn.disabled=!unlocked;
  const fr=btn.lang==="fr";
  const description=fr?frenchChoices.reader[1]:choices.reader[1];
  const task=fr?"Termine l’aventure complète pour lire le livre":"Finish Full Adventure to unlock";
  btn.querySelector("small").textContent=unlocked?description:task;
  btn.lastElementChild.replaceWith(icon(unlocked?"chevron-right":"lock"));
}

export function modeMenu(world, go, playable, unlocked=false) {
  const fr=world.lang==="fr";
  const labels=fr?frenchModes:modes;
  const actions = el("div","mode-list");
  for (const [mode, [symbol,copy]] of Object.entries(fr?frenchChoices:choices)) {
    const next = mode === "reader" ? "read/"+world.id+"/1" : "setup/"+world.id+"/"+mode;
    const btn=button("mode",()=>go(next),icon(symbol),
      el("span","",el("strong","",labels[mode]),el("small","",fr && !world.bilingual && mode==="full"?copy.replace("64 questions","64 questions en anglais"):copy)),icon("chevron-right"));
    btn.lang=world.lang||"en";
    btn.dataset.mode=mode;
    if(mode==="reader"){
      btn.classList.add("reader");
      if(playable && !unlocked)setReaderAccess(btn,false);
    } else if(!playable){
      btn.disabled=true;
      btn.querySelector("small").textContent=fr?"Questions en cours de révision":"Puzzles in review";
    }
    actions.append(btn);
  }
  return layout(world,world.title, actions);
}

function configBody(...children) {
  return el("div","config-body",...children);
}

function layout(world, heading, ...children) {
  return el("section","configure",cover(world),configBody(
    el("div","config-top",el("span","kicker",(world.lang==="fr"?"Niveau ":"Grade ")+world.grade),guide(world,"welcome")),
    title(heading), ...children));
}

export function setup(world, mode, start) {
  const quick=mode==="quick";
  const fr=world.lang==="fr";
  const group=el("fieldset","options",el("legend","",fr?"Choisis ta difficulté":"Choose your challenge"));
  for (const [key, label] of Object.entries(fr?frenchLevels:levels)) {
    const radio=el("input");
    radio.type="radio";
    radio.name="challenge";
    radio.value=key;
    radio.checked=key==="standard";
    group.append(el("label","level",radio,el("span","",el("strong","",label),el("small","",fr?frenchHints[key]:hints[key]))));
  }
  const clock=el("input");
  clock.type="checkbox";
  const adventure=fr?"Commencer":"Start adventure";
  const launch=button("primary",async btn=>{
    btn.disabled=true;
    await start({grade:world.grade, worldId:world.id, mode,
      challenge:group.querySelector("input:checked").value, timed:clock.checked});
    btn.disabled=false;
  },quick?(fr?"Commencer l’entraînement":"Start practice"):adventure,icon("arrow-right"));
  const warning=el("small","warning",fr?"Actualiser la page met fin à la partie.":"Guest play. Refreshing ends your run.");
  if(quick) return el("section","configure practice-setup",configBody(
    el("div","practice-name",icon("zap"),(fr?"Niveau ":"Grade ")+world.grade),title(fr?frenchModes.quick:modes.quick),
    el("p","",fr?"8 questions, une par compétence":"8 puzzles, one per skill"),group,launch,warning));
  return layout(world,fr?frenchModes[mode]:modes[mode],el("strong","world-name",world.title),group,
    el("label","clock",clock,fr?"Chronomètre de 32 minutes":"32-minute timer"),launch,warning);
}
