import { displayRun } from "./core/locale.js";
import { routeFor } from "./router.js";
import { gradeByWorld, prerequisites, forGrades } from "./core/catalog.js";
import { icon, button, tool, el, readJson, asset } from "./views/dom.js";
import { libraryShelf } from "./views/books.js";
import { openDialog, parents } from "./views/dialog.js";
import { grades, stories, refreshShelf, modeMenu, setReaderAccess, setup } from "./views/setup.js";
import { spread, puzzle, journey, results, updateClock, memoryPage } from "./views/play.js";
import { play, playCue, stopSound } from "./sound.js";
import { validateRelease } from "./release.js";
import { savedLanguage, languagePicker, soundButton, withDeadline, setTheme, bookmarkReader } from "./reader.js";

const main = document.querySelector("main");
// The optional root document and the nested entry always share one release pointer.
const mount = new URL(document.documentElement.dataset.novaMount==="nova"?"nova/":"./",document.baseURI);
const header = document.querySelector("header");
const modal = document.querySelector("dialog");
const notice = document.querySelector(".route-notice");
const recent = new Set();
// Reading access is per document. Never make it part of completed() or canPlay().
let reading=false;
const readingBar=el("div","reading-return");
readingBar.hidden=true;
header.after(readingBar);

function switchReading(active) {
  const grade=routeFor(location.hash,worlds).grade ?? world?.grade;
  reading=active;
  document.body.toggleAttribute("data-reading",reading);
  go(grade && location.hash!=="#/grades" && location.hash ? "grade/"+grade : "grades",true);
}

function mayOpenBook(id) {
  return reading || (canPlay(id) && canRead(id));
}
// Legacy "1" unlocks have no recorded finale. Keep the neutral ending until replay.
const tabBooks=new Map();
const bookKey=id=>progress?.bookKey?.(id)??"nova-quest:reader:v1:"+id;
function earnedEnding(id) {
  if(!config.digest)return null;
  if(tabBooks.has(id))return tabBooks.get(id)??null;
  try {
    const value=localStorage.getItem(bookKey(id));
    return value==="1" || /^finale-[1-5]$/.test(value) ? value : null;
  } catch { return null; }
}

function completed(id) {
  return Boolean(earnedEnding(id));
}

function canRead(id) {
  return !config.digest || completed(id);
}

function canPlay(id) {
  return prerequisites(id).every(canRead);
}

function unlockBook(id,image) {
  if(saveIssue && saveIssue!=="storage")return false;
  if(player && !progress.exists())return false;
  if(saveIssue==="storage"){tabBooks.set(id,image);return true;}
  try {
    localStorage.setItem(bookKey(id),image);
    tabBooks.delete(id);
  } catch { tabBooks.set(id,image); }
  return true;
}

let features={}, config, worlds=[], world, run, engine;
let progress, scoreViews, saved, requested, saveIssue;
let roster,playerViews,player,insights;

function usePlayer(next){
  progress=roster.playerStore(next.id);
  player=next;
  tabBooks.clear();
  recent.clear();
  requested=undefined;
  saved=undefined;
}

function switchPlayer(next){
  if(run || reading)return;
  usePlayer(next);
  go("grades",true);
}

function refreshPlayer(){
  if(!player || run || reading)return;
  const live=roster.players().find(p=>p.id===player.id);
  if(!live){
    if(modal.open)modal.close();
    switchPlayer(roster.defaultPlayer);
  }else if(live.nickname!==player.nickname || live.avatar!==player.avatar){
    player=live;
    if(main.querySelector(".welcome"))drawHeader();
  }
}
const canSave=()=>Boolean(progress && !reading);
function games(){
  if(!canSave())return [];
  return progress.savedGames(config).filter(g=>!g.worldId || canPlay(g.worldId));
}

