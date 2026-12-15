import { asset, el, tool, icon } from "../../../nova/v/5f3a4e3688873d576e70986b720a6e91fbe8abbba14b7ff89d6ec744add5e1ed/js/views/dom.js";

let current;
export function stopNarration() {
  current?.stop();
  current=null;
}

function label(button,symbol,name) {
  button.replaceChildren(icon(symbol));
  button.title=name;
  button.setAttribute("aria-label",name);
}

// A recording is bound to the exact paragraph on screen. No speech or network fallback.
export function narration(world,beat,reading) {
  const clip=reading?beat.readerNarration:beat.narration;
  const text=reading?beat.readerText:beat.text;
  const safeId=reading?/^chapter-[1-8]$/:/^(?:chapter-[1-8]|ending|finale-[1-5])$/;
  if(clip?.locale!=="en-US" || clip.transcript!==text || !/^[a-f0-9]{64}$/.test(clip.sha256) ||
      !safeId.test(beat.image))return null;
  const name=reading?beat.image.replace("chapter-","reader-"):beat.image;
  const audio=el("audio");
  audio.preload="none";
  const status=el("span","warning");
  status.setAttribute("role","status");
  const url=asset("worlds/"+world.id+"/audio/"+name+".mp3");
  let playing=false,attempt=0;
  function stop() {
    attempt++;
    playing=false;
    audio.pause();
    audio.removeAttribute("src");
    label(toggle,"headphones","Read aloud");
  }
  const player={stop};
  function unavailable() {
    if(current!==player)return;
    stopNarration();
    status.textContent="Audio unavailable";
  }
  async function play(restart=false) {
    if(current!==player)stopNarration();
    current=player;
    const id=++attempt;
    status.textContent="";
    if(!audio.hasAttribute("src"))audio.src=url;
    if(restart)audio.currentTime=0;
    playing=true;
    label(toggle,"pause","Pause reading");
    try {await audio.play();}
    catch {if(id===attempt)unavailable();}
  }
  const toggle=tool("headphones","Read aloud",()=>{
    if(!playing)return play();
    attempt++;
    playing=false;
    audio.pause();
    label(toggle,"play","Resume reading");
  });
  const replay=tool("rotate-ccw","Replay reading",()=>play(true));
  const mute=tool("volume-2","Mute reading",()=>{
    audio.muted=!audio.muted;
    label(mute,audio.muted?"volume-x":"volume-2",audio.muted?"Unmute reading":"Mute reading");
  });
  audio.addEventListener("ended",()=>{if(current===player)stopNarration();});
  audio.addEventListener("error",unavailable);
  return el("div","listen",audio,toggle,replay,mute,status);
}
