import { asset, el, icon, tool } from "./views/dom.js";
import { prerequisites } from "./core/shelves.js";
import { play, toggleSound } from "./sound.js";
import { stopNarration } from "./narration.js";

const languageKey="nova-quest:story-language:v1";

export function savedLanguage(){
  try {
    if(localStorage.getItem(languageKey)==="fr")return "fr";
  } catch { /* The choice can still last for this tab. */ }
  return "en";
}

export function languagePicker(language, change) {
  const select=el("select","story-language");
  select.title="Story language / Langue de l’histoire";
  select.setAttribute("aria-label",select.title);
  for(const [code,name] of [["en","English"],["fr","Français"]]){
    const option=el("option","",name);
    option.value=option.lang=code;
    select.append(option);
  }
  select.value=language;
  select.addEventListener("change",()=>{
    if(document.querySelector("main").inert || !select.isConnected)return;
    language=select.value;
    try {
      if(language==="fr")localStorage.setItem(languageKey,language);
      else localStorage.removeItem(languageKey);
    } catch { /* Storage is optional. */ }
    change(language);
  });
  return el("div","language-menu",select,icon("chevron-right"));
}

export async function withDeadline(work,signal) {
  const request=new AbortController();
  const cancel=()=>request.abort();
  const timeout=setTimeout(cancel,15000);
  const stopped=new Promise((_,reject)=>{
    request.signal.addEventListener("abort",()=>reject(Error("Request ended")),{once:true});
  });
  signal.addEventListener("abort",cancel,{once:true});
  try {
    return await Promise.race([work(request.signal),stopped]);
  } finally {
    signal.removeEventListener("abort",cancel);
    clearTimeout(timeout);
    cancel();
  }
}

let muted=true;
export function soundButton(language) {
  return tool(muted?"volume-x":"volume-2",language==="fr"?(muted?"Activer le son":"Couper le son"):muted?"Turn sound on":"Mute sound",btn=>{
    muted=!toggleSound();
    if(muted)stopNarration();
    play([523,659]);
    const replacement=soundButton(language);
    btn.replaceWith(replacement);
    replacement.focus({preventScroll:true});
  });
}

export function setTheme(value) {
  const previous=document.querySelector("link[data-theme]");
  if (previous?.dataset.theme===value?.id) return;
  previous?.remove();
  delete document.body.dataset.world;
  delete document.body.dataset.volume;
  if (value) {
    document.body.dataset.world=value.id;
    if(prerequisites(value.id).length)document.body.dataset.volume="true";
    const link=el("link");
    link.rel="stylesheet";
    link.dataset.theme=value.id;
    link.href=asset("worlds/"+value.id+"/theme.css");
    document.head.append(link);
  }
}

// WebKit limits history writes. Render each page now but merge rapid bookmark changes.
let bookmarkTimer, lastBookmark=-Infinity;
export function bookmarkReader(hash, restart, signal, saved) {
  clearTimeout(bookmarkTimer);
  const from=location.hash;
  if(from===hash)return;
  const save=()=>{
    if(signal.aborted || location.hash!==from)return;
    history.replaceState(null,"",hash);
    saved?.(hash);
    lastBookmark=performance.now();
  };
  const delay=200-(performance.now()-lastBookmark);
  if(!restart && delay>0)bookmarkTimer=setTimeout(save,delay);
  else save();
}