function saveNotice(reason){
  saved=null;
  saveIssue=reason;
  const fr=language==="fr";
  notice.hidden=false;
  notice.lang=language;
  if(reason==="superseded"){
    notice.textContent=fr?"La partie a continué dans un autre onglet. Ici, tes réponses ne seront plus enregistrées.":
      "This game continued in another tab. Your answers here won't be saved.";
    return;
  }
  if(reason==="removed"){
    notice.textContent=fr?"Ce profil a été supprimé. Cette partie ne sera pas enregistrée.":
      "This player was removed. This game won't be saved.";
    return;
  }
  if(reason==="cleared"){
    notice.textContent=fr?"Les scores ont été effacés sur cet appareil. Cette partie ne sera pas enregistrée.":
      "Scores were cleared on this device. This game won't be saved.";
    return;
  }
  notice.textContent=fr?"Enregistrement impossible. Garde cet onglet ouvert.":
    "Could not save your game. Keep this tab open.";
}

function save(){
  if(!canSave() || !run || saved===null)return;
  const previous=saved;
  saved=progress.saveRun(config,run,previous);
  if(!saved)saveNotice(progress.checkpointConflict(previous)??"storage");
}

// A queued event may refer to an older game. Check the live slot before detaching.
window.addEventListener("storage",event=>{
  if(roster?.profileChanged(event.key))refreshPlayer();
  if(run && saved?.pending && (event.key===null || event.key.includes("nova-quest:game:") || roster?.profileChanged(event.key))){
    const problem=progress.checkpointConflict(saved);
    if(problem)saveNotice(problem);
  }
});

function requestResume(game){
  if(!canSave() || run)return;
  requested=game;
  go(game.mode==="quick"?"practice/"+game.grade:"setup/"+game.worldId+"/full");
}

function showSetup(mode){
  const view=setup(world,mode,launch);
  const section=view.querySelector(".config-body");
  const fr=language==="fr";
  const matching=games().filter(g=>g.mode===mode && g.grade===world.grade &&
    (mode==="quick" || g.worldId===world.id) && g.pending);
  if(canSave()){
    if(player)insights.suggestChallenge(section,progress,world.grade,fr);
    const warning=view.querySelector(".warning");
    warning.textContent=fr?"Ta progression est enregistrée dans ce navigateur.":
      "Progress saves in this browser.";
    if(matching.length){
      const actions=matching.map(g=>scoreViews.resumeButton(g,fr,()=>launch(g,g)));
      section.querySelector("fieldset").before(...actions);
      warning.textContent=fr?"Une nouvelle partie remplace la partie en cours de même difficulté.":
        "A new game replaces your saved game at that difficulty.";
      notice.hidden=true;
    }
  }
  committed(view);
  const resume=matching.find(g=>g.version===requested?.version);
  requested=undefined;
  if(resume)void launch(resume,resume);
}
let navigation, currentHash="", timer, lastTick;
const pauseReasons=new Set();
let loadingTimer;
let lastTap, touchPoint;

let language=savedLanguage(), registry=[], original, readerPage;

function localize(entry) {
  const localized=language==="fr" ? {...entry,...entry.fr,lang:"fr"} : entry;
  return {...localized,bilingual:features.bilingual};
}

function localizedStory(data,entry) {
  const {fr,...story}=data;
  if(language==="en")return {...story,...entry};
  // Never carry an English recording into a French scene.
  const translated=({image,speaker},copy)=>({image,speaker,...copy});
  return {...story,...entry,...fr,
    chapters:story.chapters.map((chapter,i)=>translated(chapter,fr.chapters[i])),
    ending:translated(story.ending,fr.ending),
    finales:story.finales?.map((ending,i)=>translated(ending,fr.finales[i])),
  };
}

function redrawStory(review){
  if(run?.mode==="quick")world={...world,lang:language};
  else world=localizedStory(original,worlds.find(w=>w.id===world.id));
  if(run){
    countTime();
    if(run.opened)run={...run,opened:worlds.find(w=>w.id===run.opened.id)};
    showRun(true);
    if(review)main.querySelector("details.review").open=true;
  }else{
    drawHeader(reading?"grade/"+world.grade:"story/"+world.id);
    showReader(readerPage,true);
  }
}

async function changeLanguage(value) {
  language=value;
  document.documentElement.lang=value;
  document.querySelector(".skip").textContent=value==="fr"?"Aller au jeu":"Skip to adventure";
  worlds=registry.map(localize);
  const challenge=main.querySelector("input[name=challenge]:checked")?.value;
  const timed=main.querySelector(".clock input")?.checked;
  const review=main.querySelector("details.review")?.open;
  if(run && saveIssue)saveNotice(saveIssue);
  if(run || (main.querySelector(".book-page") && mayOpenBook(world.id))){
    redrawStory(review);
  }else{
    await render();
    for(const radio of main.querySelectorAll("input[name=challenge]")){
      if(radio.value===challenge)radio.checked=true;
    }
    const clock=main.querySelector(".clock input");
    if(clock)clock.checked=Boolean(timed);
  }
  header.querySelector(".story-language")?.focus({preventScroll:true});
}

