import { definedLanguages, displayRun, strings, languages } from "./core/locale.js";
import { routeFor } from "./router.js";
import { gradeByWorld, prerequisites, forGrades, passesAdventure, focusFields } from "./core/catalog.js";
import { icon, button, tool, el, readJson, asset } from "./views/dom.js";
import { libraryShelf } from "./views/books.js";
import { openDialog, parents } from "./views/dialog.js";
import { grades, stories, refreshShelf, unlockTask, readerChoice, modeMenu, setReaderAccess, setup } from "./views/setup.js";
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

// Old books may predate stars or only remember the most recent replay.
// Keep access, but never infer a completion from a score or a reading pass.
function bestEnding(id){
  const savedEnding=earnedEnding(id);
  if(!savedEnding)return null;
  const stars=progress?.stars?.(id)??0;
  return Math.max(2,stars+1,Number(savedEnding.at(-1))-1);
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
let roster,playerViews,player,insights,explorer,discovery;
let visit,requestedFocus,previousScore;
let questionApi, pendingLaunch, pendingRequest;

function usePlayer(next){
  visit=requestedFocus=previousScore=undefined;
  progress=roster.playerStore(next.id);
  player=next;
  tabBooks.clear();
  recent.clear();
  requested=undefined;
  saved=undefined;
}

function switchPlayer(next){
  if(run || reading)return;
  // Editing or reselecting the same explorer is still the same visit.
  if(player?.id===next.id)player=next;
  else usePlayer(next);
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
  const t=strings(language).app;
  notice.hidden=false;
  notice.lang=language;
  const messages={superseded:t.saveSuperseded,removed:t.saveRemoved,cleared:t.saveCleared};
  notice.textContent=Object.hasOwn(messages,reason)?messages[reason]:t.saveFailed;
}

function save(){
  // While the completion lock is queued, keep final feedback resumable.
  // Pause and visibility events must not commit a score before its book.
  if(!canSave() || !run || saved===null || run.earned===null)return;
  const previous=saved;
  saved=progress.saveRun(config,run,previous);
  if(!saved)saveNotice(progress.checkpointConflict(previous)??"storage");
}

// A queued event may refer to an older game. Check the live slot before detaching.
window.addEventListener("storage",event=>{
  if(roster?.profileChanged(event.key))refreshPlayer();
  if(pendingLaunch && !pendingLaunch.valid()){
    pendingLaunch=null;
    void render();
  }
  if(run && saved?.pending && (event.key===null || event.key.includes("nova-quest:game:") || roster?.profileChanged(event.key))){
    const problem=progress.checkpointConflict(saved);
    if(problem)saveNotice(problem);
  }
});

function requestResume(game){
  if(!canSave() || (run && run.state!=="results"))return;
  requested=game;
  go(game.mode==="quick"?"practice/"+game.grade:"setup/"+game.worldId+"/full");
}

function bindResumeButtons(section,matching,warning,writable,t){
  const picker=section.querySelector("select[name=focus]");
  const updateResumes=()=>{
    section.querySelectorAll(".resume-game").forEach(btn=>btn.remove());
    const actions=matching.filter(g=>g.focus===(picker?.value||undefined))
      .map(g=>scoreViews.resumeButton(g,language,()=>launch(g,g)));
    section.querySelector("fieldset").before(...actions);
    if(writable)warning.textContent=actions.length?t.replacesSaved:t.progressSaved;
  };
  if(picker){
    picker.value=matching[0].focus??"";
    picker.addEventListener("change",updateResumes);
  }
  updateResumes();
}

function setupForPlayer(view,section,mode){
  insights.suggestChallenge(section,progress,world.grade,language);
  if(mode==="quick"){
    discovery.practiceTiles(view,language,requestedFocus);
    requestedFocus=undefined;
    return;
  }
  view.classList.add("direct-adventure");
  section.querySelector(".primary").dataset.mode="full";
  discovery.customizeSetup(view,world);
  section.append(readerChoice(world,go,canRead(world.id)));
}

function showSetup(mode,preferredLevel){
  const view=setup(world,mode,launch);
  const section=view.querySelector(".config-body");
  const t=strings(language).app;
  const matching=games().filter(g=>g.mode===mode && g.grade===world.grade &&
    (mode==="quick" || g.worldId===world.id) && g.pending);
  if(canSave()){
    const warning=view.querySelector(".warning");
    const writable=progress.canPersist();
    if(writable)warning.textContent=t.progressSaved;
    if(matching.length){
      bindResumeButtons(section,matching,warning,writable,t);
      notice.hidden=true;
    }
    if(player)setupForPlayer(view,section,mode);
  }
  if(preferredLevel){
    for(const radio of section.querySelectorAll("input[name=challenge]")){
      if(radio.value===preferredLevel)radio.checked=true;
    }
  }
  committed(view);
  const resume=matching.find(g=>g.version===requested?.version);
  requested=undefined;
  if(resume)void launch(resume,resume);
}
let navigation, currentHash="", timer, lastTick;
const pauseReasons=new Set();
const correctFeedbackMs=700;
let advanceTimer;
let loadingTimer;
let lastTap, touchPoint;

let language=savedLanguage(), registry=[], original, readerPage, suspendedLanguage;

function localize(entry) {
  const localized=language==="en" ? entry : {...entry,...entry[language],lang:language};
  return {...localized,bilingual:features.bilingual};
}

function localizedStory(data,entry) {
  // A story keeps each translation under its language code.
  const story=Object.fromEntries(Object.entries(data).filter(([key])=>!definedLanguages.includes(key)));
  if(language==="en")return {...story,...entry};
  const copy=data[language];
  // Only the translated prose, not a language switch on a menu, selects its soundtrack.
  const translated=({image,speaker},text)=>({image,speaker,...text});
  return {...story,...entry,...copy,recordingLocale:language,
    chapters:story.chapters.map((chapter,i)=>translated(chapter,copy.chapters[i])),
    ending:translated(story.ending,copy.ending),
    finales:story.finales?.map((ending,i)=>translated(ending,copy.finales[i])),
  };
}

function redrawStory(review){
  if(run?.mode==="quick")world={...world,lang:language};
  else world=localizedStory(original,worlds.find(w=>w.id===world.id));
  if(run){
    countTime();
    if(run.opened)run={...run,opened:worlds.find(w=>w.id===run.opened.id)};
    showRun(true);
    if(run.pendingAction)checking(run);
    if(review)main.querySelector("details.review").open=true;
  }else{
    drawHeader(reading?"grade/"+world.grade:"story/"+world.id);
    showReader(readerPage,true,readerTier);
  }
}

// US12: a guest API game offers only interface languages that its release
// (and, during a run, the run itself) enables. Same rule as
// core/api-locale.js playableLanguages (inlined: the static reader build
// does not ship API modules). The browser language test covers this path.
function playable(){
  if(!features.guestApi)return languages;
  return languages.filter(code=>config?.locales?.includes(code) && (!run?.receipt || run.locales.includes(code)));
}

// Show a guest API game in one playable language, never mixed. The saved
// preference is kept for when that language becomes available.
function ensurePlayable(){
  const allowed=playable();
  if(allowed.includes(language))return true;
  const next=allowed.includes("en")?"en":allowed[0];
  if(!next)return false;
  if(run)suspendedLanguage=language;
  language=next;
  document.documentElement.lang=next;
  document.querySelector(".skip").textContent=strings(next).app.skip;
  worlds=registry.map(localize);
  return true;
}

async function changeLanguage(value) {
  if(value===language || !playable().includes(value))return;
  suspendedLanguage=undefined;
  language=value;
  document.documentElement.lang=value;
  document.querySelector(".skip").textContent=strings(value).app.skip;
  worlds=registry.map(localize);
  const challenge=main.querySelector("input[name=challenge]:checked")?.value;
  const focus=main.querySelector("select[name=focus]")?.value;
  const review=main.querySelector("details.review")?.open;
  if(run && saveIssue)saveNotice(saveIssue);
  if(run || (main.querySelector(".book-page") && mayOpenBook(world.id))){
    redrawStory(review);
  }else{
    await render();
    const picker=main.querySelector("select[name=focus]");
    if(picker && focus!==undefined){
      picker.value=focus;
      picker.dispatchEvent(new Event("change"));
    }
    for(const radio of main.querySelectorAll("input[name=challenge]")){
      if(radio.value===challenge)radio.checked=true;
    }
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
  document.title=(heading?.textContent ?? strings(language).app.adventure)+" | Nova Quest";
  window.scrollTo(0,0);
  const focus=main.querySelector(".feedback h2") || heading || main;
  focus.focus({preventScroll:true});
  if (focus.closest(".feedback")) focus.parentElement.scrollIntoView({block:"nearest"});
}

function parentControl(){
  const label=strings(language).parentsButton;
  const parent=button("pill parents",()=>{
    features.voice?.stopNarration();
    stopSound();
    const books=config.readingHash && !reading ? {hash:config.readingHash,open:()=>switchReading(true)} : null;
    const reset=canSave() && scoreViews.resetControl(language,()=>{
      if(!progress.forgetGames())return false;
      if(!run)void render();
      return true;
    },player?playerViews.playerLabel(player,language):null);
    parents(Boolean(config.digest),tabBooks.size>0,language,books,reset,{
      bilingual:features.bilingual,online:Boolean(features.guestApi),
      wrap:player && canSave()?insights.familyPanels(player,progress,language,
        ()=>scoreViews.scoreList(games(),worlds,language,requestResume)):undefined,
    });
  },icon("users-round"),el("span","",label));
  parent.title=label;
  parent.setAttribute("aria-label",label);
  return parent;
}

function showCollection(page,grade,item){
  features.voice?.stopNarration();
  if(!player)return scoreViews.showScores(games(),worlds,language,requestResume);
  const t=strings(language);
  const leave=path=>{modal.close();go(path);};
  const actions={
    page,item,grade:grade??games().find(g=>g.worldId && completed(g.worldId))?.grade,
    portrait:explorer.dressed(player,progress.explorer.look()),ending:bestEnding,
    lock(w,missing){
      const shelf=worlds.filter(item=>item.grade===w.grade);
      return unlockTask(shelf,shelf.indexOf(w),missing,strings(language));
    },
    open:w=>leave("setup/"+w.id+"/full"),
    read:w=>leave("read/"+w.id+"/1"),
    practice:g=>leave("practice/"+g),
    saved(){
      modal.close();
      if(run)go("grades");
      else if(main.querySelector(".base-camp"))void render();
    },
  };
  const body=insights.collectionPanel(player,progress,worlds,completed,language,actions);
  openDialog(t.app.myCollection,body,null,t.back,language);
}

function showExplorer(page){
  visit.page=page;
  void render();
}

function exploreNav(children,t){
  const {draft,page}=visit;
  if(page==="gift"){
    children.push(button("pill season",()=>{
      draft.winter=!draft.winter;
      void render();
      header.querySelector(".season")?.focus({preventScroll:true});
    },icon(draft.winter?"sun":"snowflake"),draft.winter?t.explorer.sunny:t.explorer.winter));
  }else{
    children.push(button("pill back",()=>showExplorer("gift"),icon("arrow-left"),t.back));
  }
}

function addNavigation(children,back,t){
  if(canSave() && !back && !run){
    if(player){
      children.push(playerViews.playerButton(player,worlds,language,switchPlayer,explorer.dressed(player,progress.explorer.look())));
    }
    const label=player?t.app.myCollection:t.app.myScores;
    const scores=button("pill scores",()=>showCollection(),
      icon(player?"medal":"trophy"),el("span","",label));
    scores.title=label;
    scores.setAttribute("aria-label",label);
    children.push(scores);
  }
  if (back) {
    const label=t.back;
    const btn=button("pill back",()=>{
      if(run && run.state!=="results")pauseMenu(back,true);
      else go(back);
    },icon("arrow-left"),el("span","",label));
    btn.title=label;
    btn.setAttribute("aria-label",label);
    btn.lang=language;
    children.push(btn);
  }
  if ((back && back!=="grades") || run) children.push(tool("house",t.chooseGrade,()=>go("grades")));
}

function drawHeader(back) {
  const children=[];
  const t=strings(language);
  readingBar.hidden=!reading;
  readingBar.replaceChildren();
  if(reading)readingBar.append(button("pill",()=>switchReading(false),icon("arrow-left"),t.app.backToGame));
  if(visit)exploreNav(children,t);
  else addNavigation(children,back,t);
  children.push(el("span","push"),languagePicker(language,changeLanguage,playable()));
  if (run && run.state!=="results") {
    children.push(tool("pause",t.app.pause,()=>pauseMenu()));
  } else if(!visit){
    children.push(parentControl());
  }
  if (window.AudioContext) children.push(soundButton(language,features.voice));
  header.lang=language;
  header.replaceChildren(...children);
}

// Start the delay only once graded feedback is visible.
function scheduleAdvance(){
  clearTimeout(advanceTimer);
  if(run?.state!=="feedback" || !run.answers[run.slot]?.correct || document.hidden || pauseReasons.size)return;
  const current=run;
  advanceTimer=setTimeout(()=>{
    if(run===current && !document.hidden && !modal.open)send(current,"continue");
  },correctFeedbackMs);
}

function setPause(reason, paused) {
  if (paused) {
    if (!pauseReasons.size) countTime();
    // Checking elapsed time can finish the run before a requested dialog opens.
    if (reason==="dialog" && (run?.state==="results" || run?.pendingAction?.type==="timeout")) return false;
    if(run && !pauseReasons.size && run.state!=="results")save();
    pauseReasons.add(reason);
    clearTimeout(advanceTimer);
    features.voice?.stopNarration();
    stopSound();
  } else {
    pauseReasons.delete(reason);
    lastTick=performance.now();
    scheduleAdvance();
  }
  return true;
}

function pauseMenu(destination,back=false) {
  if (!setPause("dialog",true)) return;
  const pausedRun=run;
  if(pausedRun.pendingAction){
    pendingRequest=null;
    questionApi.cancel();
    loading();
  }
  const quick=run.mode==="quick";
  const t=strings(language).pause;
  const kept=canSave() && saved;
  // Back can leave in one tap only after the checkpoint was saved.
  if(back && kept){
    endRun();
    go(destination,true);
    return;
  }
  const exit=button("secondary",()=>{
    modal.close();
    endRun();
    go(destination || (world.id?"story/"+world.id:"grade/"+world.grade),true);
  },t.leave(quick));
  openDialog(destination?t.leaveTitle(quick):t.paused(quick),
    el("div","copy",el("p","",kept?t.saved:t.unsaved),exit),
    ()=>{
      setPause("dialog",false);
      if(run===pausedRun && pausedRun.pendingAction)void finishAction(pausedRun);
    },t.resume(quick),language);
}

function endRun() {
  clearTimeout(advanceTimer);
  pendingRequest=null;
  questionApi?.cancel();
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
  if(suspendedLanguage){
    language=suspendedLanguage;
    suspendedLanguage=undefined;
    document.documentElement.lang=language;
    document.querySelector(".skip").textContent=strings(language).app.skip;
    worlds=registry.map(localize);
  }
  if(player && !progress.exists())usePlayer(roster.defaultPlayer);
}

function countTime() {
  if (run?.state!=="question" || pauseReasons.size || !run.timed || run.pendingAction) return;
  if (run.receipt && offline) return;
  const now=performance.now();
  run=engine.transition(run,{type:"tick",runId:run.id,slot:run.slot,ms:now-lastTick});
  lastTick=now;
  if(run.receipt && run.remaining===0)void queueAction("timeout");
  else if(run.state==="results") showRun();
  else updateClock(run);
}

function go(path,replace,preferredLevel) {
  const hash="#/"+path;
  if (run && run.state!=="results") return pauseMenu(path);
  if (run) endRun();
  if (replace || location.hash===hash) history.replaceState(null,"",hash);
  else history.pushState(null,"",hash);
  void render(preferredLevel);
}

function setupState({worldId,grade,mode}) {
  return {setup:worldId?"#/setup/"+worldId+"/"+mode:"#/practice/"+grade};
}

function routeMessage(unavailable,locked,expired){
  const t=strings(language).app;
  if(unavailable)return t.routeUnavailable;
  if(locked)return t.routeLocked;
  if(expired)return t.routeExpired;
  return t.routeMissing;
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
  const t=strings(language);
  const heading=el("h1","",t.app.storyFailed);
  committed(el("section","results",heading,el("p","",t.app.storyFailedHelp),
    button("primary",()=>go("grades",true),t.chooseGrade)));
}

function validateStory(data,w,route){
  if (data.id!==w.id || data.chapters.length!==8 || (config.digest && data.finales?.length!==5)) throw new Error("Story mismatch");
  for(const code of playable()){
    if(code==="en")continue;
    const copy=data[code];
    if(!copy?.ending?.heading || copy.chapters?.length!==8 ||
       copy.chapters.some(c=>!c.heading?.trim() || !c.readerText?.trim()) ||
       (config.digest && (copy.finales?.length!==5 || copy.finales.some(f=>!f.heading?.trim()))))
      throw new Error("Incomplete translation");
  }
  if (route.page==="read" && data.chapters.some(c=>typeof c.readerText!=="string" || !c.readerText.trim())) {
    throw new Error("Incomplete reader");
  }
}

async function renderStory(route,signal,preferredLevel){
  const w=route.world;
  if(!header.childElementCount)drawHeader("grade/"+w.grade);
  loading(strings(language).app.loadingStory);
  // The mode menu has just loaded and validated this exact story. Direct links
  // and retries still fetch it, and a launch always revalidates the bank.
  const fromMenu=route.page==="setup" && main.querySelector(".mode") && original?.id===w.id;
  const data=fromMenu?original:await withDeadline(request=>readJson("worlds/"+w.id+"/story.json",request),signal);
  if(signal.aborted) return;
  if (route.page==="read" ? !mayOpenBook(w.id) : !canPlay(w.id))return render();
  validateStory(data,w,route);
  original=data;
  world=localizedStory(data,w);
  showStoryPage(route,preferredLevel);
}

function showStoryPage(route,preferredLevel){
  const w=route.world;
  if (route.page==="story") {
    drawHeader("grade/"+w.grade);
    committed(modeMenu(world,go,Boolean(config.digest),canRead(w.id)));
  } else if (route.page==="setup" && config.digest) {
    drawHeader(player && route.mode==="full"?"grade/"+w.grade:"story/"+w.id);
    showSetup(route.mode,preferredLevel);
  } else if (route.page==="read") {
    drawHeader(reading?"grade/"+w.grade:"story/"+w.id);
    showReader(route.chapter);
  } else go("story/"+w.id,true);
}

function home(){
  if(visit)return explorer.introduction({...visit,player,worlds,language,store:progress,
    show:showExplorer,update:next=>{player=next;},
    done:()=>{visit=undefined;go("grades",true);}});
  const view=grades(worlds,go);
  if(!player || reading)return view;
  return explorer.baseCamp(view,{language,store:progress,passport:()=>showCollection("passport")});
}

function shelfFor(grade){
  if(reading)return libraryShelf(grade,worlds,go);
  const open=path=>go(player && path.startsWith("story/")?"setup/"+path.slice(6)+"/full":path);
  const view=stories(grade,worlds,open,Boolean(config.digest),completed,canRead);
  if(player){
    discovery.shelfTabs(view,worlds,grade,language,next=>go("grade/"+next));
    discovery.showStars(view,progress,language);
  }
  return view;
}

function applyScene(route){
  if(reading || route.page!=="grades")visit=undefined;
  if(player && !reading && ["grades","grade"].includes(route.page)){
    document.body.dataset.sky=visit?.draft.winter?"winter":progress.explorer.look().sky;
  }else delete document.body.dataset.sky;
  if(visit)document.body.dataset.visit=visit.page;
  else delete document.body.dataset.visit;
  setTheme(route.mode==="quick"?null:route.world);
}

async function render(preferredLevel) {
  pendingLaunch=null;
  features.voice?.stopNarration();
  navigation?.abort();
  loading();
  navigation=new AbortController();
  const {signal}=navigation;
  currentHash=location.hash;
  stopSound();
  try {
    const route=resolveRoute();
    applyScene(route);
    if (route.page==="grades") {
      drawHeader();
      committed(home());
    } else if (route.page==="grade") {
      drawHeader("grades");
      committed(shelfFor(route.grade));
    } else if (route.mode==="quick") {
      // Practice needs only a grade. Keep the originating menu for Back and reload.
      world=route.world??{grade:route.grade,id:null,lang:language,bilingual:features.bilingual};
      drawHeader(world.id?"story/"+world.id:"grade/"+world.grade);
      showSetup("quick",preferredLevel);
    } else {
      await renderStory(route,signal,preferredLevel);
    }
  } catch {
    if (!signal.aborted) failure();
  }
}

let readerTier;
function showReader(i,refresh,selected) {
  readerPage=i;
  if(i===8 && !refresh)playCue(world,8);
  const page=(n,restart=false)=>{
    bookmarkReader("#/read/"+world.id+"/"+(n+1),restart,navigation.signal,hash=>{currentHash=hash;});
    showReader(n,false,restart?undefined:readerTier);
  };
  const ending=i===8;
  const best=bestEnding(world.id);
  readerTier=best!==null && Number.isInteger(selected) && selected>=0 && selected<=best ? selected : best;
  const selectEnding=tier=>{
    if(!mayOpenBook(world.id))return render();
    if(tier!==readerTier && tier>=0 && tier<=best){
      if(ending)showReader(8,true,tier);
      else readerTier=tier;
    }
  };
  const view=spread(world,i,{voice:features.voice,
    previous:i>0?()=>page(i-1):null,ending,
    tier:readerTier,best,selectEnding,
    next:()=>{play(world.melody.slice(i,i+1),.2,world.wave);if(i===7) showReader(8,false,readerTier);else page(i+1);},
    again:()=>page(0,true),exit:()=>go("grade/"+world.grade),
  });
  if(player && !reading && best!==null)discovery.bookControls(view,world,i,best,readerTier,selectEnding,
    ()=>showCollection("shelf",world.grade));
  committed(view);
}

function matchesSetup(options,resume){
  if(reading || main.inert || options.grade!==world?.grade || !config.digest)return false;
  return options.worldId===world?.id || (resume && options.mode==="quick" && options.worldId===null);
}

function installGame(options,resume,session,next){
  previousScore=games().find(g=>g.grade===options.grade && g.mode===options.mode &&
    g.challenge===options.challenge && (options.mode==="quick"?g.focus===options.focus:g.worldId===options.worldId));
  engine=session;
  run=next;
  if(run.receipt && !ensurePlayable()){endRun();return render();}
  if(run.receipt && options.mode==="full" && suspendedLanguage)
    world=localizedStory(original,worlds.find(w=>w.id===options.worldId));
  if((resume || run.receipt) && options.mode==="quick")world={id:null,grade:options.grade,lang:language,bilingual:features.bilingual};
  saveIssue=null;
  saved=resume;
  if(!run.receipt)run.questions.forEach(q=>recent.add(q.familyId));
  notice.hidden=true;
  currentHash="#/play";
  history.replaceState(setupState(options),"",currentHash);
  showRun();
  if(run.pendingAction)void finishAction(run);
}

function launchSnapshot(options,resume) {
  const {grade,mode,challenge}=options;
  const setup={grade,mode,challenge,...focusFields(options),worldId:mode==="quick"?null:options.worldId,
    timed:resume ? resume.pending.remaining!==null : options.timed};
  const owner=progress, profile=player?.id, path=location.hash, before=run, route=navigation;
  const version=owner.saveVersion(setup);
  const valid=()=>!route.signal.aborted && route===navigation && location.hash===path && path===currentHash &&
    !reading && run===before && progress===owner && player?.id===profile && owner.exists() &&
    (!options.worldId || canPlay(options.worldId)) && owner.saveVersion(setup)===version &&
    (!resume || resume.version===version);
  return {setup,valid};
}

async function launchApi(options,resume,signal) {
  const snapshot=launchSnapshot(options,resume);
  pendingLaunch=snapshot;
  const {setup,valid}=snapshot;
  // Only starting or reopening a game gets a cold-start allowance.
  const wakeTimer=setTimeout(()=>{
    if(pendingLaunch!==snapshot || !valid() || !notice.dataset.loading)return;
    const t=strings(language);
    notice.replaceChildren(el("p","",t.app.waking),button("secondary",()=>{
      if(pendingLaunch===snapshot)void render();
    },t.cancel));
  },4000);
  try{
    if(!valid())return render();
    const result=await withDeadline(async request=>{
      const [{verifyApiCatalog},session,{createQuestionApi}]=await Promise.all([
        import("./core/api-catalog.js"),import("./core/api-session.js"),import("./core/question-api.js"),
      ]);
      if(!valid() || request.aborted)return null;
      await verifyApiCatalog(config,request,mount,validateRelease);
      if(!valid() || request.aborted)return null;
      questionApi??=createQuestionApi({base:features.guestApi});
      // A resumed checkpoint keeps its original signed bank and languages.
      const prior=resume && config.previous && (resume.pending.receipt ?
        resume.digest===config.previous.digest : features.legacyTarget===config.previous.digest);
      const edition=prior ? config.previous : config;
      const release={releaseId:edition.releaseId,digest:edition.digest};
      try{
        const next=await session.openRun(questionApi,{setup,release,locales:edition.locales,
          hints:progress.recent(setup),game:resume,signal:request});
        return {session,next};
      }catch(error){
        if(!valid() || request.aborted)return null;
        if(error.code==="STALE_RELEASE"){
          // Recheck the pointer once, but never install a different release
          // or send a second start on the child's behalf.
          await verifyApiCatalog(config,request,mount,validateRelease).catch(()=>null);
          return {session,problem:"stale"};
        }
        if(resume && ["RELEASE_REVOKED","UNSUPPORTED_CHECKPOINT"].includes(error.code)){
          return {session,problem:"retired"};
        }
        throw error;
      }
    },signal,80000);
    if(signal.aborted || pendingLaunch!==snapshot)return;
    if(!result || !valid())return render();
    pendingLaunch=null;
    if(result.problem){
      loading();
      const t=strings(language);
      const copy=el("div","copy",el("p","",result.session.pendingLabel(result.problem,language)));
      if(result.problem==="retired")copy.append(button("secondary restart-game",()=>{
        modal.onclose=null;
        modal.close();
        if(valid())void launch(setup);
        else void render();
      },result.session.pendingLabel("restart",language)));
      const back=run?.pendingAction ? ()=>leavePending(run) : null;
      return openDialog(t.app.puzzlesUnavailable,copy,back,t.back,language);
    }
    return await installGame(setup,resume,result.session,result.next);
  }finally{
    clearTimeout(wakeTimer);
    if(pendingLaunch===snapshot)pendingLaunch=null;
  }
}

async function launch(options,resume) {
  if(!matchesSetup(options,resume))return;
  // Replays and restarts use today's rules, not a legacy save's timer setting.
  if(!resume)options={...options,timed:options.mode==="full"};
  if(options.worldId && !canPlay(options.worldId))return render();
  loading(strings(language).app.loadingPuzzles);
  const signal=navigation.signal;
  const previous=run;
  try {
    return await launchApi(options,resume,signal);
  } catch {
    if(!signal.aborted) {
      loading();
      if (run!==previous) endRun();
      const t=strings(language);
      const back=previous?.pendingAction ? ()=>leavePending(previous) : null;
      openDialog(t.app.puzzlesUnavailable,el("p","",t.app.puzzlesUnavailableHelp),back,t.back,language);
    }
  }
}

function send({id,slot,state},type,choiceId) {
  if (run?.id!==id || run.slot!==slot || run.state!==state || pauseReasons.size) return;
  countTime();
  if (!run || run.state!==state || run.pendingAction || run.earned===null) return;
  if (run.receipt && type==="answer")return void queueAction("answer",choiceId);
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

function queueAction(type,choiceId) {
  clearInterval(timer);
  features.voice?.stopNarration();
  const pendingAction={type,requestId:crypto.randomUUID(),choiceId};
  run={...run,pendingAction};
  save();
  return finishAction(run);
}

function checking(current) {
  const message=engine.pendingLabel(current.pendingAction.type,language);
  loading(message);
  // Keep the picker usable during a slow acknowledgement. The active
  // receipt, choice and timer must not change when the language does.
  main.inert=false;
  header.querySelector(".story-language").disabled=false;
  for(const button of main.querySelectorAll(".answer"))button.disabled=true;
}

function leavePending(current) {
  if(!current || run!==current)return;
  const path=current.mode==="quick"?"practice/"+current.grade:"setup/"+current.worldId+"/full";
  endRun();
  go(path,true);
}

function ownsCheckpoint() {
  return (!saveIssue || saveIssue==="storage") && progress.exists() && !progress.checkpointConflict(saved);
}

function actionFailed(current,error) {
  loading();
  const t=strings(language);
  const conflict=engine.phase(current)==="recovery";
  const retired=["RELEASE_REVOKED","UNSUPPORTED_CHECKPOINT"].includes(error.code);
  let help=t.app.puzzlesUnavailableHelp;
  if(conflict || retired)help=engine.pendingLabel(conflict?"conflict":"retired",language);
  const copy=el("div","copy",el("p","",help));
  if(conflict || retired){
    copy.append(button("secondary restart-game",()=>{
      modal.onclose=null;
      modal.close();
      if(run!==current || !ownsCheckpoint())return leavePending(current);
      const {worldId,grade,challenge,mode,timed}=current;
      void launch({worldId,grade,challenge,mode,timed,...focusFields(current)});
    },engine.pendingLabel("restart",language)));
  }else if(error.retryable || error.kind==="invalid"){
    const retry=button("secondary",()=>{
      modal.onclose=null;
      modal.close();
      if(run===current)void finishAction(current);
    },t.tryAgain);
    if(error.retryAfter>0){
      retry.disabled=true;
      setTimeout(()=>{retry.disabled=false;},error.retryAfter*1000);
    }
    copy.append(retry);
  }
  openDialog(t.app.puzzlesUnavailable,copy,()=>leavePending(current),t.pause.leave(current.mode==="quick"),language);
}

async function sendAction(current,signal,active) {
  const {type,choiceId,requestId}=current.pendingAction;
  const sendOnce=()=>type==="timeout" ? engine.expire(questionApi,current,signal,requestId) :
    engine.submit(questionApi,current,choiceId,signal,requestId);
  try{
    return await sendOnce();
  }catch(error){
    if(!active() || !error.retryable || error.retryAfter)throw error;
    await new Promise(resolve=>setTimeout(resolve,1000));
    if(!active() || !ownsCheckpoint())throw error;
    return sendOnce();
  }
}

// A receipt is stateless. A different tab may already have the only
// advanced receipt. Read its verified feedback without writing over it.
async function followNewerSave(current,signal,active) {
  const newer=games().find(g=>g.pending?.runId===current.id && g.grade===current.grade &&
    g.mode===current.mode && g.focus===current.focus && g.challenge===current.challenge && g.worldId===current.worldId);
  const p=newer?.pending;
  if(!progress.exists() || p?.state!=="feedback" || p.slot!==current.slot ||
      p.picks.at(-1)!==current.pendingAction.choiceId ||
      current.answers.some((a,i)=>a.choiceId!==p.picks[i]))return leavePending(current);
  const {grade,mode,challenge,worldId,timed}=current;
  const release={releaseId:current.releaseId,digest:current.digest};
  let next;
  try{
    next=await engine.openRun(questionApi,{setup:{grade,mode,challenge,worldId,timed,...focusFields(current)},
      release,locales:current.locales,game:newer,signal});
  }catch{
    if(active())leavePending(current);
    return;
  }
  if(!active())return;
  if(!progress.exists() || progress.checkpointConflict(newer) ||
      current.families.some((id,i)=>id!==next.families[i]) ||
      current.questions.some((q,i)=>q.itemId!==next.questions[i].itemId || q.revision!==next.questions[i].revision ||
        q.choiceIds.some((id,j)=>id!==next.questions[i].choiceIds[j])))return leavePending(current);
  pendingRequest=null;
  saveIssue=null;
  saved=newer;
  notice.hidden=true;
  run=next;
  showRun(true);
}

async function reconcileConflict(current,signal,active) {
  try{
    return await engine.reconcile(questionApi,current,current.digest,signal);
  }catch(error){
    if(active()){
      pendingRequest=null;
      if(ownsCheckpoint())actionFailed(current,error);
      else leavePending(current);
    }
    return null;
  }
}

function handleStaleAction(current,error,signal,active) {
  return isConflict(error) ? followNewerSave(current,signal,active) : leavePending(current);
}

const isConflict=error=>["SLOT_MISMATCH","RUN_TERMINAL"].includes(error.code);

async function finishAction(current) {
  if(!ownsCheckpoint())return leavePending(current);
  if(engine.phase(current)==="recovery")return actionFailed(current,{});
  const {signal}=navigation;
  const owner=progress, profile=player?.id;
  const attemptToken={};
  pendingRequest=attemptToken;
  const active=()=>run===current && !signal.aborted && pendingRequest===attemptToken &&
    progress===owner && player?.id===profile;
  checking(current);
  let next;
  try{
    next=await sendAction(current,signal,active);
  }catch(error){
    if(!active())return;
    if(!ownsCheckpoint())return handleStaleAction(current,error,signal,active);
    if(!isConflict(error)){
      pendingRequest=null;
      return actionFailed(current,error);
    }
    // Persist the conflict before fetching. Even a crash during /resume
    // must not turn an explicitly rejected operation into a new submission.
    current={...current,pendingAction:{...current.pendingAction,conflicted:true}};
    run=current;
    save();
    if(!ownsCheckpoint())return leavePending(current);
    next=await reconcileConflict(current,signal,active);
  }
  if(!next || !active())return;
  if(!ownsCheckpoint())return leavePending(current);
  acceptAction(next);
}

function acceptAction(next) {
  pendingRequest=null;
  run=next;
  if(run.state==="feedback")play(run.answers.at(-1).correct?[523,659,784]:[392,440],.13,world.wave);
  showRun();
}

// US16: only a passing Full Adventure can earn or improve a book ending.
// The book is written before the score record that commits the completion:
// if the tab closes in between, the checkpoint still holds the final
// feedback, and replaying it rewrites the same book exactly once.
function earnEnding(){
  if(!passesAdventure(engine.result(run))){
    run={...run,earned:false};
    return;
  }
  const tier=engine.endingIndex(run);
  const nextStory=!canRead(run.worldId) && worlds.find(w=>w.grade===world.grade && !canPlay(w.id));
  const best=Math.max(tier,bestEnding(run.worldId)??tier);
  const earned=unlockBook(run.worldId,world.finales[best].image);
  run={...run,earned,best};
  if(earned && player && canSave())progress.awardStars(run,tabBooks.has(run.worldId));
  if(earned && nextStory && canPlay(nextStory.id))run={...run,opened:nextStory};
}

// US17: the completion (book, history, score) runs as one short critical
// section per player: inside a Web Lock where available (never across a
// network call), otherwise in this single synchronous task. Re-check
// ownership inside it: a tab whose checkpoint was superseded, reset or
// removed awards nothing and writes nothing.
function completeEnding(){
  const current={...run,earned:null};
  run=current;
  let done=false;
  const finish=()=>{
    if(done || run!==current)return;
    done=true;
    if(canSave() && saved && !ownsCheckpoint()){
      run={...run,earned:false};
      saveNotice(progress.checkpointConflict(saved)??"removed");
    }else{
      earnEnding();
      save();
    }
    showRun(true);
    playCue(world,8);
  };
  const locks=globalThis.navigator?.locks;
  if(!locks?.request)return finish();
  // Draw the ending at once; storage work completes inside the lock.
  showEnding(engine.chapter(run),()=>send(run,"continue"),true);
  void locks.request("nova-quest:lock:"+(player?.id??"guest"),{mode:"exclusive"},finish).catch(finish);
}

function showEnding(i,next,refresh){
  const tier=engine.endingIndex(run);
  if(!refresh)playCue(world,8);
  const view=spread(world,i,{voice:features.voice,ending:true,report:next,tier,
    earned:run.earned,challenge:run.challenge,best:run.best});
  if(run.earned===null){
    view.setAttribute("aria-busy","true");
    view.querySelector(".primary").disabled=true;
  }else if(player)discovery.finale(view,world,run,player,features.voice);
  committed(view);
}

function visibleRun(){
  if(run.receipt)return engine.present(run,language);
  return features.bilingual?displayRun(run,language):run;
}

function showResults(){
  if(world.route)stopSound();
  currentHash="#/results";
  history.replaceState(setupState(run),"",currentHash);
  const replay=async btn=>{
    btn.disabled=true;
    const {worldId,grade,challenge,mode,timed}=run;
    await launch({worldId,grade,challenge,mode,timed,...focusFields(run)});
    btn.disabled=false;
  };
  const scores=engine.result(run);
  const read=run.earned && mayOpenBook(world.id) && scores.unanswered===0 ? ()=>go("read/"+world.id+"/1") : null;
  const nextStory=run.opened && canPlay(run.opened.id) ?
    ()=>go(player?"setup/"+run.opened.id+"/full":"story/"+run.opened.id) : null;
  const levelUp=level=>go("setup/"+world.id+"/full",false,level);
  const view=results(world,visibleRun(),replay,()=>go("grade/"+world.grade),scores,
    {tier:engine.endingIndex(run),read,nextStory,levelUp});
  if(player && progress.exists())discovery.finish(view,world,run,scores,{
    previous:saveIssue?null:previousScore,store:progress,
    practice:focus=>{requestedFocus=focus;go("practice/"+world.grade,false,run.challenge);},
    collection:page=>showCollection(page,world.grade),
    wear:item=>showCollection("wardrobe",world.grade,item),
  });
  committed(view);
}

function showPuzzle(i,dispatch){
  const view=puzzle(world,visibleRun(),dispatch,i,engine.closesChapter(run));
  const close=view.querySelector(".chapter-close");
  const listen=close && features.voice?.closing?.(world,i);
  if(listen){
    listen.addEventListener("click",()=>clearTimeout(advanceTimer));
    close.append(listen);
  }
  if(player)discovery.customizePuzzle(view,world,run,i,player,()=>pauseMenu());
  committed(view);
  lastTick=performance.now();
  scheduleAdvance();
  if(run.timed && run.state==="question" && !run.pendingAction) timer=setInterval(countTime,200);
}

function showRun(refresh=false) {
  clearTimeout(advanceTimer);
  clearInterval(timer);
  if(!refresh && run.state==="ending" && run.earned===undefined)return completeEnding();
  if(!refresh && (run.state!=="results" || saved?.pending))save();
  drawHeader(run.mode==="full"?"setup/"+run.worldId+"/full":undefined);
  const i=engine.chapter(run);
  const dispatch=send.bind(null,run);
  const next=()=>dispatch("continue");
  switch (run.state) {
    case "intro":{
      const view=spread(world,i,{voice:features.voice,next:()=>{stopSound();dispatch("begin");},intro:true});
      if(player)discovery.addProgress(view,world,i,features.voice);
      committed(view);
      if(!refresh)playCue(world,i);
      break;
    }
    case "question":
    case "feedback":
      showPuzzle(i,dispatch);
      break;
    case "chapter":{
      const view=journey(world,i,next,index=>{
        stopSound();
        features.voice?.stopNarration();
        openDialog(world.chapters[index].heading,memoryPage(world,index),null,strings(language).app.backToAdventure,language);
      },()=>dispatch("return"));
      const closing=features.voice?.closing?.(world,i);
      if(closing)view.querySelector(".map-copy .primary").before(closing);
      if(player)discovery.decorateMap(view,world,i+1);
      committed(view);
      break;
    }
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
    const t=strings(language).app;
    notice.textContent=unlocked?t.readerUnlocked:t.readerLocked;
  }
}

// Reconcile the visible screen when another tab earns or clears a book.
window.addEventListener("storage",event=>{
  if(!config?.digest || main.inert || run || reading)return;
  if(player && !visit && !modal.open && main.querySelector(".base-camp") &&
      (progress.explorer.changed(event.key)||event.key?.includes("nova-quest:game:")))return render();
  const changed=event.key===null || event.key.includes("nova-quest:stars:") || worlds.some(w=>bookKey(w.id)===event.key);
  if(!changed)return;
  const shelf=main.querySelector(".stories");
  if(shelf){
    const grade=gradeByWorld[shelf.firstElementChild.dataset.world];
    refreshShelf(shelf,worlds.filter(w=>w.grade===grade),completed,canRead);
    if(player)discovery.showStars(shelf,progress,language);
    return;
  }
  if(!world?.id || !main.querySelector(".configure,.spread"))return;
  if(!canPlay(world.id) || (main.querySelector(".spread") && !canRead(world.id)))return render();
  if(main.querySelector(".book-page.finale"))return showReader(8,true);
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
  visit=undefined;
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
let offline=navigator.onLine===false;
window.addEventListener("offline",()=>{
  if(run?.receipt)countTime();
  offline=true;
});
window.addEventListener("online",()=>{
  if(offline && run?.receipt)lastTick=performance.now();
  offline=false;
});
window.addEventListener("pagehide",()=>{
  features.voice?.stopNarration();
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
  document.querySelector(".skip").textContent=strings(language).app.skip;
  loading(strings(language).app.loading);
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
        const styles=el("link");
        styles.rel="stylesheet";
        styles.href=asset("css/explorer.css");
        document.head.append(styles);
        [roster,playerViews,insights,explorer,discovery]=await Promise.all([
          import("./core/players.js"),import("./views/players.js"),import("./views/insights.js"),
          import("./views/explorer.js"),import("./views/discovery.js"),
        ]);
        usePlayer(roster.activePlayer());
      }
      if(signal.aborted)return;
    }
    config={...settings,previous:features.previous,canMigrate:features.canMigrate,guestApi:Boolean(features.guestApi)};
    registry=available;
    if(!ensurePlayable())throw new Error("No playable language");
    worlds=registry.map(localize);
    if(player && !location.hash && !progress.explorer.look().started && !games().length &&
        !worlds.some(w=>completed(w.id)) && !player.nickname && !player.created && !progress.history().length){
      visit={page:"gift",draft:{winter:true}};
    }
    await render();
  } catch {
    if(signal.aborted)return;
    config=null;
    worlds=[];
    const t=strings(language);
    committed(el("section","results",el("h1","",t.app.startFailed),
      button("primary",()=>location.reload(),t.tryAgain)));
  }
}
if(window.self===window.top)await init();
else document.body.replaceChildren();
