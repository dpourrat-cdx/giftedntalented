import { button, el, icon, image, title, tool, guide } from "./dom.js";
import { levels, modes } from "../core/catalog.js";
import { labelSkill, frLevels, frModes, frenchNotation } from "../core/locale.js";
import { bookPage, progressText, scene } from "./books.js";

const names = { "▲":"filled triangle", "●":"filled circle", "■":"filled square", "◆":"filled diamond",
  "△":"outline triangle", "○":"outline circle", "□":"outline square", "◇":"outline diamond",
  "←":"left arrow", "→":"right arrow", "↓":"down arrow", "↑":"up arrow", "★":"star", "?":"missing" };

const frenchNames = { "▲":"triangle plein", "●":"disque plein", "■":"carré plein", "◆":"losange plein",
  "△":"triangle vide", "○":"cercle vide", "□":"carré vide", "◇":"losange vide",
  "←":"flèche vers la gauche", "→":"flèche vers la droite", "↓":"flèche vers le bas", "↑":"flèche vers le haut", "★":"étoile", "?":"signe manquant" };

export function shapeText(text,language="en") {
  const fr=language==="fr";
  const labels=fr?frenchNames:names;
  // Consume each run of spaces once, including long gaps in grid diagrams.
  const grouped=text.replaceAll(/ +/g,(gap,index)=>{
    if(index>0 && text[index-1]!=="\n" && gap.length>=3 && "▲■●△□○◇◆←↑↓→★".includes(text[index+gap.length]))return fr?", groupe suivant, ":", next group, ";
    return " ";
  });
  return Array.from(grouped,c=>labels[c] ? " "+labels[c]+" " : c).join("")
    .replaceAll(/ +/g," ").replaceAll(" ,",",").replaceAll(/ ?\n ?/g,fr?", ligne suivante, ":", next row, ").trim();
}

// A colon separates paired values in a diagram, but separates hours and
// minutes in a clock question. Use the same reading on every assessment surface.
function readNotation(text, row) {
  if(row.language==="fr")return frenchNotation(text,row);
  if (/\bcode\b/i.test(row.prompt)) text=text.replaceAll(/\b[A-Z]{2,}\b/g,word=>[...word].join(" "));
  if (text.includes(":")) {
    const paired=row.stimulus?.includes(":")&&!/\b(?:clock|time|minutes?)\b/i.test(row.prompt);
    // Consume whole digit runs even without a separator, without requiring lookbehind.
    text=text.replaceAll(/(\d+)(?::(\d+|\?))?/g,(match,a,b)=>{
      if(!b)return match;
      if(paired||b.length!==2)return a+" to "+b;
      if(b==="00")return a+" o'clock";
      return a+(b.startsWith("0")?" oh ":" ")+Number(b);
    }).replaceAll(" : "," to ");
  }
  return text.replaceAll(/_{3,}/g,"blank")
    .replaceAll(/\b(\d+) (\d+)\/(\d+)\b/g,"$1 and $2 over $3")
    .replaceAll(/(\d+)(?:\/(\d+))?/g,(match,a,b)=>b?a+" over "+b:match)
    .replaceAll(" + "," plus ").replaceAll(" - "," minus ").replaceAll(" = "," equals ")
    .replaceAll(/\((\d+(?: plus \d+)+)\)/g,"open parenthesis $1 close parenthesis");
}

// Keep French punctuation attached even at double text size. Bind only the
// preceding glyph, so a long word can still break on the narrowest phones.
function bindPunctuation(node) {
  const text=node.textContent;
  const pieces=text.split(/(«[ \u00a0\u202f]\S(?:[ \u00a0\u202f][?!:;»])*|\S(?:[ \u00a0\u202f][?!:;»])+)/gu);
  if(pieces.length>1)node.replaceChildren(...pieces.map((s,i)=>i%2?el("span","joined",s):s));
}

function questionTitle(row, index) {
  const node=index===undefined?title(row.prompt):el("h3","",(index+1)+". "+row.prompt);
  if(row.language==="fr")bindPunctuation(node);
  if(index===undefined && row.prompt.length>115)node.classList.add("long-task");
  const spoken=readNotation(node.textContent,row).replaceAll(/[▲△■□○●◇◆←→↑↓★]/g,
    mark=>" "+shapeText(mark,row.language)+" ").replaceAll(/ +/g," ").trim();
  if(spoken!==node.textContent)node.setAttribute("aria-label",spoken);
  return node;
}

