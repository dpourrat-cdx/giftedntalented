// The learning record always uses the original item, option and skill IDs.
// Only presentation changes when a player switches editions.
export const frLevels={standard:"Standard",advanced:"Avancé","gifted-challenge":"Grand défi"};
export const frModes={quick:"Entraînement",full:"Aventure complète",reader:"Lecture seule"};
const frSkills={
  Verbal:"Vocabulaire",Math:"Mathématiques",Nonverbal:"Raisonnement visuel",
  Spatial:"Repérage dans l’espace",Patterns:"Suites",Analogies:"Analogies",
  Categories:"Classement",Logic:"Logique",
};
export const labelSkill=(skill,language)=>language==="fr"?frSkills[skill]:skill;

function required(text){
  if(typeof text!=="string" || !text.trim())throw new Error("Missing translation");
  return text;
}

export function frenchQuestion(row){
  const fr=row.fr;
  const prompt=required(fr?.prompt);
  const choices=row.choices.map(({id})=>({id,text:required(fr.choices?.[id])}));
  if(new Set(choices.map(choice=>choice.text.trim())).size!==4)throw new Error("Duplicate translation");
  const stimulus=fr.stimulus===null && row.stimulus===null ? null : required(fr.stimulus);
  return {...row,language:"fr",prompt,choices,stimulus,explanation:required(fr.explanation)};
}

export function displayRun(run,language){
  if(language!=="fr")return run;
  const questions=run.questions.map(frenchQuestion);
  const answers=run.answers.map((answer,i)=>{
    const {fr,answerId,explanation}=questions[i];
    return {...answer,chosen:fr.choices[answer.choiceId],solution:fr.choices[answerId],explanation};
  });
  return {...run,questions,answers};
}

const fractions={"1/2":"un demi","1/3":"un tiers","1/4":"un quart"};
function frenchFraction(match,top,bottom){
  if(!bottom)return match;
  return fractions[match]??top+" sur "+bottom;
}

function spokenPairs(text,row){
  if(row.skill!=="Analogies" || !text.includes(" : "))return text;
  // An ordinary colon in a prompt or in the feedback label is a pause,
  // not part of a pair. Older questions embed a model inside guillemets.
  if(text.endsWith(row.prompt) || text===row.explanation){
    return text.replaceAll(/«([^«»]+)»/gu,(_,pair)=>"«"+pair.replaceAll(" : "," pour ")+"»");
  }
  return text.replaceAll(/(Réponse|Ton choix|Réponse attendue) : | : /gu,(match,label)=>label?match:" pour ");
}

export function frenchNotation(text,row){
  text=spokenPairs(text,row);
  if(/\bcode\b/i.test(row.prompt))text=text.replaceAll(/\b[A-Z]{2,}\b/g,word=>[...word].join(" "));
  if(text===row.stimulus)text=text.replaceAll("?","élément manquant");
  const paired=row.stimulus?.includes(":")&&!/horloge|heure|minutes?/i.test(row.prompt);
  return text.replaceAll(/(\d+)(?::(\d+|\?))?/g,(match,a,b)=>{
    if(!b)return match;
    if(paired||b.length!==2)return a+" pour "+b;
    return a+" h"+(b==="00"?"":" "+b);
  }).replaceAll(/_{3,}/g,"mot manquant")
    .replaceAll(/\b(\d+) (\d+)\/(\d+)\b/g,"$1 et $2 sur $3")
    .replaceAll(/(\d+)(?:\/(\d+))?/g,frenchFraction)
    .replaceAll(" + "," plus ").replaceAll(" - "," moins ").replaceAll(" = "," égale ")
    .replaceAll(" × "," fois ").replaceAll(" ÷ "," divisé par ")
    .replaceAll(/\((\d+(?: plus \d+)+)\)/g,"ouvrir la parenthèse $1 fermer la parenthèse");
}
