import { button, el, icon, title, guide, starRow } from "./dom.js";
import { prerequisites, badgeTarget, questionCount, starLevels, skills } from "../core/catalog.js";
import { strings } from "../core/locale.js";
import { cover, bookCards } from "./books.js";
export { cover, grades } from "./books.js";

function unlockTask(shelf,index,missing,t){
  if(index===2 && missing.length===2)return t.stories.finishFirstTwo;
  const number=index===2?shelf.findIndex(item=>item.id===missing[0])+1:index;
  return t.stories.finishStory(number);
}

function showCard(card,shelf,index,missing,finished,t){
  const locked=missing.length>0;
  card.disabled=locked;
  card.classList.toggle("finished",finished);
  const slot=card.querySelector(".slot");
  slot.replaceChildren(finished?icon("check"):String(index+1));
  if(finished)slot.append(el("span","sr",t.stories.storyComplete(index+1)));
  const status=card.querySelector(".story-status");
  if(locked) {
    const task=unlockTask(shelf,index,missing,t);
    status.replaceChildren(icon("lock"),el("span","sr",t.stories.locked),task);
  }else status.replaceChildren(icon("arrow-right"));
}

export function refreshShelf(choices, shelf, completed, accessible=completed) {
  const t=strings(shelf[0]?.lang);
  let done=0;
  for(const [index,w] of shelf.entries()){
    const card=choices.children[index];
    const missing=prerequisites(w.id).filter(id=>!accessible(id));
    const locked=missing.length>0;
    const finished=!locked && completed(w.id);
    if(finished)done++;
    showCard(card,shelf,index,missing,finished,t);
  }
  const count=choices.closest(".pick")?.querySelector(".completed-count");
  if(count)count.textContent=t.stories.completed(done,shelf.length);
}

export function stories(grade, worlds, go, playable=false, completed=()=>false, accessible=completed) {
  const shelf=worlds.filter(w=>w.grade===grade);
  const t=strings(shelf[0]?.lang);
  const choices=bookCards(shelf,w=>go("story/"+w.id),playable);
  const practice=playable && button("practice-link",()=>go("practice/"+grade),
    icon("zap"),el("strong","",t.modes.quick),el("span","",t.stories.practiceCount(shelf[0].bilingual)),icon("arrow-right"));
  const section=el("section","pick",
    el("div","shelf-top",el("div","",el("span","kicker",t.grade(grade),
      playable && el("span","completed-count")),title(t.stories.pickAdventure)),practice),choices);
  refreshShelf(choices,shelf,completed,accessible);
  return section;
}

const symbols={full:"map",reader:"book-open"};

export function setReaderAccess(btn, unlocked) {
  btn.disabled=!unlocked;
  const t=strings(btn.lang);
  btn.querySelector("small").textContent=unlocked?t.setup.modeCopy.reader:t.setup.readerTask;
  btn.lastElementChild.replaceWith(icon(unlocked?"chevron-right":"lock"));
}

export function modeMenu(world, go, playable, unlocked=false) {
  const t=strings(world.lang);
  const actions = el("div","mode-list");
  for (const [mode, symbol] of Object.entries(symbols)) {
    const next = mode === "reader" ? "read/"+world.id+"/1" : "setup/"+world.id+"/"+mode;
    const copy=!world.bilingual && mode==="full"?t.setup.fullEnglishPuzzles:t.setup.modeCopy[mode];
    const btn=button("mode",()=>go(next),icon(symbol),
      el("span","",el("strong","",t.modes[mode]),el("small","",copy)),icon("chevron-right"));
    btn.lang=world.lang||"en";
    btn.dataset.mode=mode;
    if(mode==="reader"){
      btn.classList.add("reader");
      if(playable && !unlocked)setReaderAccess(btn,false);
    } else if(!playable){
      btn.disabled=true;
      btn.querySelector("small").textContent=t.setup.inReview;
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
    el("div","config-top",el("span","kicker",strings(world.lang).grade(world.grade)),guide(world,"welcome")),
    title(heading), ...children));
}

function skillPicker(t){
  const picker=el("select");
  picker.name="focus";
  for(const skill of ["",...skills]){
    const option=el("option","",skill?t.skills[skill]:t.setup.mixed);
    option.value=skill;
    picker.append(option);
  }
  return picker;
}

export function setup(world, mode, start) {
  const quick=mode==="quick";
  const t=strings(world.lang);
  const picker=quick && skillPicker(t);
  const group=el("fieldset","options",el("legend","",t.setup.chooseChallenge));
  for (const [key, label] of Object.entries(t.levels)) {
    const radio=el("input");
    radio.type="radio";
    radio.name="challenge";
    radio.value=key;
    radio.checked=key==="standard";
    const hint=quick?t.levelHints[key]:t.endings.label(starLevels.indexOf(key)+3);
    group.append(el("label","level",radio,el("span","",el("strong","",label),el("small","",hint)),
      !quick && starRow(starLevels.indexOf(key)+1,t)));
  }
  const launch=button("primary",async btn=>{
    btn.disabled=true;
    await start({grade:world.grade, worldId:world.id, mode,...(picker?.value?{focus:picker.value}:{}),
      challenge:group.querySelector("input:checked").value, timed:!quick});
    btn.disabled=false;
  },quick?t.setup.startPractice:t.setup.startAdventure,icon("arrow-right"));
  const warning=el("small","warning",t.setup.guestWarning);
  if(quick) return el("section","configure practice-setup",configBody(
    el("div","practice-name",icon("zap"),t.grade(world.grade)),title(t.modes.quick),
    el("p","",t.setup.practiceSummary),
    el("label","skill-picker",el("strong","",icon("target"),t.setup.chooseSkill),picker),group,launch,warning));
  const target=t.setup.badgeGoal(badgeTarget(questionCount.full),questionCount.full);
  return layout(world,t.modes[mode],el("strong","world-name",world.title),
    el("div","badge-goal",icon("medal"),target),group,
    el("div","clock",icon("timer"),t.setup.timer),launch,warning);
}
