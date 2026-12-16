import { cell, skills, levels, questionCount, gradeByWorld } from "./catalog.js";
import { evaluateChoice, totals } from "./score.js";

function shuffled(items, random) {
  const copy = items.slice();
  for (let i=copy.length-1; i>0; i--) {
    const j = Math.floor(random()*(i+1));
    [copy[i],copy[j]] = [copy[j],copy[i]];
  }
  return copy;
}

function playable(q) {
  return (q.status === undefined || q.status === "approved") &&
    q.itemId && q.familyId && Number.isInteger(q.revision) && q.revision > 0 &&
    q.choices.length === 4 && new Set(q.choices.map(c=>c.id)).size === 4 &&
    q.choices.some(c=>c.id === q.answerId);
}

function select(options, bank, random) {
  const {mode, grade, challenge, seen} = options;
  const used = new Set();
  const recent = new Set(seen);
  const history=options.history;
  const order=ids=>new Map(ids?.map((id,i)=>[id,i+1]));
  const own=order(history?.[mode]);
  const other=order(history?.[mode==="quick"?"full":"quick"]);
  const rank=(map,q)=>map.get(q.familyId)??0;
  const compare=(a,b)=>history ? rank(own,a)-rank(own,b) || rank(other,a)-rank(other,b) :
    Number(recent.has(a.familyId))-Number(recent.has(b.familyId));
  const size = questionCount[mode]/skills.length;
  const selected = [];
  for (const skill of skills) {
    const target = cell({grade, skill, challenge});
    const pool = bank.filter(q => cell(q) === target && playable(q));
    const ordered = shuffled(pool, random).sort(compare);
    let taken = 0;
    for (const q of ordered) {
      if (used.has(q.familyId) || used.has(q.itemId)) continue;
      used.add(q.familyId);
      used.add(q.itemId);
      selected.push(Object.freeze({...q, choices:Object.freeze(shuffled(q.choices, random))}));
      if (++taken === size) break;
    }
    if (taken < size) throw new Error("Short question pool: " + target);
  }
  return Object.freeze(selected);
}

export function startRun(options, bank, random = Math.random) {
  const {mode, grade, challenge, releaseId, worldId, timed} = options;
  const available = mode==="quick" && worldId===null ? Object.values(gradeByWorld).includes(grade)
    : typeof worldId==="string" && gradeByWorld[worldId]===grade;
  if (!["quick","full"].includes(mode) || !Object.hasOwn(levels,challenge) ||
      !Number.isInteger(grade) || !available ||
      typeof releaseId !== "string" || !releaseId || typeof timed !== "boolean" ||
      (timed && mode !== "full")) throw new Error("Unsupported setup");
  return {
    id: crypto.randomUUID(), grade, worldId, challenge, mode, releaseId, timed:Boolean(timed),
    questions:select(options, bank, random), state:mode==="quick"?"question":"intro", slot:0, answers:[],
    remaining:timed ? 1920000 : null,
  };
}

export const result = run => totals(run.questions, run.answers);
export const chapter = run => Math.floor(run.slot / (run.questions.length / skills.length));
export const closesChapter = run => run.mode==="full" && (run.slot+1) % (run.questions.length / skills.length)===0;

// Match Classic's rounded percentage bands, including unanswered questions in the total.
export function endingIndex(run) {
  if (run.mode!=="full" || !["ending","results"].includes(run.state)) return null;
  const {correct,total}=result(run);
  const percent=Math.round(100*correct/total);
  return [60,75,85,95,101].findIndex(limit=>percent<limit);
}

function next(run) {
  switch (run.state) {
    case "chapter":
    case "feedback": {
      const slot = run.slot + 1;
      if(slot===run.questions.length) return {...run,state:run.mode==="quick"?"results":"ending"};
      return {...run,state:closesChapter(run)?"intro":"question",slot};
    }
    case "ending":
      return {...run,state:"results"};
    default:
      return run;
  }
}

export function transition(run, event) {
  if (run.id !== event.runId || run.slot !== event.slot) return run;
  if (event.type === "continue") return next(run);
  if (event.type === "map" && run.state==="feedback" && closesChapter(run)) return {...run,state:"chapter"};
  if (event.type === "return" && run.state==="chapter") return {...run,state:"feedback"};
  if (event.type === "begin" && run.state === "intro") return {...run, state:"question"};
  if (run.state !== "question") return run;
  if (event.type === "tick" && run.timed && event.ms > 0 && Number.isFinite(event.ms)) {
    const remaining = Math.max(0,run.remaining - event.ms);
    return {...run, remaining, state: remaining ? "question" : "results"};
  }
  if (event.type !== "answer") return run;
  const question = run.questions[run.slot];
  if (!question.choices.some(c=>c.id===event.choiceId)) return run;
  const accepted = evaluateChoice(question,event.choiceId);
  return {...run, state:"feedback", answers:[...run.answers,accepted]};
}