// Some fonts join two filled squares into a single bar. Preserve the source
// string and spoken alternative, but give every mark its own visible cell.
function printedText(text, grid) {
  const printed=el("span","",text);
  printed.setAttribute("aria-hidden","true");
  if(!/[▲△■□○●◇◆←→↑↓★]/.test(text))return printed;
  const parts=grid?text.split(/(\n| +)/):text.split(/([▲△■□○●◇◆←→↑↓★?]+)/);
  printed.replaceChildren(...parts.map(part=>{
    if(grid && /^ +$/.test(part))return el("span","mark-space",part);
    if(!part||part==="\n"||(!grid&&!Object.hasOwn(names,part[0])))return part;
    return el("span","mark-run",...[...part].map(c=>el("span","mark",c)));
  }));
  return printed;
}

function accessibleText(tag, cls, text, row) {
  if (!text) return null;
  const visual=el(tag,cls,text);
  const fr=row.language==="fr";
  let spoken;
  if(tag==="pre" && text.includes("·") && /^[A-F ·\n]+$/.test(text)){
    visual.classList.add("visual","grid-letters","cube-net");
    spoken=text.split("\n").map((line,i)=>(fr?"Ligne ":"Row ")+(i+1)+": "+
      line.split(" ").map(c=>c==="·"?(fr?"case vide":"empty"):c).join(", ")).join(". ");
  }else if(tag==="pre" && fr && /^\d+ h \d\d {2}/.test(text)){
    const times=text.split(/ {2,}/);
    const group=el("span","clock-series");
    group.setAttribute("aria-hidden","true");
    for(const part of text.split(/( {2,})/))group.append(part.startsWith(" ")?part:el("span","",part));
    const reading=times.map(time=>time==="?"?"élément manquant":time.replace(" h "," heures ")).join(", ");
    visual.replaceChildren(group,el("span","sr",reading));
    return visual;
  }else if(tag==="pre" && /^[\d A-Z?:]+$/.test(text)){
    spoken=text.split(/ +/).map(word=>readNotation(word,row)
      .replace(/\?(?=\d)/,fr?"chiffre manquant suivi de ":"missing digit followed by ").replaceAll("?",fr?"élément manquant":"missing")).join(", ");
    visual.classList.add("sequence");
  }else if(Object.keys(names).some(glyph=>glyph!=="?" && text.includes(glyph)) || text.includes("\n")){
    spoken=/^[\d \n]+$/.test(text)?text.split("\n").map(line=>line.replaceAll(/ +/g,", ")).join(fr?", ligne suivante, ":", next row, "):shapeText(text,row.language);
    visual.classList.add("visual");
    if(text.includes("\n"))visual.classList.add("grid-letters");
    else if(tag==="pre")visual.classList.add("sequence");
  }else spoken=readNotation(text,row);
  if(tag==="pre" && row.skill==="Analogies" && text.includes(" • ")){
    const [example,task]=text.split(" • ");
    const pair=el("span","pairing",el("span","relation",example),
      el("span","separator"," • "),el("span","relation target-pair",task));
    pair.setAttribute("aria-hidden","true");
    const read=spoken.replace(" • ",fr?". Puis : ":". Then: ").replace("mot manquant","élément manquant");
    visual.replaceChildren(pair,el("span","sr",read));
  }else if(visual.classList.contains("cube-net")){
    const net=el("span","net-grid");
    net.setAttribute("aria-hidden","true");
    for(const token of text.split(/([A-F·])/)){
      net.append(token.length===1 && /[A-F·]/.test(token)?el("span",token==="·"?"hole":"face",token):token);
    }
    visual.replaceChildren(net,el("span","sr",spoken));
  }else if(spoken!==text){
    visual.replaceChildren(printedText(text,visual.classList.contains("grid-letters")),el("span","sr",spoken));
  }
  return visual;
}

const reefNotes=["shell","bell","drum","gem","audio-waveform","mic-vocal","music","music-2"];

function collection(world, complete, pending=false) {
  const track=el("div","route-progress");
  track.setAttribute("role","img");
  track.setAttribute("aria-label",complete+(world.lang==="fr"?" sur 8 ":" of 8 ")+world.collection);
  const flag=world.id==="pirate-treasure"?"flag":null;
  for(let i=0;i<8;i++) {
    let status="";
    if(i<complete)status=" done";
    else if(i===complete && pending)status=" pending";
    const token=world.id==="underwater-kingdom"?reefNotes[i]:flag;
    track.append(el("span","connection"+status,i<complete&&token?icon(token):null));
  }
  return track;
}

