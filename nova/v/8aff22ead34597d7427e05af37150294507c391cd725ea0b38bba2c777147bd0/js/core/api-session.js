// The server owns the cursor. The presentation can still be one screen
// behind it (feedback, map or final feedback) when a child leaves.
import { skills } from "./catalog.js";
import { rotationHints } from "./question-api.js";
import { localizeRun } from "./api-locale.js";

// This copy belongs to the opt-in API rehearsal, not the static reader.
// Only locales enabled by the release gate may reach this screen.
const pendingLabels={
  es:{answer:"Comprobando tu respuesta…",timeout:"Preparando tus resultados…",restart:"Empezar de nuevo",
    conflict:"No pudimos confirmar esta jugada. Puedes empezar otra partida. Tus puntajes anteriores se conservarán.",
    stale:"Las preguntas cambiaron. Vuelve a cargar la página antes de empezar otra partida.",
    retired:"Esta serie de preguntas ya no está disponible. Puedes empezar otra partida."},
  en:{answer:"Checking your answer...",timeout:"Preparing your results...",restart:"Start over",
    conflict:"We couldn't confirm this turn. You can start a new game. Your previous scores will stay saved.",
    stale:"The questions have changed. Reload the page before you start a new game.",
    retired:"This set of questions is no longer available. You can start a new game."},
  fr:{answer:"Vérification de ta réponse…",timeout:"Préparation de tes résultats…",restart:"Recommencer",
    conflict:"Impossible de confirmer ce tour. Tu peux commencer une nouvelle partie. Tes anciens scores seront conservés.",
    stale:"Les questions ont changé. Recharge la page avant de commencer une nouvelle partie.",
    retired:"Cette série de questions n’est plus disponible. Tu peux commencer une nouvelle partie."},
};
export const pendingLabel=(type,language)=>pendingLabels[language][type];

export async function openRun(api, {setup,release,locales,hints,game,signal}) {
  const body = game
    ? await api.resume({setup,release,locales,game,signal,waitForBoot:true})
    : await api.start({setup,release,locales,hints:rotationHints(hints),signal,waitForBoot:true});
  const review = body.review ?? [];
  const questions = review.map(row => row.question);
  if (body.question) questions.push(body.question);
  const prior = game?.pending;
  const initialTime = setup.timed ? 1920000 : null;
  return {
    ...body.setup, id:body.runId, releaseId:body.release.releaseId, digest:body.release.digest, receipt:body.receipt,
    families:body.families, total:body.total, locales, questions, totals:body.totals,
    answers:review.map(row => row.feedback), slot:prior?.slot ?? 0,
    state:prior?.state ?? (setup.mode === "quick" ? "question" : "intro"),
    remaining:prior ? prior.remaining : initialTime,
    pendingAction:prior?.action ?? null,
  };
}

export async function submit(api, run, choiceId, signal, requestId) {
  const reply = await api.answer(run,choiceId,signal,requestId);
  return feedback(run,reply);
}

function feedback(run,reply) {
  return {...run, state:"feedback", receipt:reply.receipt, pendingAction:null,
    answers:[...run.answers,reply.accepted], totals:reply.totals,
    questions:reply.next ? [...run.questions,reply.next] : run.questions};
}

export async function expire(api, run, signal, requestId) {
  const reply = await api.timeout(run,signal,requestId);
  return timedOut(run,reply);
}

function timedOut(run,reply) {
  return {...run, state:"results", receipt:reply.receipt, pendingAction:null,
    totals:reply.totals, unanswered:reply.unanswered,
    questions:run.questions.slice(0,run.slot).concat(reply.unanswered.map(row => row.question))};
}

export async function reconcile(api,run,digest,signal) {
  const reply=await api.reconcile(run,{releaseId:run.releaseId,digest},signal);
  if(reply.status==="timed-out")return timedOut(run,reply);
  return feedback(run,{...reply,accepted:reply.review.at(-1).feedback,next:reply.question});
}

// Keep the persisted view separate from the in-flight transport state.
export function phase(run) {
  if(!run.pendingAction)return run.state;
  if(run.pendingAction.conflicted)return "recovery";
  return run.pendingAction.type==="answer"?"submitting":"timing-out";
}

// The single language adapter lives in api-locale.js (US12).
export const present = (run, language) => localizeRun(run, language);

export const chapter = run => Math.floor(run.slot * skills.length / run.total);
export const closesChapter = run => run.mode === "full" && (run.slot+1) % (run.total / skills.length) === 0;
export const result = run => run.totals;
export function endingIndex(run) {
  if (run.mode !== "full" || !run.totals || !["ending","results"].includes(run.state)) return null;
  const percent = Math.round(100 * run.totals.correct / run.total);
  return [60,75,85,95,101].findIndex(limit => percent < limit);
}

export function transition(run, {runId,slot,type,ms}) {
  if (run.id !== runId || run.slot !== slot || run.pendingAction) return run;
  if (type === "tick" && run.timed && run.state === "question" && Number.isFinite(ms) && ms > 0) {
    return {...run,remaining:Math.max(0,run.remaining-ms)};
  }
  if (type === "begin" && run.state === "intro") return {...run,state:"question"};
  if (type === "map" && run.state === "feedback" && closesChapter(run)) return {...run,state:"chapter"};
  if (type === "return" && run.state === "chapter") return {...run,state:"feedback"};
  if (type !== "continue") return run;
  return advance(run);
}

function advance(run) {
  const {slot}=run;
  if (run.state === "ending") return {...run,state:"results"};
  if (run.state !== "feedback" && run.state !== "chapter") return run;
  if (slot+1 === run.total) {
    if (!run.totals) throw new Error("Missing terminal score");
    return {...run,state:run.mode === "quick" ? "results" : "ending"};
  }
  if (!run.questions[slot+1]) throw new Error("Missing next question");
  return {...run,slot:slot+1,state:closesChapter(run) ? "intro" : "question"};
}
