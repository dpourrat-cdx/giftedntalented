import { button, el, icon, image, title, tool, guide, starRow, timeLabel } from "./dom.js";
import { badgeTarget, starLevels } from "../core/catalog.js";
import { strings, frenchNotation, spanishNotation } from "../core/locale.js";
import { bookPage, progressText, scene } from "./books.js";

// The glyphs with a spoken name. Every language names the same set.
const names = strings("en").shapes;

export function shapeText(text,language="en") {
  const {shapes:labels,speech}=strings(language);
  // Consume each run of spaces once, including long gaps in grid diagrams.
  const grouped=text.replaceAll(/ +/g,(gap,index)=>{
    if(index>0 && text[index-1]!=="\n" && gap.length>=3 && "▲■●△□○◇◆←↑↓→★".includes(text[index+gap.length]))return speech.nextGroup;
    return " ";
  });
  return Array.from(grouped,c=>labels[c] ? " "+labels[c]+" " : c).join("")
    .replaceAll(/ +/g," ").replaceAll(" ,",",").replaceAll(/ ?\n ?/g,speech.nextRow).trim();
}

// A colon separates paired values in a diagram, but separates hours and
// minutes in a clock question. Use the same reading on every assessment surface.
function englishNotation(text, row) {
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

// How each question language reads numbers, times and symbols aloud.
const notation={en:englishNotation,fr:frenchNotation,es:spanishNotation};
const readNotation=(text,row)=>(notation[row.language]??englishNotation)(text,row);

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

function sequenceParts(text,language){
  const words=text.split(/ +/);
  if(language!=="es")return words;
  // Read a spaced ratio as one item, even in a sequence containing clock times.
  const parts=[];
  for(let i=0;i<words.length;i++){
    if(words[i+1]===":" && /^\d+$/.test(words[i]) && /^(?:\d+|\?)$/.test(words[i+2])){
      parts.push(words.slice(i,i+3).join(" "));
      i+=2;
    }else if(words[i])parts.push(words[i]);
  }
  return parts;
}

function accessibleText(tag, cls, text, row) {
  if (!text) return null;
  const visual=el(tag,cls,text);
  const fr=row.language==="fr";
  const {speech}=strings(row.language);
  let spoken;
  if(tag==="pre" && text.includes("·") && /^[A-F ·\n]+$/.test(text)){
    visual.classList.add("visual","grid-letters","cube-net");
    spoken=text.split("\n").map((line,i)=>speech.row(i+1)+": "+
      line.split(" ").map(c=>c==="·"?speech.empty:c).join(", ")).join(". ");
  }else if(tag==="pre" && fr && /^\d+ h \d\d {2}/.test(text)){
    // A French clock series ("3 h 15  4 h 30") reads each time in full.
    const times=text.split(/ {2,}/);
    const group=el("span","clock-series");
    group.setAttribute("aria-hidden","true");
    for(const part of text.split(/( {2,})/))group.append(part.startsWith(" ")?part:el("span","",part));
    const reading=times.map(time=>time==="?"?"élément manquant":time.replace(" h "," heures ")).join(", ");
    visual.replaceChildren(group,el("span","sr",reading));
    return visual;
  }else if(tag==="pre" && /^[\d A-Z?:]+$/.test(text)){
    const parts=sequenceParts(text,row.language);
    spoken=parts.map(word=>readNotation(word,row)
      .replace(/\?(?=\d)/,speech.missingDigit).replaceAll("?",speech.missing)).join(", ");
    visual.classList.add("sequence");
  }else if(Object.keys(names).some(glyph=>glyph!=="?" && text.includes(glyph)) || text.includes("\n")){
    spoken=/^[\d \n]+$/.test(text)?text.split("\n").map(line=>line.replaceAll(/ +/g,", ")).join(speech.nextRow):shapeText(text,row.language);
    visual.classList.add("visual");
    if(text.includes("\n"))visual.classList.add("grid-letters");
    else if(tag==="pre")visual.classList.add("sequence");
  }else spoken=readNotation(text,row);
  if(tag==="pre" && row.skill==="Analogies" && text.includes(" • ")){
    const [example,task]=text.split(" • ");
    const pair=el("span","pairing",el("span","relation",example),
      el("span","separator"," • "),el("span","relation target-pair",task));
    pair.setAttribute("aria-hidden","true");
    const read=spoken.replace(" • ",speech.thenCue).replace(speech.blank,speech.pairBlank);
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
  track.setAttribute("aria-label",strings(world.lang).outOf(complete,8)+" "+world.collection);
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

function endingPicker(t,tier,best,selectEnding){
  const row=el("div","ending-picker");
  row.setAttribute("role","group");
  row.setAttribute("aria-label",t.endings.choose);
  for(let i=0;i<5;i++){
    const locked=i>best;
    const btn=button("",()=>selectEnding(i),String(i+1),locked && icon("lock"));
    let note=i===best?t.endings.best:null;
    if(locked)note=t.endings.locked(t.levels[starLevels[i-2]]);
    const label=[t.endings.label(i+1),note].filter(Boolean).join(" · ");
    btn.title=label;
    btn.setAttribute("aria-label",label);
    btn.disabled=locked;
    btn.setAttribute("aria-pressed",String(i===tier));
    row.append(btn);
  }
  return el("div","ending-choices",el("div","chapter-label",icon("flag"),t.endings.label(tier+1)),
    el("strong","",t.endings.choose),row);
}

function endingMessage(t,tier,best){
  if(tier<2)return t.endings.retry;
  if(tier===4)return t.endings.top;
  if(best>tier)return t.endings.kept(best+1);
  return t.endings.next(t.levels[starLevels[tier-1]],tier+2);
}

function readerEndings(t,ending,tier,best,selectEnding){
  if(!ending || !Number.isInteger(best) || !selectEnding)return null;
  return endingPicker(t,tier,best,selectEnding);
}

export function spread(world,i,{previous,next,intro=false,ending=false,report,tier,best,selectEnding,again,exit,voice,earned,challenge}) {
  const t=strings(world.lang);
  const finale=world.finales?.[tier]??world.ending;
  const beat=ending || report?finale:world.chapters[i];
  if(!intro && !report){
    const endings=readerEndings(t,ending,tier,best,selectEnding);
    return bookPage(world,ending?8:i,{previous,next,again,exit,endings},beat,voice);
  }
  const controls=el("div","actions",button("primary",report||next,report?t.play.seeResults:beat.begin,icon("arrow-right")));
  const mark=ending ? el("div","chapter-label",icon("flag"),t.endings.label(tier+1)) : progressText(world,i);
  const prize=report && earned && el("strong","prize",image("worlds/"+world.id+"/images/reward.webp"),
    el("span","",world.reward,challenge&&starRow(starLevels.indexOf(challenge)+1,t)));
  const copy=el("div","narrative",mark,collection(world,report?8:i),title(beat.heading),
    beat.speaker && el("strong","speaker",t.play.speaker(beat.speaker)),
    el("p","",beat.text),voice?.narration?.(world,beat,false),
    report && el("strong","ending-tip",endingMessage(t,tier,best)),prize,controls);
  return el("article","spread"+(ending?" finale":""),scene(world,beat),copy);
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
  const t=strings(language);
  if(quick)return last?t.play.seeResults:t.play.nextPuzzle;
  if(!milestone)return t.play.continue;
  return last?t.play.seeEnding:t.play.nextChapter;
}

function focusNext(verdict,go){
  verdict.addEventListener("keydown",event=>{
    if (event.key==="Tab" && !event.shiftKey && !event.altKey && !event.metaKey && !event.ctrlKey) {
      event.preventDefault();
      go.focus();
    }
  });
}

function explainPick(answer,t){
  if(answer.correct)return t.play.answer(answer.solution);
  return t.play.wrongAnswer(answer.chosen,answer.solution);
}

function answerFeedback(world,run,send,part,milestone){
  const {slot,questions,answers}=run;
  const accepted=answers[slot];
  const row=questions[slot];
  const total=run.total ?? questions.length;
  const quick=run.mode==="quick";
  const t=strings(row.language);
  const verdict=el("h2","",icon(accepted.correct?"circle-check":"lightbulb"),
    accepted.correct?t.play.right:t.play.retry);
  verdict.tabIndex=-1;
  const detail=explainPick(accepted,t);
  const last=run.slot+1===total;
  const label=nextLabel(world.lang,quick,milestone,last);
  const go=button("primary",()=>send("continue"),label,icon("arrow-right"));
  focusNext(verdict,go);
  const feedback=el("div","feedback",verdict,accessibleText("strong","",detail,row),accessibleText("p","",row.explanation,row));
  if(milestone){
    const beat=world.chapters[part];
    feedback.append(el("div","chapter-close",el("strong","",icon(world.symbol),beat.earned),el("p","",beat.close)),
      el("div","actions",go,button("secondary",()=>send("map"),icon("map"),strings(world.lang).play.map)));
  }else feedback.append(go);
  return feedback;
}

export function puzzle(world, run, send, part=0, milestone=false) {
  const row=run.questions[run.slot];
  const accepted=run.answers[run.slot];
  const total=run.total ?? run.questions.length;
  const quick=run.mode==="quick";
  const bar=el("progress");
  bar.max=total;
  bar.value=run.answers.length;
  const t=strings(row.language);
  bar.setAttribute("aria-label",t.play.answered);
  const number=el("span","",t.play.number(run.slot+1,total));
  const meta=el("div","play-meta",quick?el("strong","practice-name",icon("zap"),t.modes.quick):progressText(world,part),
    el("span","skill",t.skills[row.skill]),run.timed && el("time","",timeLabel(run.remaining)),number);
  const status=quick?meta:el("div","progress-band",guide(world,"thinking"),meta,collection(world,part));
  const copy=el("div","puzzle-copy",status,bar,questionTitle(row),
    accessibleText("pre","stimulus",row.stimulus,row),choicesFor(row,accepted,id=>send("answer",id)));
  if (accepted) {
    const feedback=answerFeedback(world,run,send,part,milestone);
    copy.append(feedback);
  }
  if(quick)return el("section","puzzle practice",copy);
  // The assessment and its explanation always retain their reviewed language.
  copy.lang=row.language||"en";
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
      const recallLabel=strings(world.lang).play.revisit(beat.heading);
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
    back&&button("secondary",back,icon("arrow-left"),strings(world.lang).play.backToFeedback)));
}

export function memoryPage(world,index){
  const beat=world.chapters[index];
  return el("div","copy memory",scene(world,beat),el("p","",beat.text),el("p","",beat.close));
}

function reviewQuestion(row,a,i) {
  const prompt=questionTitle(row,i);
  const t=strings(row.language);
  const chosen=a?t.results.yourChoice+a.chosen:t.results.unanswered;
  const answer=row.choices.find(c=>c.id===row.answerId).text;
  return el("article","review-row",prompt,accessibleText("pre","stimulus",row.stimulus,row),
    accessibleText("p","",chosen,row),accessibleText("strong","",t.results.answer+answer,row),
    accessibleText("p","",row.explanation,row));
}

function resultActions(run,t,{replay,change,read,nextStory}){
  const quick=run.mode==="quick";
  return el("div","actions",
    nextStory && button("next-story",nextStory,icon("sparkles"),
      el("span","",el("small","",t.results.nextStory),run.opened.title),icon("arrow-right")),
    read && button("read-story",read,icon("book-open"),el("span","",el("small","",t.results.readerUnlocked),t.results.readStory),icon("arrow-right")),
    button("primary",replay,t.results.playAgain,icon("rotate-ccw")),
    button("secondary",change,quick?t.results.chooseActivity:t.changeStory),tool("printer",t.results.print,()=>window.print()));
}

function appendAdventureSummary(summary,world,run,t,tier,scores,levelUp){
  if (run.mode==="full") {
    if(Number.isInteger(tier)){
      const target=run.earned && levelUp && starLevels[(run.best??tier)-1];
      const next=target && button("level-up",()=>levelUp(target),
        t.endings.next(t.levels[target],(run.best??tier)+2),icon("arrow-right"));
      summary.append(el("div","ending-result",icon("flag"),el("strong","",t.endings.label(tier+1)),
        tier>=2 && (!next || run.best>tier) && el("span","",endingMessage(t,tier,run.best)),next));
    }
    const missing=badgeTarget(scores.total)-scores.correct;
    if(!scores.unanswered && missing>0){
      summary.append(el("div","badge-goal",icon("target"),t.results.shortfall(missing, badgeTarget(scores.total))));
    }
    if(run.timed && run.remaining===0){
      const end=world.finales[tier];
      summary.append(el("div","time-ending",scene(world,end),
        el("div","",el("strong","kicker",t.results.timeUp),el("h2","",end.heading),el("p","",end.text))));
    }
    const language=run.questions[0].language||"en";
    const skills=el("ul","summary-grid");
    for (const [name,s] of Object.entries(scores.bySkill)) {
      skills.append(el("li","",strings(language).skills[name],el("strong","",s.correct+"/"+s.total)));
    }
    skills.lang=language;
    summary.append(skills);
  }
}

function resultHeading(world,run,scores,quick,t){
  return el("section",quick?"results practice-results":"results",
    el("div","config-top",el("div","kicker",icon(quick?"zap":"compass"),t.grade(world.grade)+" / "+t.modes[run.mode]+" / "+t.levels[run.challenge]),
      !quick&&guide(world,"cheer")),
    title(t.results.score(scores.correct,scores.total)),
    !quick && el("p","",world.title),
    run.focus && el("p","",t.skills[run.focus]),
    el("p","counts",t.results.counts(scores)));
}

export function results(world,run,replay,change,scores,{tier,read,nextStory,levelUp}={}) {
  const quick=run.mode==="quick";
  const t=strings(world.lang);
  const summary=resultHeading(world,run,scores,quick,t);
  appendAdventureSummary(summary,world,run,t,tier,scores,levelUp);
  summary.append(resultActions(run,t,{replay,change,read,nextStory}));
  if (scores.correct<scores.total) {
    // The review stays in the language of the questions themselves.
    const language=run.questions[0].language||"en";
    const review=el("details","review",el("summary","",strings(language).results.review(scores.total-scores.correct)));
    run.questions.forEach((q,i)=>{if(!run.answers[i]?.correct)review.append(reviewQuestion(q,run.answers[i],i));});
    review.lang=language;
    summary.append(review);
  }
  return summary;
}
