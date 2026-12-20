import { skills,levels,savedTotal,passesAdventure,focusFields,validFocus } from "./catalog.js";
import { totals } from "./tally.js";

const grades=[1,2,3,4,5];
const ladder=Object.keys(levels);
const validMode=mode=>mode==="full"||mode==="quick";
const count=(n,max)=>Number.isInteger(n)&&n>=0&&n<=max;
const size=entry=>savedTotal(entry.mode,entry.total);
const complete=entry=>entry.answered===size(entry);
// Reports and suggestions still need the scores of unsuccessful attempts.
export function missionComplete(entry){
  return entry.mode==="quick"?complete(entry):passesAdventure({...entry,total:size(entry)});
}

export function dayStamp(date=new Date()){
  const part=n=>String(n).padStart(2,"0");
  return [date.getFullYear(),part(date.getMonth()+1),part(date.getDate())].join("-");
}

function summarizeGame(run){
  const {id,grade,challenge,mode,questions,answers}=run;
  const {correct,answered,bySkill,total}=run.totals ?? totals(questions,answers);
  const points=skills.map(skill=>[bySkill[skill]?.answered??0,bySkill[skill]?.correct??0]);
  return {id,day:dayStamp(),grade,challenge,mode,...focusFields(run),total,correct,answered,points};
}

function valid(entry,grade){
  if(entry?.grade!==grade || !validMode(entry.mode) || !ladder.includes(entry.challenge) ||
    typeof entry.id!=="string" || entry.id.length>64 || !/^\d{4}-\d{2}-\d{2}$/.test(entry.day) || !Number.isFinite(Date.parse(entry.day)) ||
    (entry.sequence!==undefined && !count(entry.sequence,Number.MAX_SAFE_INTEGER)) ||
    !Array.isArray(entry.points) || entry.points.length!==skills.length)return false;
  if(!validFocus(entry))return false;
  let seen=0,right=0;
  for(const [index,row] of entry.points.entries()){
    const perSkill=entry.focus ? size(entry) : size(entry)/skills.length;
    const max=entry.focus && skills[index]!==entry.focus ? 0 : perSkill;
    if(!Array.isArray(row)||row.length!==2||!count(row[0],max)||!count(row[1],row[0]))return false;
    seen+=row[0];
    right+=row[1];
  }
  return seen===entry.answered && right===entry.correct;
}

function readArray(key){
  try{
    const list=JSON.parse(localStorage.getItem(key));
    return Array.isArray(list)?list:[];
  }catch{return [];}
}

export function learningStore(scope,exists){
  const prefix=scope+"nova-quest:learning:v2:";
  const setting=scope+"nova-quest:adaptive:v2";
  const rotation=scope+"nova-quest:rotation:v2:";
  const byGrade=g=>readArray(prefix+g).filter(row=>valid(row,g)).slice(0,20);
  const key=(game,mode)=>rotation+game.grade+":"+game.challenge+":"+mode;
  const recentList=(game,mode)=>readArray(key(game,mode)).filter(s=>typeof s==="string" && s.length<=120).slice(-336);
  function note(run,fresh){
    // A failed optional statistic must never erase the saved game itself.
    try{
      if(run.state==="results" || run.state==="ending"){
        const rows=byGrade(run.grade);
        if(rows.some(row=>row.id===run.id))return;
        // A day alone cannot order games played across grades. Keep a local
        // ordinal for ties rather than recording the child's exact play time.
        const entry=summarizeGame(run);
        const today=grades.flatMap(byGrade).filter(row=>row.day===entry.day);
        entry.sequence=1+Math.max(0,...today.map(row=>row.sequence??0));
        rows.unshift(entry);
        localStorage.setItem(prefix+run.grade,JSON.stringify(rows.slice(0,20)));
      }else if(fresh){
        // Store family IDs in oldest-first order, not selections or keys.
        const assigned=run.families ?? run.questions.map(q=>q.familyId);
        const older=recentList(run,run.mode).filter(id=>!assigned.includes(id));
        localStorage.setItem(key(run,run.mode),JSON.stringify(older.concat(assigned).slice(-336)));
      }
    }catch{ /* A fresh player or blocked storage has no history. */ }
  }
  function clearHistory(){
    try{
      for(const key of Object.keys(localStorage)){
        if(key.startsWith(prefix)||key.startsWith(rotation))localStorage.removeItem(key);
      }
      return true;
    }catch{return false;}
  }
  function adaptive(){
    try{return localStorage.getItem(setting)==="1";}
    catch{return false;}
  }
  function setAdaptive(on){
    if(!exists())return false;
    try{
      if(on)localStorage.setItem(setting,"1");
      else localStorage.removeItem(setting);
      return true;
    }catch{return false;}
  }
  return {note,clearHistory,adaptive,setAdaptive,
    recent:g=>({quick:recentList(g,"quick"),full:recentList(g,"full")}),
    history:()=>grades.flatMap(byGrade).sort((a,b)=>b.day.localeCompare(a.day)||(b.sequence??0)-(a.sequence??0))};
}

// Compare the last two completed games of the same size only. A timeout or
// a recent change of difficulty is not a reason to lower a child's setting.
export function suggestion(history,grade,focus){
  const [a,b]=history.filter(entry=>entry.grade===grade && entry.focus===focus);
  if(!b || !complete(a)||!complete(b) || a.challenge!==b.challenge || size(a)!==size(b))return null;
  const i=ladder.indexOf(a.challenge);
  const total=size(a);
  if(Math.min(a.correct,b.correct)>=total*.85)return ladder[i+1]??a.challenge;
  if(Math.max(a.correct,b.correct)<total*.60)return ladder[i-1]??a.challenge;
  return a.challenge;
}

export function summarize(history,grade,challenge){
  const entries=history.filter(entry=>entry.grade===grade && entry.challenge===challenge);
  const rows=Object.fromEntries(skills.map(name=>[name,{answered:0,correct:0}]));
  let answered=0,correct=0,total=0;
  for(const entry of entries){
    total+=size(entry);
    answered+=entry.answered;
    correct+=entry.correct;
    entry.points.forEach(([seen,right],i)=>{
      rows[skills[i]].answered+=seen;
      rows[skills[i]].correct+=right;
    });
  }
  const done=entries.filter(complete);
  const [a,b]=done.filter(entry=>size(entry)===size(done[0]) && entry.focus===done[0].focus);
  const trend=b?{latest:a.correct,previous:b.correct,total:size(a),...focusFields(a)}:null;
  const comparable=skills.filter(name=>rows[name].answered>=3);
  const rate=name=>rows[name].correct/rows[name].answered;
  comparable.sort((x,y)=>rate(x)-rate(y));
  const practice=comparable.find(name=>rate(name)<.8);
  const strength=comparable.findLast(name=>rate(name)>=.8);
  return {rows,correct,answered,total,unanswered:total-answered,complete:done.filter(missionComplete).length,
    practice,strength,trend,entries};
}
