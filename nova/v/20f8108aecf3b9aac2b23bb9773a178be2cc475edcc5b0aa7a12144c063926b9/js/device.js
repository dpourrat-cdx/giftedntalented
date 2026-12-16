// Device voices are optional. Never fall back to a remote speech service.
// Only the book's visible prose may enter the synthesizer.
import { el, icon, tool } from "./views/dom.js";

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

const names={
  fr:["Écouter la page","Mettre en pause","Reprendre la lecture","Recommencer la lecture","Arrêter la lecture","Lecture indisponible."],
  en:["Read page aloud","Pause reading","Resume reading","Replay reading","Stop reading","Reading unavailable."],
};

export function pageControls(world,text){
  const engine=globalThis.speechSynthesis;
  if(!engine || !globalThis.SpeechSynthesisUtterance || !text?.trim())return null;
  const language=world.lang==="fr"?"fr":"en";
  const [start,pause,resume,replay,end,error]=names[language];
  let paused=false;
  let active;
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
    const chunks=splitPassage(text);
    current=player;
    status.textContent="";
    label("pause",pause);
    stopButton.hidden=false;
    restart.hidden=false;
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
      if(paused)engine.resume();
      else engine.pause();
      paused=!paused;
      label(paused?"play":"pause",paused?resume:pause);
    }catch{fail();}
  }
  const toggle=tool("headphones",start,change);
  label("headphones",start);
  const restart=tool("rotate-ccw",replay,read);
  const stopButton=tool("square",end,()=>{stop();toggle.focus();});
  restart.hidden=stopButton.hidden=true;
  const box=el("div","listen device-reading",toggle,restart,stopButton,status);
  pending?.();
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