// Native tabbing can stop as soon as one edge of a tall control is visible.
main.addEventListener("focusin",({target})=>{
  if(!target.matches("button:focus-visible,input:focus-visible,summary:focus-visible"))return;
  (target.closest("label")||target).scrollIntoView({block:"nearest",inline:"nearest"});
});

// WebKit can move a touch-generated click onto a nearby control. Compare the
// physical points, even when the touch ended just outside the new button.
document.addEventListener("pointerup",event=>{
  touchPoint=event.isPrimary && event.pointerType==="touch" ?
    {clientX:event.clientX,clientY:event.clientY,timeStamp:event.timeStamp} : null;
},true);

// On short screens an answer can replace a navigation button under the fingertip.
// Guard only a repeated pointer click across views, never keyboard activation.
main.addEventListener("click",event=>{
  const point=touchPoint;
  touchPoint=null;
  const target=event.target.closest("button:enabled");
  if(!event.detail || !target || (!run && !target.matches(".configure .primary"))){
    lastTap=null;
    return;
  }
  const age=point && event.timeStamp-point.timeStamp;
  const {clientX:x,clientY:y,timeStamp:time}=point && age>=0 && age<500 ? point : event;
  const prior=lastTap;
  if(prior?.changed && time>=prior.time && time-prior.time<300 && Math.hypot(x-prior.x,y-prior.y)<=18){
    event.preventDefault();
    event.stopPropagation();
    return;
  }
  lastTap={x,y,time,changed:false};
},true);

// Keep the previous view still during a fetch. Only the header may change course.
function loading(message) {
  clearTimeout(loadingTimer);
  main.inert=Boolean(message);
  const picker=header.querySelector(".story-language");
  if(picker)picker.disabled=Boolean(message);
  const profile=header.querySelector(".player-switch");
  if(profile)profile.disabled=Boolean(message);
  const parent=header.querySelector(".parents");
  if(parent)parent.disabled=Boolean(message);
  if (!message) {
    main.removeAttribute("aria-busy");
    if(notice.dataset.loading){
      notice.textContent="";
      notice.hidden=true;
      delete notice.dataset.loading;
    }
    return;
  }
  main.setAttribute("aria-busy","true");
  loadingTimer=setTimeout(()=>{
    if(!notice.hidden)return;
    notice.lang=language;
    notice.dataset.loading="true";
    notice.hidden=false;
    notice.textContent=message;
  },250);
}

function committed(view) {
  loading();
  features.voice?.stopNarration();
  if(lastTap)lastTap.changed=true;
  main.lang=language;
  main.replaceChildren(view);
  const heading=main.querySelector("h1");
  document.title=(heading?.textContent ?? (language==="fr"?"Aventure":"Adventure"))+" | Nova Quest";
  window.scrollTo(0,0);
  const focus=main.querySelector(".feedback h2") || heading || main;
  focus.focus({preventScroll:true});
  if (focus.closest(".feedback")) focus.parentElement.scrollIntoView({block:"nearest"});
}

function parentControl(fr){
  const label=fr?"Parents":"For parents";
  const parent=button("pill parents",()=>{
    features.voice?.stopNarration();
    stopSound();
    const books=config.readingHash && !reading ? {hash:config.readingHash,open:()=>switchReading(true)} : null;
    const reset=canSave() && scoreViews.resetControl(fr,()=>{
      if(!progress.forgetGames())return false;
      if(!run)void render();
      return true;
    },player?playerViews.playerLabel(player,fr):null);
    parents(Boolean(config.digest),tabBooks.size>0,language,books,reset,features.bilingual,
      player && canSave()?insights.familyPanels(player,progress,fr):undefined);
  },icon("users-round"),el("span","",label));
  parent.title=label;
  parent.setAttribute("aria-label",label);
  return parent;
}