export function spread(world,i,{previous,next,intro=false,ending=false,report,tier,again,exit,voice}) {
  const fr=world.lang==="fr";
  const finale=world.finales?.[tier]??world.ending;
  const beat=ending || report?finale:world.chapters[i];
  if(!intro && !report)return bookPage(world,ending?8:i,{previous,next,again,exit},beat,voice);
  const finishLabel=fr?"Voir les résultats":"See results";
  const controls=el("div","actions",button("primary",report||next,report?finishLabel:beat.begin,icon("arrow-right")));
  const end=fr?"Fin":"The end";
  const mark=ending ? el("div","chapter-label",icon("flag"),end) : progressText(world,i);
  const prize=report && el("strong","prize",image("worlds/"+world.id+"/images/reward.webp"),world.reward);
  const copy=el("div","narrative",mark,collection(world,report?8:i),title(beat.heading),
    beat.speaker && el("strong","speaker",fr?beat.speaker+" raconte":beat.speaker+"’s side"),
    el("p","",beat.text),voice?.narration?.(world,beat,false),prize,controls);
  return el("article","spread"+(ending?" finale":""),scene(world,beat),copy);
}

function timeLabel(ms) {
  const seconds=Math.ceil(ms/1000);
  return Math.floor(seconds/60)+":"+String(seconds%60).padStart(2,"0");
}

export function updateClock(run) {
  const clock=document.querySelector("time");
  if (clock) clock.textContent=timeLabel(run.remaining);
}

function choicesFor(row, selected, submit) {
  const grid=el("div","answers");
  if(row.choices.every(c=>/^[▲△■□○●◇◆←→↑↓★]{1,5}$/.test(c.text)))grid.classList.add("glyphs");
  row.choices.forEach((choice,index)=>{
    const letters="ABCD";
    const btn=button("answer",()=>submit(choice.id),el("span","letter",letters[index]),
      accessibleText("span","answer-label",choice.text,row));
    if (selected) {
      btn.disabled=true;
      const correct=choice.id===row.answerId;
      if (correct || selected.choiceId===choice.id) {
        btn.classList.add(correct?"right":"wrong");
        btn.append(icon(correct?"circle-check":"circle-x"));
      }
    }
    grid.append(btn);
  });
  return grid;
}

function nextLabel(language,quick,milestone,last){
  if(quick && language==="fr")return last?"Voir les résultats":"Question suivante";
  if(quick)return last?"See results":"Next puzzle";
  if(!milestone)return language==="fr"?"Continuer":"Continue";
  if(language==="fr")return last?"Voir la fin":"Chapitre suivant";
  return last?"See the ending":"Next chapter";
}

function focusNext(verdict,go){
  verdict.addEventListener("keydown",event=>{
    if (event.key==="Tab" && !event.shiftKey && !event.altKey && !event.metaKey && !event.ctrlKey) {
      event.preventDefault();
      go.focus();
    }
  });
}

function explainPick(answer,fr){
  if(answer.correct)return (fr?"Réponse : ":"Answer: ")+answer.solution;
  return fr?"Ton choix : "+answer.chosen.replace(/[.]$/,"")+". Réponse attendue : "+answer.solution.replace(/[.]$/,"")+".":
    "You chose "+answer.chosen+". The answer is "+answer.solution+".";
}

function answerFeedback(world,run,send,part,milestone){
  const {slot,questions,answers}=run;
  const accepted=answers[slot];
  const row=questions[slot];
  const total=questions.length;
  const quick=run.mode==="quick";
  const fr=row.language==="fr";
  const correct=fr?"Bravo !":"That's right!";
  const retry=fr?"Voyons la solution":"Let's work it out";
  const verdict=el("h2","",icon(accepted.correct?"circle-check":"lightbulb"),
    accepted.correct?correct:retry);
  verdict.tabIndex=-1;
  const detail=explainPick(accepted,fr);
  const last=run.slot+1===total;
  const label=nextLabel(world.lang,quick,milestone,last);
  const go=button("primary",()=>send("continue"),label,icon("arrow-right"));
  focusNext(verdict,go);
  const feedback=el("div","feedback",verdict,accessibleText("strong","",detail,row),accessibleText("p","",row.explanation,row));
  if(milestone){
    const beat=world.chapters[part];
    feedback.append(el("div","chapter-close",el("strong","",icon(world.symbol),beat.earned),el("p","",beat.close)),
      el("div","actions",go,button("secondary",()=>send("map"),icon("map"),world.lang==="fr"?"Carte":"Map")));
  }else feedback.append(go);
  return feedback;
}

