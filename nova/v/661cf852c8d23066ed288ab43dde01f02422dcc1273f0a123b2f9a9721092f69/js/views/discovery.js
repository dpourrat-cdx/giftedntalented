import { gradeByWorld, prerequisites, skills, savedTotal, badgeTarget, adventureEnding, starLevels } from "../core/catalog.js";
import { strings } from "../core/locale.js";
import { coachFor } from "../core/explorer.js";
import { asset, button, el, icon, image, starRow } from "./dom.js";
import { journey } from "./play.js";
import { openDialog } from "./books.js";
import { celebration, token, regionTabs, itemName, itemArt } from "./explorer.js";

const ids=Object.keys(gradeByWorld);
const models=ids.filter(id=>!prerequisites(id).length);
const trails=ids.filter(id=>prerequisites(id).length);
const directions=["grow","dig","trail","stack","rise","choir","map","rail","race","puppet","orbit","shine","brush",
  "fold","doors","flight","flow","pitch","lens","glass","dial","city","film","pulse","mirror"];
const skillIcons=["feather","calculator","shapes","layers","chart-no-axes-column","puzzle","layout-grid","brain"];

// The native control is the source of truth for resuming and switching languages.
export function practiceTiles(view,lang,preferred){
  const t=strings(lang);
  const select=view.querySelector("select[name=focus]");
  const grid=el("div","practice-tiles");
  grid.setAttribute("role","group");
  grid.setAttribute("aria-label",t.setup.chooseSkill);
  for(const [n,skill] of [...skills,""].entries()){
    const tile=button("skill-tile",()=>{
      if(select.value===skill)return;
      select.value=skill;
      select.dispatchEvent(new Event("change"));
    },icon(skill?skillIcons[n]:"sparkles"),skill?t.skills[skill]:t.setup.mixed);
    tile.value=skill;
    grid.append(tile);
  }
  const refresh=()=>{
    for(const tile of grid.children)tile.setAttribute("aria-pressed",String(tile.value===select.value));
  };
  select.addEventListener("change",refresh);
  if(skills.includes(preferred)){
    select.value=preferred;
    select.dispatchEvent(new Event("change"));
  }
  refresh();
  const label=view.querySelector(".skill-picker");
  select.hidden=true;
  label.replaceWith(el("div","skill-picker",label.querySelector("strong"),select),grid);
  view.querySelector("p").append(" · "+t.explorer.noStars);
  view.classList.add("focused-practice");
}

export function shelfTabs(view,worlds,grade,lang,choose){
  const tabs=regionTabs(worlds,strings(lang),grade,g=>{if(g!==grade)choose(g);});
  view.querySelector(".shelf-top").after(tabs);
  view.classList.add("atlas");
}

export function bookControls(view,world,i,best,tier,select,books){
  const t=strings(world.lang),x=t.explorer;
  const nav=el("div","book-ribbon",el("strong","",world.title));
  if(i!==8){
    const picker=el("select","choose-ending");
    picker.setAttribute("aria-label",t.endings.choose);
    for(let n=0;n<=best;n++){
      const option=el("option","",x.chooseEnding(n+1));
      option.value=String(n);
      option.selected=n===tier;
      picker.append(option);
    }
    picker.addEventListener("change",()=>select(Number(picker.value)));
    nav.append(el("span","explorer-select",picker,icon("chevron-right")));
  }
  nav.append(button("my-books",books,icon("library-big"),x.shelf));
  view.querySelector(".narrative").prepend(nav);
  view.querySelector(".actions").prepend(el("span","book-count",(i+1)+"/9"));
}

export function customizeSetup(view,world){
  const t=strings(world.lang);
  const body=view.querySelector(".config-body");
  body.querySelector(".kicker").append(" · "+t.modes.full);
  body.querySelector("h1").textContent=world.title;
  body.querySelector(".world-name").replaceWith(el("p","setup-mission",world.mission));
  const clock=body.querySelector(".clock");
  body.querySelector(".options").before(clock);
}

export function customizePuzzle(view,world,run,i,player,pause){
  const t=strings(world.lang);
  const feedback=view.querySelector(".feedback");
  if(feedback){
    const right=run.answers[run.slot].correct;
    feedback.classList.add(right?"affirm":"explain");
    if(right && player.nickname)feedback.querySelector("h2").replaceChildren(icon("circle-check"),t.explorer.great(player.nickname));
  }
  if(run.mode!=="full")return;
  const beat=world.chapters[i];
  const strip=view.querySelector(".scene-strip");
  strip.classList.add("chapter-strip");
  strip.querySelector("span").replaceWith(el("div","beat-caption",el("strong","",beat.heading),el("p","",beat.text)));
  const clock=view.querySelector("time");
  if(clock){
    const stop=button("pause-clock",pause,icon("timer"),icon("pause"));
    clock.replaceWith(stop);
    stop.lastElementChild.before(clock);
    stop.title=t.app.pause;
    stop.prepend(el("span","sr",t.app.pause+" "));
  }
}