function addNavigation(children,back,fr){
  if(canSave() && !back && !run){
    if(player)children.push(playerViews.playerButton(player,worlds,language,switchPlayer));
    const label=fr?"Mes scores":"My scores";
    const scores=button("pill scores",()=>scoreViews.showScores(games(),worlds,language,requestResume,
      player?insights.scorePanels(player,progress,worlds,completed,fr):undefined),
      icon("trophy"),el("span","",label));
    scores.title=label;
    scores.setAttribute("aria-label",label);
    children.push(scores);
  }
  if (back) {
    const label=fr?"Retour":"Back";
    const btn=button("pill back",()=>go(back),icon("arrow-left"),el("span","",label));
    btn.setAttribute("aria-label",label);
    btn.lang=language;
    children.push(btn);
  }
  if ((back && back!=="grades") || run) children.push(tool("house",fr?"Choisir le niveau":"Choose grade",()=>go("grades")));
}

function drawHeader(back) {
  const children=[];
  const fr=language==="fr";
  readingBar.hidden=!reading;
  readingBar.replaceChildren();
  if(reading)readingBar.append(button("pill",()=>switchReading(false),icon("arrow-left"),fr?"Retour au jeu":"Back to game"));
  addNavigation(children,back,fr);
  children.push(el("span","push"));
  children.push(languagePicker(language,changeLanguage));
  if (run && run.state!=="results") {
    children.push(tool("pause","Pause",()=>pauseMenu()));
  } else {
    children.push(parentControl(fr));
  }
  if (window.AudioContext) children.push(soundButton(language,features.voice));
  header.lang=language;
  header.replaceChildren(...children);
}

function setPause(reason, paused) {
  if (paused) {
    if (!pauseReasons.size) countTime();
    // Checking elapsed time can finish the run before a requested dialog opens.
    if (reason==="dialog" && run?.state==="results") return false;
    if(run && !pauseReasons.size && run.state!=="results")save();
    pauseReasons.add(reason);
    features.voice?.stopNarration();
    stopSound();
  } else {
    pauseReasons.delete(reason);
    lastTick=performance.now();
  }
  return true;
}

function pauseMenu(destination) {
  if (!setPause("dialog",true)) return;
  const quick=run.mode==="quick";
  const fr=language==="fr";
  const activity=quick?"l’entraînement":"l’aventure";
  const name=quick?"practice":"adventure";
  const kept=canSave() && saved;
  const en=kept?"Your progress is saved on this device.":"Leaving will end this run. Your guest answers won't be saved.";
  const message=kept?"Ta partie est enregistrée sur cet appareil.":"Si tu quittes la partie, tes réponses ne seront pas conservées.";
  const exit=button("secondary",()=>{
    modal.close();
    endRun();
    go(destination || (world.id?"story/"+world.id:"grade/"+world.grade),true);
  },fr?"Quitter "+activity:"Leave "+name);
  if(fr)return openDialog(destination?"Quitter "+activity+" ?":(quick?"Entraînement en pause":"Aventure en pause"),
    el("div","copy",el("p","",message),exit),
    ()=>setPause("dialog",false),"Reprendre "+activity,"fr");
  const paused=quick?"Practice paused":"Adventure paused";
  openDialog(destination?"Leave this "+name+"?":paused,el("div","copy",
    el("p","",en),exit),
    ()=>setPause("dialog",false),"Back to "+name);
}

function endRun() {
  lastTap=null;
  clearInterval(timer);
  features.voice?.stopNarration();
  stopSound();
  pauseReasons.delete("dialog");
  if(run) {
    main.replaceChildren();
    header.replaceChildren();
  }
  run=null;
  if(player && !progress.exists())usePlayer(roster.defaultPlayer);
}

function countTime() {
  if (run?.state!=="question" || pauseReasons.size || !run.timed) return;
  const now=performance.now();
  run=engine.transition(run,{type:"tick",runId:run.id,slot:run.slot,ms:now-lastTick});
  lastTick=now;
  if(run.state==="results") showRun();
  else updateClock(run);
}

function go(path,replace=false) {
  const hash="#/"+path;
  if (run && run.state!=="results") return pauseMenu(path);
  if (run) endRun();
  if (replace || location.hash===hash) history.replaceState(null,"",hash);
  else history.pushState(null,"",hash);
  void render();
}