export function puzzle(world, run, send, part=0, milestone=false) {
  const row=run.questions[run.slot];
  const accepted=run.answers[run.slot];
  const total=run.questions.length;
  const quick=run.mode==="quick";
  const bar=el("progress");
  bar.max=total;
  bar.value=run.answers.length;
  const fr=row.language==="fr";
  bar.setAttribute("aria-label",fr?"Questions traitées":"Questions answered");
  const number=el("span","",(fr?"Question ":"Puzzle ")+(run.slot+1)+(fr?" sur ":" of ")+total);
  const meta=el("div","play-meta",quick?el("strong","practice-name",icon("zap"),fr?frModes.quick:modes.quick):progressText(world,part),
    el("span","skill",labelSkill(row.skill,row.language)),run.timed && el("time","",timeLabel(run.remaining)),number);
  const status=quick?meta:el("div","progress-band",guide(world,"thinking"),meta,collection(world,part));
  const copy=el("div","puzzle-copy",status,bar,questionTitle(row),
    accessibleText("pre","stimulus",row.stimulus,row),choicesFor(row,accepted,id=>send("answer",id)));
  if (accepted) {
    const feedback=answerFeedback(world,run,send,part,milestone);
    copy.append(feedback);
  }
  if(quick)return el("section","puzzle practice",copy);
  // The assessment and its explanation always retain their reviewed language.
  copy.lang=fr?"fr":"en";
  for(const item of copy.querySelectorAll(".chapter-label,.route-progress,.chapter-close,.feedback button")){
    item.lang=world.lang||"en";
  }
  return el("section","puzzle",el("aside","scene-strip",scene(world,world.chapters[part]),
    el("span","",world.chapters[part].heading)),copy);
}

// Follow the reef's dive, loop and ascent in the same coordinate space as its stops.
function reefStaff() {
  const ns="http://www.w3.org/2000/svg";
  const staff=document.createElementNS(ns,"svg");
  staff.setAttribute("class","staff");
  staff.setAttribute("viewBox","0 0 120 100");
  staff.setAttribute("aria-hidden","true");
  for(let i=-2;i<=2;i++){
    const line=document.createElementNS(ns,"path");
    line.setAttribute("d","M13 12 C42 14 55 31 41 32 S-3 46 16 56 S24 74 41 79 S57 90 70 86 S115 86 98 72 S56 60 74 46 S100 37 102 21");
    line.setAttribute("transform","translate(0 "+(i*1.6)+")");
    staff.append(line);
  }
  return staff;
}

function tracedRoute(points) {
  const ns="http://www.w3.org/2000/svg";
  const path=document.createElementNS(ns,"svg");
  path.setAttribute("class","story-route");
  path.setAttribute("viewBox","0 0 480 400");
  path.setAttribute("aria-hidden","true");
  const line=document.createElementNS(ns,"polyline");
  line.setAttribute("points",points.map(([x,y])=>[4.8*x,4*y].join(",")).join(" "));
  path.append(line);
  return path;
}

export function journey(world, index, travel, recall, back) {
  const list=el("ol","trail");
  world.chapters.forEach((beat,i)=>{
    const label=i<index?icon("check"):String(i+1);
    const marker=el("li",i<=index?"reached":"");
    if(world.route){
      const [x,y]=world.route[i];
      marker.style.left=x+"%";
      marker.style.top=y+"%";
    }
    if(i<=index) {
      const action=button("station",i===index?travel:()=>recall(i),label);
      action.dataset.station=String(i+1);
      const recallLabel=(world.lang==="fr"?"Revoir : ":"Revisit ")+beat.heading;
      action.title=world.location+" "+(i+1)+": "+(i===index?world.action:recallLabel);
      action.setAttribute("aria-label",action.title);
      marker.append(action);
    }else{
      marker.append(label);
      marker.setAttribute("aria-label",world.location+" "+(i+1));
    }
    if (index===i)marker.setAttribute("aria-current","step");
    list.append(marker);
  });
  const scene=el("div","map-art",image("worlds/"+world.id+"/images/map.webp",world.mapAlt),
    world.route && tracedRoute(world.route),
    world.id==="underwater-kingdom"&&reefStaff(),list);
  return el("section","journey",scene,el("div","map-copy",progressText(world,index),collection(world,index,true),
    title(world.chapters[index].earned),el("p","",world.chapters[index].close),
    button("primary",travel,icon(world.symbol),world.action),
    back&&button("secondary",back,icon("arrow-left"),world.lang==="fr"?"Retour à la réponse":"Back to feedback")));
}

