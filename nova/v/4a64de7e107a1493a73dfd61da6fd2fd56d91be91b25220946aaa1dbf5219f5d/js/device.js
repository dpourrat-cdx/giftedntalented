// Device voices are optional. Never fall back to a remote speech service.
// Only visible story prose may enter the synthesizer.
import { asset, el, icon, tool } from "./views/dom.js";
import { gradeByWorld } from "./core/shelves.js";
import { known, strings } from "./core/locale.js";

let current;
let pending;

export function stopNarration(){
  current?.stop();
}

export function splitPassage(text){
  const chunks=[];
  while(text.length>180){
    const prefix=text.slice(0,180);
    const word=prefix.lastIndexOf(" ");
    let end=word>=35?word+1:180;
    // Only the final punctuation mark can be a sentence break in this window.
    for(let i=prefix.length-1;i>=35;i--){
      if(!".!?…»".includes(prefix[i]))continue;
      if(/\s/u.test(prefix.charAt(i+1)))end=i+1;
      break;
    }
    if(/[\ud800-\udbff]/.test(text[end-1]))end--;
    chunks.push(text.slice(0,end));
    text=text.slice(end);
  }
  if(text.trim())chunks.push(text);
  else if(text && chunks.length)chunks[chunks.length-1]+=text;
  return chunks;
}

function local(engine,language){
  try{
    const voices=engine.getVoices().filter(v=>v.localService===true && v.lang?.toLowerCase().split(/[-_]/)[0]===language);
    return voices.find(v=>v.default)??voices[0];
  }catch{return null;}
}

// The release gate enables this adapter only after verifying all three packs.
const folders=Object.freeze({en:"audio/",fr:"audio/fr/",es:"audio/es/"});
function hasRecording(world){
  const language=world.lang??"en";
  return Object.hasOwn(folders,language) &&
    (world.recordingLocale??"en")===language && Object.hasOwn(gradeByWorld,world.id);
}

function bookTrack(world,text){
  if(!hasRecording(world))return;
  if(text===world.ending.text)return "E";
  const page=world.chapters.findIndex(c=>c.readerText===text);
  if(page>=0)return "r"+page;
  const ending=world.finales.findIndex(f=>f.text+"\n\n"+f.after===text);
  if(ending>=0)return "book-f"+ending;
}

export const recorded={
  stopNarration,
  pageControls:(world,text)=>pageControls(world,text,bookTrack(world,text)),
  narration(world,beat,reader){
    if(reader || !hasRecording(world))return null;
    const chapter=world.chapters.indexOf(beat);
    if(chapter>=0)return pageControls(world,beat.text,"a"+chapter);
    const ending=world.finales.indexOf(beat);
    return ending<0?null:pageControls(world,beat.text,"f"+ending);
  },
  closing(world,i){
    if(!hasRecording(world)||!Number.isInteger(i)||!world.chapters[i])return null;
    return pageControls(world,world.chapters[i].close,"c"+i);
  },
};

export function pageControls(world,text,track){
  const engine=globalThis.speechSynthesis;
  const folder=folders[world.lang??"en"];
  const recordedUrl=track && globalThis.Audio && hasRecording(world) && asset("worlds/"+world.id+"/"+folder+track+".mp3");
  if(!text?.trim() || (!recordedUrl && (!engine || !globalThis.SpeechSynthesisUtterance)))return null;
  const language=known(world.lang);
  const [start,pause,resume,replay,end,error]=strings(language).voice;
  let paused=false;
  let active;
  let audio;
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
    const synthesizing=!!active;
    active=null;
    releaseAudio();
    paused=false;
    label("headphones",start);
    stopButton.hidden=true;
    restart.hidden=true;
    if(synthesizing)try{engine.cancel();}catch{ /* Keep page controls usable. */ }
  }
  function releaseAudio(){
    if(!audio)return;
    audio.onended=audio.onerror=null;
    audio.pause();
    audio.removeAttribute("src");
    audio=null;
  }
  const player={stop};
  function fail(){
    stop();
    status.textContent=error;
  }
  function playClip(clip){
    const fallback=()=>{
      if(audio!==clip || paused)return;
      releaseAudio();
      if(toggle.isConnected)readLocal();
      else stop();
    };
    clip.onerror=fallback;
    clip.onended=()=>{if(audio===clip)stop();};
    try{clip.play().catch(fallback);}catch{fallback();}
  }
  function read(){
    stopNarration();
    current=player;
    status.textContent="";
    label("pause",pause);
    stopButton.hidden=false;
    restart.hidden=false;
    if(recordedUrl){
      audio=new Audio(recordedUrl);
      playClip(audio);
    }else readLocal();
  }
  function readLocal(){
    const chunks=splitPassage(text);
    function next(){
      if(!chunks.length || !toggle.isConnected)return stop();
      const voice=local(engine,language);
      if(!voice)return fail();
      try{
        const part=new SpeechSynthesisUtterance(chunks.shift());
        active=part;
        part.voice=voice;
        part.lang=voice.lang;
        part.rate=.91;
        part.onend=()=>{if(active===part)next();};
        part.onerror=()=>{if(active===part)fail();};
        if(engine.paused)engine.resume();
        engine.speak(part);
      }catch{fail();}
    }
    next();
  }
  function change(){
    if(current!==player)return read();
    try{
      paused=!paused;
      label(paused?"play":"pause",paused?resume:pause);
      if(!audio){
        if(paused)engine.pause();
        else engine.resume();
      }else if(paused)audio.pause();
      else playClip(audio);
    }catch{fail();}
  }
  const toggle=tool("headphones",start,change);
  label("headphones",start);
  const restart=tool("rotate-ccw",replay,read);
  const stopButton=tool("square",end,()=>{stop();toggle.focus();});
  restart.hidden=stopButton.hidden=true;
  const box=el("div","listen device-reading",toggle,restart,stopButton,status);
  pending?.();
  pending=null;
  if(recordedUrl)return box;
  const update=()=>{
    const unavailable=!local(engine,language);
    if(!box.isConnected){
      if(current===player)stop();
      return detach();
    }
    if(unavailable && current===player)stop();
    box.hidden=unavailable;
  };
  const detach=()=>engine.removeEventListener?.("voiceschanged",update);
  box.hidden=!local(engine,language);
  engine.addEventListener?.("voiceschanged",update);
  pending=detach;
  return box;
}