function setupState({worldId,grade,mode}) {
  return {setup:worldId?"#/setup/"+worldId+"/"+mode:"#/practice/"+grade};
}

function routeMessage(unavailable,locked,expired){
  const fr=language==="fr";
  if(unavailable)return fr?"Termine les aventures précédentes pour débloquer cette histoire.":"Finish the earlier Full Adventures to unlock this story.";
  if(locked)return fr?"Termine l’aventure complète pour débloquer ce livre.":"Finish this story's Full Adventure to unlock Story Only.";
  if(expired)return fr?"Cette partie est terminée. Commence une nouvelle partie.":"That guest run has ended. Start a new one.";
  return fr?"Cette page est indisponible. Choisis une aventure ici.":"That page isn't available. Choose an adventure here.";
}

function requestedRoute(expired){
  // History only holds a setup path. Resuming requires a separate local checkpoint.
  const prior = expired && typeof history.state?.setup==="string" && routeFor(history.state.setup,worlds);
  let route = routeFor(currentHash,worlds);
  if (prior?.page==="setup" || prior?.page==="practice") route={...prior,fallback:history.state.setup.slice(2)};
  if (route.page==="practice" && !config.digest) route={page:"grade",grade:route.grade,fallback:"grade/"+route.grade};
  if(reading && !["grades","grade","read"].includes(route.page)){
    const grade=route.grade ?? route.world?.grade;
    route=grade?{page:"grade",grade,fallback:"grade/"+grade}:{page:"grades",fallback:"grades"};
  }
  return route;
}

function resolveRoute() {
  const expired = ["#/play","#/results"].includes(currentHash);
  let route=requestedRoute(expired);
  const unavailable=route.world && !reading && !canPlay(route.world.id);
  if(unavailable) {
    const grade=route.world.grade;
    route={page:"grade",grade,fallback:"grade/"+grade};
  }
  const locked=route.page==="read" && !mayOpenBook(route.world.id);
  if (locked || (route.page==="setup" && !config.digest)) {
    route={page:"story",world:route.world,fallback:"story/"+route.world.id};
  }
  notice.hidden = !route.fallback;
  notice.textContent = "";
  if (route.fallback) {
    currentHash="#/"+route.fallback;
    history.replaceState(null,"",currentHash);
    notice.lang=language;
    notice.textContent=routeMessage(unavailable,locked,expired);
  }
  return route;
}

function failure() {
  drawHeader("grades");
  const fr=language==="fr";
  const heading=el("h1","",fr?"Impossible de charger cette aventure":"This adventure couldn't load");
  committed(el("section","results",heading,el("p","",fr?"Choisis une autre aventure ou réessaie.":"Choose another adventure or try again."),
    button("primary",()=>go("grades",true),fr?"Choisir le niveau":"Choose grade")));
}

function validateStory(data,w,route){
  if (data.id!==w.id || data.chapters.length!==8 || (config.digest && data.finales?.length!==5)) throw new Error("Story mismatch");
  if (route.page==="read" && data.chapters.some(c=>typeof c.readerText!=="string" || !c.readerText.trim())) {
    throw new Error("Incomplete reader");
  }
}

async function renderStory(route,signal){
  const w=route.world;
  if(!header.childElementCount)drawHeader("grade/"+w.grade);
  loading(language==="fr"?"Chargement de l’histoire…":"Loading story...");
  // The mode menu has just loaded and validated this exact story. Direct links
  // and retries still fetch it, and a launch always revalidates the bank.
  const fromMenu=route.page==="setup" && main.querySelector(".mode") && original?.id===w.id;
  const data=fromMenu?original:await withDeadline(request=>readJson("worlds/"+w.id+"/story.json",request),signal);
  if(signal.aborted) return;
  if (route.page==="read" ? !mayOpenBook(w.id) : !canPlay(w.id))return render();
  validateStory(data,w,route);
  original=data;
  world=localizedStory(data,w);
  if (route.page==="story") {
    drawHeader("grade/"+w.grade);
    committed(modeMenu(world,go,Boolean(config.digest),canRead(w.id)));
  } else if (route.page==="setup" && config.digest) {
    drawHeader("story/"+w.id);
    showSetup(route.mode);
  } else if (route.page==="read") {
    drawHeader(reading?"grade/"+w.grade:"story/"+w.id);
    showReader(route.chapter);
  } else go("story/"+w.id,true);
}

