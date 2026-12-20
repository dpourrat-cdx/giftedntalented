import { button, el, icon } from "./dom.js";
import { openDialog as showDialog } from "./books.js";
import { strings } from "../core/locale.js";

export function openDialog(heading,body,done,label="Back to adventure",language="en"){
  return showDialog(heading,body,done,label,language);
}

// This is a shortcut to public books, not an account or authorization service.
// Only a high-entropy code's fingerprint ships; the typed code never leaves this view.
function readingAccess({hash,open},t) {
  const input=el("input");
  input.type="password";
  input.autocomplete="new-password";
  input.maxLength=100;
  input.autocapitalize="none";
  input.spellcheck=false;
  input.id="reading-code";
  const label=el("label","",t.parents.readingCode);
  label.htmlFor=input.id;
  const status=el("span","reading-status");
  status.id="reading-status";
  status.setAttribute("role","status");
  input.setAttribute("aria-describedby",status.id);
  const unlock=button("secondary",async btn=>{
    const dialog=input.closest("dialog");
    const code=input.value.trim();
    input.value="";
    btn.disabled=true;
    status.textContent="";
    input.removeAttribute("aria-invalid");
    try{
      const bytes=new TextEncoder().encode("nova-story-only:v1:"+code);
      const result=await crypto.subtle.digest("SHA-256",bytes);
      if(!dialog?.open || !input.isConnected)return;
      const hex=Array.from(new Uint8Array(result),n=>n.toString(16).padStart(2,"0")).join("");
      if(code && hex===hash){
        dialog.close();
        open();
        return;
      }
      input.setAttribute("aria-invalid","true");
      status.textContent=t.parents.codeMismatch;
    }catch{
      status.textContent=t.parents.readingUnavailable;
    }finally{
      btn.disabled=false;
    }
    input.focus();
  },icon("book-open"),t.parents.readAll);
  input.addEventListener("keydown",event=>{
    if(event.key==="Enter" && !event.isComposing){event.preventDefault();unlock.click();}
  });
  return el("div","reading-access",label,
    el("p","",t.parents.readingHelp),
    input,status,unlock);
}

// This only reveals a link. The reporting service authenticates every visit.
function ownerShortcut(title,copy,url){
  const dialog=title.closest("dialog");
  function reveal(focus){
    if(!title.isConnected || dialog.querySelector(".owner-link"))return;
    const link=el("a","owner-link",icon("chart-no-axes-combined"),copy.quality);
    link.href=url;
    link.target="_blank";
    link.rel="noopener noreferrer";
    title.after(el("section","owner-tools",el("h3","",copy.administration),link));
    if(focus)link.focus();
  }
  let taps=0,until=0;
  title.classList.add("parent-heading");
  title.addEventListener("click",()=>{
    const now=performance.now();
    if(now>=until){taps=0;until=now+4000;}
    if(++taps===5)reveal(true);
  });
  const shortcut=event=>{
    if(event.ctrlKey && event.shiftKey && event.key.toLowerCase()==="a"){
      event.preventDefault();
      reveal(true);
    }
  };
  dialog.addEventListener("keydown",shortcut);
  dialog.addEventListener("close",()=>dialog.removeEventListener("keydown",shortcut),{once:true});
  if(new URLSearchParams(location.search).get("admin")==="1")reveal(false);
}

export function parents(playable, temporary, language="en",  reading=null, reset=null, options={}) {
  const {bilingual=false,wrap=body=>body,online=false}=options;
  const t=strings(language);
  const copy=t.parents;
  const paceMode=playable?"normal":"alternate";
  const pace=copy.pace[paceMode];
  const storageMode=temporary?"alternate":"normal";
  const privacy=copy.privacy[storageMode];
  let closing=copy.closing.guest;
  if(bilingual)closing=copy.closing.bilingual;
  else if(reset)closing=copy.closing.saved;
  const content=wrap(el("div","copy",
    reading && readingAccess(reading,t),
    el("p","",copy.intro(bilingual)),
    el("h3","",copy.paceHeading),
    el("p","",pace),
    el("h3","",copy.privacyHeading),
    online && el("p","",copy.online),
    playable && el("p","",bilingual && !temporary?copy.profiles:privacy),
    reset,
    reset && el("p","",copy.safari),
    el("p","",closing)));
  openDialog(copy.title,content,null,copy.close,language);
  if(online && options.adminUrl && content.isConnected){
    ownerShortcut(document.getElementById("dialog-title"),copy,options.adminUrl);
  }
}