export function showStars(shelf,store,lang){
  for(const card of shelf.querySelectorAll(".story")){
    card.querySelector(".story-stars")?.remove();
    const count=card.classList.contains("finished") && store.stars(card.dataset.world);
    if(count)card.querySelector(".story-copy").append(starRow(count,strings(lang)));
  }
}

function artwork(n,complete){
  const framed=el("span","world-model"+(n>=6?" second-sheet":""),
    el("span","model-ghost"),el("span","model-paint"));
  framed.style.setProperty("--col",n%3*50+"%");
  framed.style.setProperty("--row",Math.floor(n%6/3)*100+"%");
  if([1,3,5,9].includes(n))framed.classList.add("sideways");
  framed.style.setProperty("--mask",100-complete*12.5+"%");
  framed.setAttribute("aria-hidden","true");
  return framed;
}

function stageModel(world,n,complete,map){
  const stage=el("div","build-stage",artwork(n,complete));
  stage.style.setProperty("--backdrop",'url("'+asset("worlds/"+world.id+"/images/map.webp")+'")');
  const slots=el("div","model-steps");
  const reached=map.querySelectorAll(".station");
  for(const i of world.chapters.keys()){
    if(i>=complete){
      slots.append(el("span","",String(i+1)));
      continue;
    }
    const target=reached[i];
    const restore=button("",()=>target.click(),icon("check"));
    restore.title=target.title;
    restore.setAttribute("aria-label",target.title);
    slots.append(restore);
    target.addEventListener("click",()=>selectStep(restore));
  }
  function selectStep(node){
    for(const item of slots.querySelectorAll("button"))item.setAttribute("aria-pressed",String(item===node));
  }
  selectStep(slots.children[complete-1]);
  stage.append(slots);
  return stage;
}

function reveal(map,world,complete){
  const full=map.querySelector("img");
  const lit=full.cloneNode();
  lit.className="lit-map";
  lit.alt="";
  const sections=world.route?.slice(0,complete).map(([x,y])=>
    "radial-gradient(ellipse 31% 35% at "+x+"% "+y+"%,black 27%,transparent)");
  const motion=directions[ids.indexOf(world.id)];
  map.dataset.motion=motion;
  if(complete<8){
    const up=["grow","stack","rise","doors","flow","shine","puppet"].includes(motion);
    const sweep=["film","fold","rail","brush","city","pitch","pulse","glass","mirror","choir","map","dial","flight","trail"].includes(motion);
    const axis=up?"0deg":"90deg";
    lit.style.maskImage=sections && !up && !sweep?sections.join(","):
      "linear-gradient("+axis+",black "+(complete*12.5-4)+"%,transparent "+(complete*12.5+4)+"%)";
  }
  const path=map.querySelector(".story-route");
  if(path && complete>1){
    const route=path.querySelector("polyline").cloneNode();
    route.setAttribute("points",route.getAttribute("points").split(" ").slice(0,complete).join(" "));
    route.setAttribute("class","route-earned");
    route.setAttribute("pathLength","1");
    path.append(route);
  }
  full.classList.add("dim-map");
  full.after(lit);
}

function titleFor(world,t){
  const n=models.indexOf(world.id);
  return n<0?t.routeNames[trails.indexOf(world.id)]:t.builds[n];
}

export function decorateMap(view,world,complete,build=false){
  const t=strings(world.lang).explorer;
  const map=view.querySelector(".map-art");
  const n=models.indexOf(world.id);
  reveal(map,world,complete);
  const copy=view.querySelector(".map-copy");
  if(n<0){
    copy.prepend(el("strong","trail-label",icon(world.symbol),titleFor(world,t)));
    return;
  }
  const model=stageModel(world,n,complete,map);
  const tabs=el("div","discovery-tabs");
  tabs.setAttribute("role","group");
  tabs.setAttribute("aria-label",world.title);
  const toggle=visible=>{
    model.hidden=!visible;
    map.hidden=visible;
    tabs.firstElementChild.setAttribute("aria-pressed",String(visible));
    tabs.lastElementChild.setAttribute("aria-pressed",String(!visible));
  };
  tabs.append(button("",()=>toggle(true),icon("gem"),t.creation),button("",()=>toggle(false),icon("map"),t.route));
  copy.prepend(tabs);
  map.before(model);
  toggle(build);
}