async function render() {
  features.voice?.stopNarration();
  navigation?.abort();
  loading();
  navigation=new AbortController();
  const {signal}=navigation;
  currentHash=location.hash;
  stopSound();
  try {
    const route=resolveRoute();
    setTheme(route.mode==="quick"?null:route.world);
    if (route.page==="grades") {
      drawHeader();
      committed(grades(worlds,go));
    } else if (route.page==="grade") {
      drawHeader("grades");
      committed(reading?libraryShelf(route.grade,worlds,go):
        stories(route.grade,worlds,go,Boolean(config.digest),completed,canRead));
    } else if (route.mode==="quick") {
      // Practice needs only a grade. Keep the originating menu for Back and reload.
      world=route.world??{grade:route.grade,id:null,lang:language,bilingual:features.bilingual};
      drawHeader(world.id?"story/"+world.id:"grade/"+world.grade);
      showSetup("quick");
    } else {
      await renderStory(route,signal);
    }
  } catch {
    if (!signal.aborted) failure();
  }
}

function showReader(i,refresh=false) {
  readerPage=i;
  if(i===8 && !refresh)playCue(world,8);
  const page=(n,restart=false)=>{
    bookmarkReader("#/read/"+world.id+"/"+(n+1),restart,navigation.signal,hash=>{currentHash=hash;});
    showReader(n);
  };
  const ending=i===8;
  const image=ending && earnedEnding(world.id);
  committed(spread(world,i,{voice:features.voice,
    previous:i>0?()=>page(i-1):null,ending,
    tier:ending ? world.finales?.findIndex(f=>f.image===image) : undefined,
    next:()=>{play(world.melody.slice(i,i+1),.2,world.wave);if(i===7) showReader(8);else page(i+1);},
    again:()=>page(0,true),exit:()=>go("grade/"+world.grade),
  }));
}

function matchesSetup(options,resume){
  if(reading || main.inert || options.grade!==world?.grade || !config.digest)return false;
  return options.worldId===world?.id || (resume && options.mode==="quick" && options.worldId===null);
}

function startGame(options,resume,session,bank){
  engine=session;
  if(resume && !games().some(g=>g.version===resume.version))return render();
  run=resume ? progress.restoreRun(resume,bank) :
    engine.startRun({...options,releaseId:config.releaseId,seen:recent,history:progress?.recent?.(options)},bank);
  if(resume && options.mode==="quick")world={id:null,grade:options.grade,lang:language,bilingual:features.bilingual};
  saveIssue=null;
  saved=resume;
  run.questions.forEach(q=>recent.add(q.familyId));
  notice.hidden=true;
  currentHash="#/play";
  history.replaceState(setupState(options),"",currentHash);
  showRun();
}

async function launch(options,resume) {
  if(!matchesSetup(options,resume))return;
  if(options.worldId && !canPlay(options.worldId))return render();
  loading(language==="fr"?"Chargement des questions…":"Loading puzzles...");
  const signal=navigation.signal;
  const previous=run;
  try {
    const {bank,session}=await withDeadline(async request=>{
      const [{loadBank},session]=await Promise.all([import("./core/bank.js"),import("./core/session.js")]);
      return {bank:await loadBank(config,request,mount,options),session};
    },signal);
    if (signal.aborted || previous!==run) return;
    if(options.worldId && !canPlay(options.worldId))return render();
    return startGame(options,resume,session,bank);
  } catch {
    if(!signal.aborted) {
      loading();
      if (run!==previous) endRun();
      const fr=language==="fr";
      openDialog(fr?"Questions indisponibles":"Puzzles unavailable",el("p","",fr?
        "Vérifie ta connexion et réessaie. Si les questions ont changé, actualise la page avant de rejouer.":
        "Check your connection and try again. If the puzzles have changed, refresh before your next run."),null,fr?"Retour":"Back",language);
    }
  }
}

