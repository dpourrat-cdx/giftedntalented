import { gradeByWorld, levels, questionCount, skills } from "./catalog.js";
import { evaluateChoice } from "./score.js";
import { startRun } from "./session.js";

const prefix=scope=>scope+"nova-quest:game:v1:";
const keyFor=(g,scope)=>prefix(scope)+[g.grade,g.mode==="quick"?"practice":g.worldId,g.challenge].join(":");
const bounded=(n,max)=>Number.isInteger(n) && n>=0 && n<=max;
const validWorld=g=>g.mode==="quick" ? g.worldId===null :
  g.mode==="full" && Object.hasOwn(gradeByWorld,g.worldId) && gradeByWorld[g.worldId]===g.grade;

function validPending(p,total,mode) {
  if(!p || !Array.isArray(p.order) || p.order.length!==total || !Array.isArray(p.picks))return false;
  if(!bounded(p.slot,total-1) || !bounded(p.correct,p.picks.length))return false;
  if(!["intro","question","feedback","chapter"].includes(p.state))return false;
  if(p.state==="intro" && (mode!=="full" || p.slot%8!==0))return false;
  if(p.state==="chapter" && (mode!=="full" || p.slot%8!==7))return false;
  if(p.remaining!==null && (mode!=="full" || !Number.isFinite(p.remaining) || p.remaining<=0 || p.remaining>1920000))return false;
  if(p.picks.length!==p.slot+Number(["feedback","chapter"].includes(p.state)))return false;
  const seen=new Set();
  for(const row of p.order){
    if(!Array.isArray(row) || row.length!==5)return false;
    const [id,...choices]=row;
    if(typeof id!=="string" || !/^nq-[a-zA-Z0-9-]{1,73}$/.test(id) || seen.has(id))return false;
    seen.add(id);
    if(new Set(choices).size!==4 || !choices.every(choice=>typeof choice==="string" && /^c0[1-4]$/.test(choice)))return false;
  }
  return p.picks.every((pick,i)=>p.order[i].includes(pick,1));
}

function decode(key,raw,config,scope){
  try{
    const g=JSON.parse(raw);
    if(!g || typeof g.digest!=="string" || typeof g.releaseId!=="string" || key!==keyFor(g,scope))return null;
    // Only an explicit release gate may recognize a preserved subset. Keep the
    // old digest until the run has actually been reconstructed and saved.
    if(g.digest!==config.digest || g.releaseId!==config.releaseId){
      // A sibling cannot inherit a previous guest release. Revisions within
      // the same edition may retain that sibling's own unchanged questions.
      if((!scope || g.releaseId===config.releaseId) && config.canMigrate?.(g,config.digest))g.releaseId=config.releaseId;
      else g.pending=null;
    }
    if(!validWorld(g) || !bounded(g.grade,5) || !g.grade || !Object.hasOwn(levels,g.challenge))return null;
    if(typeof g.version!=="string" || !Number.isSafeInteger(g.updated))return null;
    const total=questionCount[g.mode];
    if(g.last===null ? g.best!==null : !bounded(g.last,total) || !bounded(g.best,total) || g.best<g.last)return null;
    // A damaged attempt must not hide or replace a previously completed score.
    if(g.pending!==null && !validPending(g.pending,total,g.mode))g.pending=null;
    if(g.pending===null && g.last===null)return null;
    return g;
  }catch{return null;}
}

function keys(scope){
  return Object.keys(localStorage).filter(key=>key.startsWith(prefix(scope)));
}

export function savedGames(config,scope=""){
  try{
    return keys(scope).map(key=>decode(key,localStorage.getItem(key),config,scope))
      .filter(Boolean).sort((a,b)=>b.updated-a.updated);
  }catch{return [];}
}

// Distinguish loss of ownership from unavailable storage. Only the latter
// can keep a just-earned book in memory for the rest of the tab.
export function checkpointConflict(game,scope=""){
  if(!game)return null;
  try{
    const raw=localStorage.getItem(keyFor(game,scope));
    if(raw===null)return "cleared";
    return JSON.parse(raw)?.version===game.version?null:"superseded";
  }catch(error){
    return error instanceof SyntaxError?"superseded":null;
  }
}

export function forgetGames(scope=""){
  try{
    for(const key of keys(scope))localStorage.removeItem(key);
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

export function saveRun(config,run,expected,scope=""){
  try{
    const key=keyFor(run,scope);
    const old=decode(key,localStorage.getItem(key),config,scope);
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