function openProgress(world,complete,voice){
  voice?.stopNarration();
  const t=strings(world.lang);
  const current=complete-1;
  const copy=el("div","map-copy");
  const note=el("div","chapter-note");
  note.setAttribute("aria-live","polite");
  const recall=i=>{
    voice?.stopNarration();
    const beat=world.chapters[i];
    for(const station of view.querySelectorAll(".station")){
      station.setAttribute("aria-pressed",String(Number(station.dataset.station)===i+1));
    }
    note.replaceChildren(el("h3","",beat.heading),el("p","",beat.text),
      el("strong","",icon(world.symbol),beat.earned),el("p","",beat.close));
    const closing=voice?.closing?.(world,i);
    if(closing)note.append(closing);
  };
  const view=journey(world,current,()=>recall(current),recall);
  view.className="discovery-detail";
  const last=view.querySelector('[data-station="'+complete+'"]');
  last.title=world.location+" "+complete+": "+t.play.revisit(world.chapters[current].heading);
  last.setAttribute("aria-label",last.title);
  copy.append(el("strong","progress-total",complete+"/8 · "+world.collection),note);
  view.querySelector(".map-copy").replaceWith(copy);
  recall(current);
  decorateMap(view,world,complete,true);
  openDialog(titleFor(world,t.explorer),view,voice?.stopNarration,t.app.backToAdventure,world.lang);
}

export function addProgress(view,world,complete,voice){
  if(!complete)return;
  const x=strings(world.lang).explorer;
  const n=models.indexOf(world.id);
  const thumb=n<0?image("worlds/"+world.id+"/images/map.webp"):artwork(n,complete);
  const link=button("discovery-link",()=>openProgress(world,complete,voice),thumb,
    el("span","",el("strong","",titleFor(world,x)),el("small","",complete+"/8 · "+world.collection)),icon("chevron-right"));
  view.querySelector(".actions").before(link);
}

export function finale(view,world,run,player,voice){
  const x=strings(world.lang).explorer;
  if(run.earned){
    view.classList.add("earned-finale");
    view.querySelector(".prize").before(el("strong","victory",x.win(player.nickname)));
    view.append(celebration());
  }
  addProgress(view,world,8,voice);
}

function personalBest(previous,scores,lang){
  if(previous?.best==null||scores.unanswered)return null;
  const prior=savedTotal(previous.mode,previous.bestTotal);
  if(previous.best*scores.total>=scores.correct*prior)return null;
  return el("strong","beat-best",icon("trending-up"),lang.best,
    previous.bestTotal===scores.total && el("span","",lang.improved(scores.correct-previous.best)));
}

function tryNext(scores,t,practice){
  const x=t.explorer;
  const {strength,practice:focus}=coachFor(scores.bySkill);
  const near=!scores.unanswered && badgeTarget(scores.total)-scores.correct<=3;
  const good=scores.bySkill[strength];
  return el("div","encouragement",
    el("strong","",near?x.almost:x.keepGoing),
    scores.unanswered>0 && el("p","",x.tryAgain),
    good && good.total===good.correct && el("span","",icon("circle-check"),x.perfect(t.skills[strength])),
    focus && button("focus-practice",()=>practice(focus),icon("zap"),x.improve(t.skills[focus]),icon("arrow-right")));
}

export function finish(view,world,run,scores,{previous,store,practice,collection,wear}){
  const t=strings(world.lang);
  const x=t.explorer;
  const head=view.querySelector("h1");
  const personal=personalBest(previous,scores,x);
  if(personal)head.before(personal);
  if(run.earned){
    const stamp=button("earned-stamp",()=>collection("passport"),image("worlds/"+world.id+"/images/reward.webp"),
      el("span","",el("strong","",world.reward),starRow(starLevels.indexOf(run.challenge)+1,t)),icon("stamp"),x.passport);
    head.after(stamp);
  }else if(run.mode==="full" && (scores.unanswered || scores.correct<badgeTarget(scores.total))){
    const coaching=tryNext(scores,t,practice);
    (view.querySelector(".badge-goal")||view.querySelector(".counts")).after(coaching);
  }
  const actions=view.querySelector(".actions");
  if(run.mode==="full"){
    view.classList.add("adventure-results");
    const breakdown=view.querySelector(".summary-grid");
    const banner=world.finales[adventureEnding(run.challenge,scores)];
    if(!scores.unanswered){
      const scene=image("worlds/"+world.id+"/images/"+banner.image+".webp",banner.description);
      view.prepend(el("div","finish-scene",scene,el("strong","",banner.heading)));
    }
    const middle=view.querySelector(".counts");
    const book=actions.querySelector(".read-story");
    if(book)middle.before(book);
    const next=actions.querySelector(".next-story");
    if(next)middle.before(next);
    actions.after(breakdown);
    breakdown.before(middle);
  }
  showTreasure(actions,x,run.id,{store,collection,wear});
}

function showTreasure(actions,x,runId,{store,collection,wear}){
  const item=store.explorer.roundPrize(runId);
  const ready=store.explorer.status(store.history()).ready;
  if(ready || item){
    const label=el("span","",item&&el("strong","",x.newItem(itemName(x,item))),ready&&el("span","",x.chest));
    const open=ready?()=>collection("missions"):()=>wear(item);
    const prize=button("result-treasure",open,ready?token("chest"):itemArt(item),label,icon("chevron-right"));
    actions.after(prize);
  }
}
