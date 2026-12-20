// Device voices are optional. Never fall back to a remote speech service.
// Only the book's visible prose may enter the synthesizer.
import { el, icon, tool } from "./views/dom.js";
import { known, strings } from "./core/locale.js";

let current;
let pending;
const preferredVoice={};
let speed=1;
let readThrough=false;
const voiceId=v=>[v.lang,v.name,v.voiceURI].join(":");

export function stopNarration(){
  current?.stop();
}

const dialogue=/^\s*["“«—]/u;
const limit=180;

function endsDialogue(before){
  if(!dialogue.test(before))return false;
  // A closing quote or Spanish speaker tag returns us to the narrator.
  return /[”»]|".+"| —\p{Ll}/u.test(before) && !before.endsWith("—.");
}

function* naturalSpaces(text){
  for(const {index,0:gap} of text.slice(0,limit+1).matchAll(/\s+/gu)){
    const next=index+gap.length;
    if(!index || next===text.length)continue;
    const paragraph=gap.includes("\n");
    const before=text.slice(0,index);
    const after=text.slice(next);
    if(!paragraph && (/^[!?;:»]/.test(after) || /[«—]$/.test(before)))continue;
    yield {index,next,paragraph,before,after};
  }
}

function speakerChanges(before,after,complete){
  return dialogue.test(after) || (complete && endsDialogue(before));
}

// Let the voice phrase ordinary sentences together. Start a new utterance
// for a paragraph or a change of speaker, keeping "said" / "—dijo" attached.
function breakAt(text){
  let sentence,clause,word;
  for(const {index,next,paragraph,before,after} of naturalSpaces(text)){
    if(paragraph)return index;
    word=Math.min(next,limit);
    const complete=/[.!?…](?:["”]|\s?»)?$/u.test(before);
    if(!complete && !/[,;:]$/.test(before))continue;
    if(!complete)clause=word;
    if(/^—?\p{Ll}/u.test(after))continue;
    if(speakerChanges(before,after,complete))return index;
    if(complete)sentence=word;
  }
  return text.length<=limit?text.length:sentence??clause??word??limit;
}

export function splitPassage(text){
  const chunks=[];
  while(text.trim()){
    let end=breakAt(text);
    if(end===limit && /[\ud800-\udbff]/.test(text[end-1]))end--;
    chunks.push(text.slice(0,end));
    text=text.slice(end);
  }
  if(text && chunks.length)chunks[chunks.length-1]+=text;
  return chunks;
}

// Mark the actual prose, never a second copy. Do not take focus from playback
// controls. After a deliberate scroll, leave the viewport alone for this page.
export function followText(box,parts){
  const page=box.closest(".book-page");
  const prose=page?.querySelector("p");
  if(!prose || prose.textContent!==parts.join(""))return;
  const lines=parts.map(text=>el("span","",text.trim()));
  prose.replaceChildren(...parts.flatMap((text,i)=>[
    text.slice(0,text.length-text.trimStart().length),lines[i],text.slice(text.trimEnd().length),
  ]));
  let marked,follow=true;
  const listening=new AbortController();
  const cancel=()=>{follow=false;};
  const opts={signal:listening.signal,passive:true};
  for(const type of ["wheel","touchmove","pointerdown"])window.addEventListener(type,cancel,opts);
  window.addEventListener("keydown",event=>{
    if(["PageDown","PageUp","ArrowUp","ArrowDown","Home","End"].includes(event.key))cancel();
  },opts);
  return {
    mark(index){
      if(!lines[index] || marked===lines[index])return;
      marked?.classList.remove("speaking");
      marked=lines[index];
      marked.classList.add("speaking");
      if(!follow || !prose.isConnected)return;
      const {top,bottom}=marked.getBoundingClientRect();
      const inset=(page.querySelector(".page-turn")?.offsetHeight??0)+16;
      if(top<inset || bottom>innerHeight-16){
        const target=inset+Math.max(0,(innerHeight-inset-(bottom-top))/3);
        window.scrollBy({top:top-target,behavior:"instant"});
      }
    },
    stop(){
      listening.abort();
      prose.textContent=parts.join("");
    },
  };
}

// Voice quality isn't standardized. Use installed quality labels when
// present, otherwise respect the device default and the story edition.
const edition={en:/^en-us$/,fr:/^fr-fr$/,es:/^es-(419|mx|us)$/};
const recommended={en:/^Samantha\b/i,fr:/^Thomas\b/i,es:/^Paulina\b/i};
// macOS can list effects and synthetic character voices without a URI tag.
const effects=new Set([
  "albert","bad news","bahh","bells","boing","bubbles","cellos","deranged","fred","good news",
  "hysterical","jester","junior","kathy","organ","princess","ralph","superstar","trinoids","whisper","wobble","zarvox",
  "eddy","flo","grandma","grandpa","reed","rocko","sandy","shelley"
]);
function quality(voice){
  const label=(voice.name+" "+voice.voiceURI).replaceAll("_"," ");
  if(/\b(novelty|espeak|eloquence)\b/i.test(label))return -1;
  if(/\bpremium\b/i.test(label))return 2;
  if(/\b(enhanced|améliorée|mejorada|natural|neural|siri)\b/i.test(label))return 1;
  return effects.has(voice.name?.split(" (")[0].toLowerCase()) ? -1 : 0;
}

function localVoices(engine,language){
  try{
    const voices=engine.getVoices().filter(v=>v.localService===true && v.lang?.toLowerCase().split(/[-_]/)[0]===language);
    // Some engines report every voice as the default.
    const preference=v=>Number(v.default===true)*4 + Number(recommended[language].test(v.name))*2 +
      Number(edition[language].test(v.lang.toLowerCase().replace("_","-")));
    return voices.sort((a,b)=>quality(b)-quality(a) || preference(b)-preference(a));
  }catch{return [];}
}

// Automatic page turns are restricted to an already open book. A manual
// page change, language switch or interrupted utterance never starts speech.
export function bookVoice(turnPage,autoplay){
  return {pageControls:(world,text)=>pageControls(world,text,turnPage,autoplay)};
}

export function pageControls(world,text,turnPage,autoplay=false){
  const engine=globalThis.speechSynthesis;
  if(!engine || !globalThis.SpeechSynthesisUtterance || !text?.trim())return null;
  const language=known(world.lang);
  const t=strings(language);
  const [start,pause,resume,replay,end,error]=t.voice;
  const [speakerLabel,speedLabel,...rates]=t.voiceOptions;
  const speaker=el("select","reading-voice");
  const pace=el("select","reading-speed",...rates.map((name,i)=>new Option(name,[0.8,1,1.2][i])));
  pace.value=String(speed);
  const speakerField=el("label","",speakerLabel,speaker);
  const options=el("div","reading-options",speakerField,el("label","",speedLabel,pace));
  if(turnPage){
    const continuous=el("input");
    continuous.type="checkbox";
    continuous.checked=readThrough;
    continuous.onchange=()=>{readThrough=continuous.checked;};
    options.append(el("label","reading-through",continuous,t.keepReading));
  }
  let paused=false;
  let active;
  let chunks;
  let cursor,position;
  const status=el("span","warning");
  status.setAttribute("role","status");
  function label(symbol,name){
    toggle.replaceChildren(icon(symbol),el("span","",name));
    toggle.title=name;
    toggle.setAttribute("aria-label",name);
  }
  function stop(){
    if(current!==player)return;
    current=null;
    active=null;
    cursor?.stop();
    cursor=null;
    paused=false;
    label("headphones",start);
    stopButton.hidden=true;
    restart.hidden=true;
    try{engine.cancel();}catch{ /* Keep page controls usable. */ }
  }
  const player={stop};
  function fail(){
    stop();
    status.textContent=error;
  }
  function read(){
    stopNarration();
    refresh();
    chunks=splitPassage(text);
    cursor=followText(box,chunks);
    position=0;
    current=player;
    status.textContent="";
    label("pause",pause);
    stopButton.hidden=false;
    restart.hidden=false;
    next();
  }
  // Only advance on a genuine end. A settings change repeats just this beat.
  function next(){
    if(current!==player)return;
    if(!toggle.isConnected)return stop();
    active=null;
    if(paused)return;
    if(position===chunks.length){
      stop();
      if(turnPage && readThrough && !document.hidden)turnPage();
      return;
    }
    const voices=localVoices(engine,language);
    const voice=voices.find(v=>voiceId(v)===speaker.value)??voices[0];
    if(!voice)return fail();
    try{
      const part=new SpeechSynthesisUtterance(chunks[position]);
      active=part;
      part.voice=voice;
      part.lang=voice.lang;
      part.rate=speed*(dialogue.test(part.text) ? 0.96 : 0.91);
      part.onend=()=>{if(active===part){position++;next();}};
      part.onerror=()=>{if(active===part)fail();};
      if(engine.paused)engine.resume();
      cursor?.mark(position);
      engine.speak(part);
    }catch{fail();}
  }
  options.addEventListener("change",event=>{
    if(!options.isConnected)return;
    if(event.target===speaker)preferredVoice[language]=speaker.value;
    else if(event.target===pace)speed=Number(pace.value);
    else return;
    if(current!==player || !active)return;
    active=null;
    try{engine.cancel();next();}catch{fail();}
  });
  function change(){
    if(current!==player)return read();
    try{
      paused=!paused;
      label(paused?"play":"pause",paused?resume:pause);
      if(paused)engine.pause();
      else{
        engine.resume();
        if(!active)next();
      }
    }catch{fail();}
  }
  const toggle=tool("headphones",start,change);
  label("headphones",start);
  const restart=tool("rotate-ccw",replay,read);
  const stopButton=tool("square",end,()=>{stop();toggle.focus();});
  restart.hidden=stopButton.hidden=true;
  const settings=tool("audio-lines",t.voiceSettings,btn=>{
    options.hidden=!options.hidden;
    btn.setAttribute("aria-expanded",String(!options.hidden));
  });
  settings.setAttribute("aria-expanded","false");
  options.hidden=true;
  const buttons=el("div","reading-playback",toggle,restart,stopButton,settings);
  const box=el("div","listen device-reading",buttons,options,status);
  function refresh(){
    const voices=localVoices(engine,language);
    const keep=current===player?speaker.value:preferredVoice[language];
    speaker.replaceChildren(...voices.map(v=>new Option(v.name?v.name+" ("+v.lang+")":v.lang,voiceId(v))));
    if(voices.some(v=>voiceId(v)===keep))speaker.value=keep;
    speakerField.hidden=voices.length<2;
    box.hidden=!voices.length;
    if(box.hidden)stop();
  }
  pending?.();
  const update=()=>{
    if(box.isConnected)return refresh();
    stop();
    detach();
  };
  const detach=()=>engine.removeEventListener?.("voiceschanged",update);
  refresh();
  engine.addEventListener?.("voiceschanged",update);
  pending=detach;
  if(autoplay && readThrough)queueMicrotask(()=>{
    if(box.isConnected && !box.hidden && !document.hidden)read();
  });
  return box;
}
