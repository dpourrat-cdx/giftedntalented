import { focusFields, validFocus, gradeByWorld, levels, savedTotal, skills } from "./catalog.js";

const prefix=scope=>scope+"nova-quest:game:v1:";
const practiceKey=g=>g.focus?"practice-"+g.focus:"practice";
// US14: guest API checkpoints live in a scoped sidecar tagged with the game
// record's version. A sidecar whose version no longer matches is ignored.
const runPrefix=scope=>scope+"nova-quest:run:v2:";
const runKey=key=>key.replace("nova-quest:game:v1:","nova-quest:run:v2:");
const keyFor=(g,scope)=>prefix(scope)+[g.grade,g.mode==="quick"?practiceKey(g):g.worldId,g.challenge].join(":");
const bounded=(n,max)=>Number.isInteger(n) && n>=0 && n<=max;
const validWorld=g=>g.mode==="quick" ? g.worldId===null :
  g.mode==="full" && Object.hasOwn(gradeByWorld,g.worldId) && gradeByWorld[g.worldId]===g.grade;

const uuid=value=>typeof value==="string" && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(value);

function validReceipt(p) {
  if(!uuid(p.runId) || typeof p.receipt!=="string" || p.receipt.length>8192 ||
      !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(p.receipt) ||
      !p.picks.every(id=>typeof id==="string" && /^c0[1-4]$/.test(id)))return false;
  if(!p.action)return p.remaining!==0;
  const action=p.action;
  if(Object.hasOwn(action,"conflicted") && action.conflicted!==true)return false;
  if(p.state!=="question" || !uuid(action.requestId))return false;
  if(action.type==="timeout")return p.remaining===0;
  return action.type==="answer" && p.remaining!==0 && typeof action.choiceId==="string" && /^c0[1-4]$/.test(action.choiceId);
}

// Exported for core/restore.js (the static, bank-based edition only).
export function validPending(p,total,mode,api) {
  if(!p || !Array.isArray(p.picks))return false;
  if(!bounded(p.slot,total-1) || !bounded(p.correct,p.picks.length))return false;
  if(!["intro","question","feedback","chapter"].includes(p.state))return false;
  const perChapter=total/skills.length;
  if(p.state==="intro" && (mode!=="full" || p.slot%perChapter!==0))return false;
  if(p.state==="chapter" && (mode!=="full" || (p.slot+1)%perChapter!==0))return false;
  if(p.remaining!==null && (mode!=="full" || !Number.isFinite(p.remaining) || p.remaining<0 || p.remaining>1920000))return false;
  if(p.picks.length!==p.slot+Number(["feedback","chapter"].includes(p.state)))return false;
  if(Object.hasOwn(p,"receipt"))return api && validReceipt(p) && !Object.hasOwn(p,"order");
  return validStaticOrder(p,total);
}