function send({id,slot,state},type,choiceId) {
  if (run?.id!==id || run.slot!==slot || run.state!==state || pauseReasons.size) return;
  countTime();
  if (!run || run.state!==state) return;
  const completed=type==="continue" && (state==="chapter" || state==="feedback") && engine.closesChapter(run);
  const next=engine.transition(run,{type,choiceId,runId:run.id,slot:run.slot});
  if (run===next) return;
  run=next;
  if (type==="answer") play(run.answers.at(-1).correct?[523,659,784]:[392,440],.13,world.wave);
  if (completed && !world.route) {
    const count=engine.chapter(run)+(run.state==="ending"?1:0);
    play(world.melody.slice(0,count),.11,world.wave);
  }
  showRun();
}

function showEnding(i,next,refresh){
  // Only a completed Full Adventure can earn or replace a book ending.
  const tier=engine.endingIndex(run);
  if(!refresh){
    const nextStory=!canRead(run.worldId) && worlds.find(w=>w.grade===world.grade && !canPlay(w.id));
    const earned=unlockBook(run.worldId,world.finales[tier].image);
    run={...run,earned};
    if(earned && nextStory && canPlay(nextStory.id))run={...run,opened:nextStory};
    playCue(world,8);
  }
  committed(spread(world,i,{voice:features.voice,ending:true,report:next,tier}));
}

function visibleRun(){
  return features.bilingual?displayRun(run,language):run;
}

function showResults(){
  if(world.route)stopSound();
  currentHash="#/results";
  history.replaceState(setupState(run),"",currentHash);
  const replay=async btn=>{
    btn.disabled=true;
    const {worldId,grade,challenge,mode,timed}=run;
    await launch({worldId,grade,challenge,mode,timed});
    btn.disabled=false;
  };
  const scores=engine.result(run);
  const read=run.earned && mayOpenBook(world.id) && scores.unanswered===0 ? ()=>go("read/"+world.id+"/1") : null;
  const nextStory=run.opened && canPlay(run.opened.id) ? ()=>go("story/"+run.opened.id) : null;
  committed(results(world,visibleRun(),replay,()=>go("grade/"+world.grade),scores,{tier:engine.endingIndex(run),read,nextStory}));
}

function showRun(refresh=false) {
  clearInterval(timer);
  if(!refresh && (run.state!=="results" || saved?.pending))save();
  drawHeader();
  const i=engine.chapter(run);
  const dispatch=send.bind(null,run);
  const next=()=>dispatch("continue");
  switch (run.state) {
    case "intro":
      committed(spread(world,i,{voice:features.voice,next:()=>{stopSound();dispatch("begin");},intro:true}));
      if(!refresh)playCue(world,i);
      break;
    case "question":
    case "feedback":
      committed(puzzle(world,visibleRun(),dispatch,i,engine.closesChapter(run)));
      lastTick=performance.now();
      if(run.timed && run.state==="question") timer=setInterval(countTime,200);
      break;
    case "chapter":
      committed(journey(world,i,next,index=>{
        stopSound();
        openDialog(world.chapters[index].heading,memoryPage(world,index),null,language==="fr"?"Retour à l’aventure":undefined,language);
      },()=>dispatch("return")));
      break;
    case "ending":
      showEnding(i,next,refresh);
      break;
    case "results":
      showResults();
      break;
  }
}

function updateReaderAccess(){
  const btn=main.querySelector(".mode.reader");
  if(!btn || main.inert)return;
  const unlocked=canRead(world.id);
  if(btn.disabled===unlocked){
    setReaderAccess(btn,unlocked);
    notice.hidden=false;
    notice.lang=language;
    const earned=language==="fr"?"Lecture débloquée !":"Story Only unlocked!";
    const locked=language==="fr"?"Termine l’aventure complète pour débloquer ce livre.":"Finish Full Adventure to unlock Story Only.";
    notice.textContent=unlocked?earned:locked;
  }
}

// Reconcile the visible screen when another tab earns or clears a book.
window.addEventListener("storage",event=>{
  if(!config?.digest || main.inert || run || reading)return;
  const changed=event.key===null || worlds.some(w=>bookKey(w.id)===event.key);
  if(!changed)return;
  const shelf=main.querySelector(".stories");
  if(shelf){
    const grade=gradeByWorld[shelf.firstElementChild.dataset.world];
    refreshShelf(shelf,worlds.filter(w=>w.grade===grade),completed,canRead);
    return;
  }
  if(!world?.id || !main.querySelector(".configure,.spread"))return;
  if(!canPlay(world.id) || (main.querySelector(".spread") && !canRead(world.id)))return render();
  updateReaderAccess();
});

