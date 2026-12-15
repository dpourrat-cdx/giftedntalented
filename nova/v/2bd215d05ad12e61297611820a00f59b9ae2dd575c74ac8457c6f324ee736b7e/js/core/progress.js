import { gradeByWorld, levels, questionCount, skills } from "./catalog.js";
import { evaluateChoice } from "./score.js";
import { startRun } from "./session.js";

const prefix="nova-quest:game:v1:";
const keyFor=g=>prefix+[g.grade,g.mode==="quick"?"practice":g.worldId,g.challenge].join(":");
const bounded=(n,max)=>Number.isInteger(n) && n>=0 && n<=max;
const validWorld=g=>g.mode==="quick" ? g.worldId===null :
  g.mode==="full" && Object.hasOwn(gradeByWorld,g.worldId) && gradeByWorld[g.worldId]===g.grade;

function validPending(p,total,mode) {
  if(!Array.isArray(p.order) || p.order.length!==total || !Array.isArray(p.picks))return false;
  if(!bounded(p.slot,total-1) || !bounded(p.correct,p.picks.length))return false;
  if(!["intro","question","feedback","chapter"].includes(p.state))return false;
  if(p.state==="intro" && (mode!=="full" || p.slot%8!==0))return false;
  if(p.state==="chapter" && (mode!=="full" || p.slot%8!==7))return false;
  if(p.remaining!==null && (mode!=="full" || !Number.isFinite(p.remaining) || p.remaining<=0 || p.remaining>1920000))return false;
  return p.picks.length===p.slot+Number(["feedback","chapter"].includes(p.state));
}

function decode(key,raw,config){
  try{
    const g=JSON.parse(raw);
    if(!g || typeof g.digest!=="string" || typeof g.releaseId!=="string" || key!==keyFor(g))return null;
    // Completed scores are independent of a bank revision. Never replay picks
    // against a changed bank or mix questions from two releases.
    if(g.digest!==config.digest || g.releaseId!==config.releaseId)g.pending=null;
    if(!validWorld(g) || !bounded(g.grade,5) || !g.grade || !Object.hasOwn(levels,g.challenge))return null;
    if(typeof g.version!=="string" || !Number.isSafeInteger(g.updated))return null;
    const total=questionCount[g.mode];
    if(g.last===null ? g.best!==null : !bounded(g.last,total) || !bounded(g.best,total) || g.best<g.last)return null;
    if(g.pending===null ? g.last===null : !validPending(g.pending,total,g.mode))return null;
    return g;
  }catch{return null;}
}

function keys(){
  return Object.keys(localStorage).filter(key=>key.startsWith(prefix));
}

export function savedGames(config){
  try{
    return keys().map(key=>decode(key,localStorage.getItem(key),config))
      .filter(Boolean).sort((a,b)=>b.updated-a.updated);
  }catch{return [];}
}

export function wasCleared(game){
  try{return localStorage.getItem(keyFor(game))===null;}
  catch{return false;}
}

export function forgetGames(){
  try{
    for(const key of keys())localStorage.removeItem(key);
    return true;
  }catch{return false;}
}

// Only IDs and order are needed for an unfinished game. Never cache question
// text, explanations, answer keys, or a reading code in the progress record.
function checkpoint(run,correct){
  return {
    slot:run.slot,state:run.state,remaining:run.remaining,correct,
    order:run.questions.map(q=>[q.itemId,...q.choices.map(c=>c.id)]),
    picks:run.answers.map(a=>a.choiceId),
  };
}

export function saveRun(config,run,expected){
  try{
    const key=keyFor(run);
    const old=decode(key,localStorage.getItem(key),config);
    // Don't let a suspended tab overwrite a later save or undo a parent's reset.
    if(expected!==undefined && (!expected || expected.version!==old?.version))return null;
    const {grade,worldId,mode,challenge,releaseId}=run;
    const correct=run.answers.filter(a=>a.correct).length;
    const finished=run.state==="ending" || run.state==="results";
    const game={grade,worldId:mode==="quick"?null:worldId,mode,challenge,releaseId,
      digest:config.digest,version:crypto.randomUUID(),updated:Date.now(),
      last:finished?correct:old?.last??null,
      best:finished?Math.max(old?.best??0,correct):old?.best??null,
      pending:finished?null:checkpoint(run,correct)};
    localStorage.setItem(key,JSON.stringify(game));
    return game;
  }catch{return null;}
}

function orderedQuestion(q,ids,skill){
  if(q?.skill!==skill || ids.length!==4 || new Set(ids).size!==4)throw new Error("Invalid saved question");
  const choices=ids.map(id=>q.choices.find(c=>c.id===id));
  if(choices.includes(undefined))throw new Error("Invalid saved choices");
  return {...q,choices};
}

export function restoreRun(game,bank){
  const {mode,grade,worldId,challenge,releaseId,pending:p}=game;
  const total=questionCount[mode];
  if(!validPending(p,total,mode))throw new Error("Invalid checkpoint");
  const options={mode,grade,worldId,challenge,releaseId,timed:p.remaining!==null};
  const eligible=bank.filter(q=>q.grade===grade && q.challenge===challenge);
  const byId=new Map(eligible.map(q=>[q.itemId,q]));
  const ordered=p.order.map(([id,...ids],i)=>orderedQuestion(byId.get(id),ids,skills[Math.floor(i*skills.length/total)]));
  // Reuse the normal selection checks (including family uniqueness) with an
  // identity shuffle. Re-score against the freshly verified question bank.
  const run=startRun(options,ordered,()=>0.999999);
  const answers=p.picks.map((id,i)=>evaluateChoice(run.questions[i],id));
  return {...run,answers,remaining:p.remaining,state:p.state,slot:p.slot};
}