export function memoryPage(world,index){
  const beat=world.chapters[index];
  return el("div","copy memory",scene(world,beat),el("p","",beat.text),el("p","",beat.close));
}

function reviewQuestion(row,a,i) {
  const prompt=questionTitle(row,i);
  const fr=row.language==="fr";
  const chosen=a?(fr?"Ton choix : ":"Your choice: ")+a.chosen:(fr?"Sans réponse":"Unanswered");
  const answer=row.choices.find(c=>c.id===row.answerId).text;
  return el("article","review-row",prompt,accessibleText("pre","stimulus",row.stimulus,row),
    accessibleText("p","",chosen,row),accessibleText("strong","",(fr?"Réponse : ":"Answer: ")+answer,row),
    accessibleText("p","",row.explanation,row));
}

function resultActions(run,fr,{replay,change,read,nextStory}){
  const changeLabel=fr?"Changer d’histoire":"Change story";
  const quick=run.mode==="quick";
  return el("div","actions",
    nextStory && button("next-story",nextStory,icon("sparkles"),
      el("span","",el("small","",fr?"Nouvelle aventure débloquée":"New adventure unlocked"),run.opened.title),icon("arrow-right")),
    read && button("read-story",read,icon("book-open"),el("span","",el("small","",fr?"Lecture débloquée":"Story Only unlocked"),fr?"Lire l’histoire":"Read the story"),icon("arrow-right")),
    button("primary",replay,fr?"Rejouer":"Play again",icon("rotate-ccw")),
    button("secondary",change,quick?(fr?"Changer d’activité":"Choose activity"):changeLabel),tool("printer",fr?"Imprimer":"Print results",()=>window.print()));
}

function appendAdventureSummary(summary,world,run,fr,tier,scores){
  if (run.mode==="full") {
    if(run.timed && run.remaining===0){
      const end=world.finales[tier];
      summary.append(el("div","time-ending",scene(world,end),
        el("div","",el("strong","kicker",fr?"Temps écoulé":"Time's up"),el("h2","",end.heading),el("p","",end.text))));
    }
    const skills=el("ul","summary-grid");
    for (const [name,s] of Object.entries(scores.bySkill)) {
      skills.append(el("li","",labelSkill(name,run.questions[0].language),el("strong","",s.correct+"/"+s.total)));
    }
    skills.lang=run.questions[0].language==="fr"?"fr":"en";
    summary.append(skills);
  }
}

function frenchCount({answered,unanswered}){
  if(!unanswered)return "Tu as répondu à toutes les questions.";
  const count=unanswered===1?"Une question":unanswered+" questions";
  return answered+" réponse"+(answered>1?"s":"")+". "+count+" sans réponse.";
}

function resultHeading(world,run,scores,quick,fr){
  return el("section",quick?"results practice-results":"results",
    el("div","config-top",el("div","kicker",icon(quick?"zap":"star"),fr?"Niveau "+world.grade+" / "+frModes[run.mode]+" / "+frLevels[run.challenge]:"Grade "+world.grade+" / "+modes[run.mode]+" / "+levels[run.challenge]),
      !quick&&guide(world,"cheer")),
    title(fr?"Résultat : "+scores.correct+" sur "+scores.total:scores.correct+" out of "+scores.total+" correct"),
    !quick && el("p","",world.title),
    el("p","counts",fr?frenchCount(scores):scores.answered+" answered, "+scores.unanswered+" unanswered"));
}

export function results(world,run,replay,change,scores,{tier,read,nextStory}={}) {
  const quick=run.mode==="quick";
  const fr=world.lang==="fr";
  const summary=resultHeading(world,run,scores,quick,fr);
  appendAdventureSummary(summary,world,run,fr,tier,scores);
  summary.append(resultActions(run,fr,{replay,change,read,nextStory}));
  if (scores.correct<scores.total) {
    const translated=run.questions[0].language==="fr";
    const review=el("details","review",el("summary","",(translated?"Revoir les questions à retravailler (":"Review missed puzzles (")+(scores.total-scores.correct)+")"));
    run.questions.forEach((q,i)=>{if(!run.answers[i]?.correct)review.append(reviewQuestion(q,run.answers[i],i));});
    review.lang=translated?"fr":"en";
    summary.append(review);
  }
  return summary;
}