document.querySelector(".skip").addEventListener("click",e=>{e.preventDefault();main.focus();});
window.addEventListener("hashchange",()=>{
  if (!config) return;
  if (run && run.state!=="results") {
    const destination=location.hash.slice(2)||"grades";
    history.pushState(setupState(run),"",currentHash);
    if(!modal.open) pauseMenu(destination);
    return;
  }
  if (modal.open) modal.close();
  endRun();
  void render();
});
window.addEventListener("beforeunload",event=>{
  if (run && run.state!=="results" && !saved) {event.preventDefault();}
});
// Native print shortcuts and the toolbar must include missed puzzles, even when folded.
window.addEventListener("beforeprint",()=>{
  const review=main.querySelector(".results details.review:not([open])");
  if (!review) return;
  review.open=true;
  window.addEventListener("afterprint",()=>{review.open=false;},{once:true});
});
document.addEventListener("visibilitychange",()=>setPause("visibility",document.hidden));
window.addEventListener("pagehide",()=>{
  if(run && !pauseReasons.size && run.state==="question"){countTime();save();}
  reading=false;
  delete document.body.dataset.reading;
  navigation?.abort();
  if(modal.open)modal.close();
  loading();
  endRun();
});
window.addEventListener("pageshow",e=>{if(e.persisted)void (config?render():init());});

function checkSettings(settings){
  const versioned=asset("")!==mount.href;
  if(versioned && (!/^[a-f0-9]{64}$/.test(settings.assetId) ||
     asset("")!==new URL("v/"+settings.assetId+"/",mount).href))throw new Error("Asset version mismatch");
  const {grades,releaseId,rehearsal}=settings;
  if(typeof releaseId!=="string" || !Array.isArray(grades) || !grades.length || new Set(grades).size!==grades.length ||
      grades.some(g=>!Number.isInteger(g)||g<1||g>5) || typeof rehearsal!=="boolean")throw new Error("Invalid game settings");
  return validateRelease(settings,versioned,mount);
}

function availableWorlds(entries,settings){
  const {grades,digest}=settings;
  // A reader-only exhibit has no way to earn expansions. Keep it to the originals.
  const expected=forGrades(grades,Boolean(digest));
  const available=entries.filter(w=>grades.includes(w.grade) && (digest || !prerequisites(w.id).length));
  if (available.length!==expected.length ||
      available.some((w,i)=>expected[i]!==w.id || gradeByWorld[w.id]!==w.grade)) throw new Error("Story registry mismatch");
  return available;
}

async function init() {
  navigation=new AbortController();
  const {signal}=navigation;
  document.documentElement.lang=language;
  document.querySelector(".skip").textContent=language==="fr"?"Aller au jeu":"Skip to adventure";
  loading(language==="fr"?"Chargement…":"Loading adventures...");
  try {
    const [entries,settings]=await withDeadline(request=>Promise.all([
      readJson("data/worlds.json",request),readJson(new URL("data/catalog.json",mount),request),
    ]),signal);
    if(signal.aborted)return;
    features=checkSettings(settings);
    const available=availableWorlds(entries,settings);
    if(features.saveGames){
      [progress,scoreViews]=await Promise.all([import("./core/progress.js"),import("./views/scores.js")]);
      if(features.profiles){
        [roster,playerViews,insights]=await Promise.all([import("./core/players.js"),import("./views/players.js"),import("./views/insights.js")]);
        usePlayer(roster.activePlayer());
      }
      if(signal.aborted)return;
    }
    config={...settings,canMigrate:features.canMigrate};
    registry=available;
    worlds=registry.map(localize);
    await render();
  } catch {
    if(signal.aborted)return;
    config=null;
    worlds=[];
    const fr=language==="fr";
    committed(el("section","results",el("h1","",fr?"Impossible d’ouvrir Nova Quest":"Nova Quest couldn't load"),
      button("primary",()=>location.reload(),fr?"Réessayer":"Try again")));
  }
}
if(window.self===window.top)await init();
else document.body.replaceChildren();