function validStaticOrder(p,total) {
  if(!Array.isArray(p.order) || p.order.length!==total || p.remaining===0)return false;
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

const matchesEdition=(g,edition)=>edition && g.digest===edition.digest && g.releaseId===edition.releaseId;
const knownEdition=(g,config)=>matchesEdition(g,config) || matchesEdition(g,config.previous);

function restorePending(key,g,config,scope){
  if(config.guestApi && g.pending===null){
    const side=JSON.parse(localStorage.getItem(runKey(key)));
    if(side?.schema===2 && side.version===g.version)g.pending=side.pending;
  }
  // Only an explicit release gate may recognize a preserved subset. Keep the
  // old digest until the run has actually been reconstructed and saved.
  if(config.guestApi && g.pending?.receipt && matchesEdition(g,config.previous))return;
  if(!matchesEdition(g,config)){
    // A sibling cannot inherit a previous guest release. Revisions within
    // the same edition may retain that sibling's own unchanged questions.
    if((!scope || g.releaseId===config.releaseId || g.releaseId===config.previous?.releaseId) &&
        config.canMigrate?.(g,config.digest)){
      if(!config.guestApi)g.releaseId=config.releaseId;
    }
    else g.pending=null;
  }
}

function decode(key,raw,config,scope){
  try{
    const g=JSON.parse(raw);
    if(typeof g?.digest!=="string" || typeof g.releaseId!=="string" || key!==keyFor(g,scope))return null;
    restorePending(key,g,config,scope);
    if(!validFocus(g) || !validWorld(g) || !bounded(g.grade,5) || !g.grade || !Object.hasOwn(levels,g.challenge))return null;
    if(typeof g.version!=="string" || !Number.isSafeInteger(g.updated))return null;
    const lastTotal=savedTotal(g.mode,g.lastTotal);
    const bestTotal=savedTotal(g.mode,g.bestTotal);
    if(g.last===null ? g.best!==null : !bounded(g.last,lastTotal) || !bounded(g.best,bestTotal) ||
      g.best*lastTotal<g.last*bestTotal)return null;
    // A damaged attempt must not hide or replace a previously completed score.
    if(g.pending!==null && !validAttempt(g,config))g.pending=null;
    if(g.pending===null && g.last===null)return null;
    return g;
  }catch{return null;}
}

function validAttempt(g,config){
  if(config.guestApi && g.focus && !g.pending?.receipt)return false;
  const total=savedTotal(g.mode,g.pending?.total);
  const api=config.guestApi && knownEdition(g,config);
  return validPending(g.pending,total,g.mode,api) && (!api || Boolean(g.pending.receipt));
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

export function saveVersion(setup,scope=""){
  try{
    const raw=localStorage.getItem(keyFor(setup,scope));
    if(raw===null)return null;
    return JSON.parse(raw)?.version ?? raw;
  }catch{return undefined;}
}

// Access to existing scores does not imply permission or space for a new save.
// Use a fresh key so the probe never replaces a child's progress.
export function canPersist(){
  try{
    const key="nova-quest:probe:"+crypto.randomUUID();
    localStorage.setItem(key,"1");
    localStorage.removeItem(key);
    return true;
  }catch{return false;}
}

export function forgetGames(scope=""){
  try{
    for(const key of keys(scope))localStorage.removeItem(key);
    for(const key of Object.keys(localStorage))if(key.startsWith(runPrefix(scope)))localStorage.removeItem(key);
    return true;
  }catch{return false;}
}

// Only IDs and order are needed for an unfinished game. Never cache question
// text, explanations, answer keys, or a reading code in the progress record.
function checkpoint(run,correct,total){
  if(run.receipt)return {
    slot:run.slot,state:run.state,remaining:run.remaining,correct,runId:run.id,total,
    receipt:run.receipt,action:run.pendingAction,picks:run.answers.map(a=>a.choiceId),
  };
  return {
    slot:run.slot,state:run.state,remaining:run.remaining,correct,total,
    order:run.questions.map(q=>[q.itemId,...q.choices.map(c=>c.id)]),
    picks:run.answers.map(a=>a.choiceId),
  };
}

function writeApiGame(key,game){
  // Sidecar first: a failed score write leaves an unmatched version, ignored on read.
  const side=runKey(key);
  if(game.pending)localStorage.setItem(side,JSON.stringify({schema:2,version:game.version,pending:game.pending}));
  localStorage.setItem(key,JSON.stringify({...game,pending:null}));
  if(!game.pending)localStorage.removeItem(side);
}

function recordScores(old,mode,correct,total,finished){
  const previousTotal=savedTotal(mode,old?.bestTotal);
  const newBest=finished && (old?.best==null || correct*previousTotal>=old.best*total);
  return {
    last:finished?correct:old?.last??null,
    lastTotal:finished?total:savedTotal(mode,old?.lastTotal),
    best:newBest?correct:old?.best??null,
    bestTotal:newBest?total:previousTotal
  };
}

export function saveRun(config,run,expected,scope=""){
  try{
    if(Boolean(run.receipt)!==Boolean(config.guestApi))return null;
    const key=keyFor(run,scope);
    const old=decode(key,localStorage.getItem(key),config,scope);
    // Don't let a suspended tab overwrite a later save or undo a parent's reset.
    if(expected!==undefined && (!expected || expected.version!==old?.version))return null;
    const {grade,worldId,mode,challenge,releaseId}=run;
    const digest=run.receipt ? run.digest??config.digest : config.digest;
    if(run.receipt && !knownEdition({releaseId,digest},config))return null;
    const correct=run.totals?.correct ?? run.answers.filter(a=>a.correct).length;
    const finished=run.state==="ending" || run.state==="results";
    const total=savedTotal(mode,run.total ?? run.families?.length ?? run.questions.length);
    if(!bounded(correct,total))return null;
    const game={...focusFields(run),grade,worldId:mode==="quick"?null:worldId,mode,challenge,releaseId,
      digest,version:crypto.randomUUID(),updated:Date.now(),
      ...recordScores(old,mode,correct,total,finished),
      pending:finished?null:checkpoint(run,correct,total)};
    if(run.receipt)writeApiGame(key,game);
    else localStorage.setItem(key,JSON.stringify(game));
    return game;
  }catch{return null;}
}
