import { button, el, icon, image, title, asset, tool } from "./dom.js";
import { prerequisites } from "../core/shelves.js";
import { reading as strings } from "../core/text.js";

export function cover(world, compact=false) {
  const img = image("worlds/"+world.id+"/images/"+(compact?"shelf":"cover")+".webp","","cover");
  img.srcset = (compact?[320,640,1200]:[640,1200]).map(width => {
    const file = ({320:"shelf",640:"small",1200:"cover"})[width];
    return asset(`worlds/${world.id}/images/${file}.webp`)+" "+width+"w";
  }).join(", ");
  img.sizes = compact?"(max-width: 620px) 124px, 310px":"(max-width: 680px) 94vw, 500px";
  return img;
}

export function grades(worlds, go) {
  const t=strings(worlds[0]?.lang);
  const row = el("div","grades");
  for (let grade=1; grade<=5; grade++) {
    const available = worlds.some(w=>w.grade===grade);
    const label = t.grade(grade);
    const tile = button("grade g"+grade,()=>go("grade/"+grade),
      image("images/grade-"+grade+".webp"), el("span","badge",label),
      !available && el("small","",t.shelf.comingSoon));
    tile.disabled = !available;
    row.append(tile);
  }
  return el("section","welcome",
    image("images/logo.webp","Nova Quest","wordmark"),
    title(t.shelf.chooseGrade), row);
}

export function bookCards(shelf,open,expanded) {
  const choices=el("div","stories"+(expanded?" expanded":""));
  for(const w of shelf) {
    const card=button("story",()=>open(w),cover(w,!!prerequisites(w.id).length),
      el("span","slot"),el("span","story-copy",el("strong","",w.title),
        el("span","mission",w.mission),el("span","story-status")));
    card.dataset.world=w.id;
    choices.append(card);
  }
  return choices;
}

export function libraryShelf(grade,worlds,go) {
  const shelf=worlds.filter(w=>w.grade===grade);
  const t=strings(shelf[0].lang);
  const cards=bookCards(shelf,w=>go("read/"+w.id+"/1"),true);
  for(const [index,card] of [...cards.children].entries()){
    card.querySelector(".slot").textContent=String(index+1);
    card.querySelector(".story-status").append(icon("arrow-right"));
  }
  return el("section","pick",el("div","shelf-top",el("div","",
    el("span","kicker",t.grade(grade)),title(t.shelf.chooseBook))),cards);
}

export function scene(world, beat) {
  const src="worlds/"+world.id+"/images/"+beat.image+".webp";
  return image(src,beat.description,"scene");
}

export function progressText(world, i) {
  return el("div","chapter-label",icon(world.symbol),world.location+" "+strings(world.lang).outOf(i+1,8));
}

function pageControls(i,{previous,next,again,exit},t) {
  const ending=i===8;
  const controls=el("div","actions");
  if(previous)controls.append(tool("arrow-left",t.book.previousPage,previous));
  if(ending){
    controls.append(button("primary",again,t.book.readAgain,icon("rotate-ccw")),
      button("secondary",exit,t.changeStory));
  }else{
    const label=i===7?t.book.seeEnding:t.book.nextPage;
    const forward=button("primary",next,el("span","",label),icon("arrow-right"));
    forward.title=label;
    forward.setAttribute("aria-label",label);
    controls.append(forward);
  }
  return controls;
}

export function bookPage(world,i,actions,beat,voice) {
  const t=strings(world.lang);
  const ending=i===8;
  const controls=pageControls(i,actions,t);
  const endLabel=t.theEnd;
  const mark=ending ? actions.endings??el("div","chapter-label",icon("flag"),endLabel) : progressText(world,i);
  const finale=beat.after?beat.text+"\n\n"+beat.after:beat.text;
  const text=ending?finale:beat.readerText;
  const copy=el("div","narrative",ending && mark,title(beat.heading),
    !ending && beat.speaker && el("strong","speaker",beat.speaker),voice?.pageControls?.(world,text),el("p","",text),
    !beat.after && voice?.narration?.(world,beat,!ending),ending?controls:el("div","page-turn",mark,controls));
  return el("article","spread book-page"+(ending?" finale":""),scene(world,beat),copy);
}

export function openDialog(heading, body, done, label="Close",language="en") {
  const dialog = document.querySelector("dialog");
  if (dialog.open) return;
  dialog.lang=language;
  const origin = document.activeElement;
  const title = el("h2","",heading);
  title.id="dialog-title";
  // Native close events are queued. Release the pause before the next keyboard event.
  let finished=false;
  const finish=()=>{
    if(finished || dialog.open) return;
    finished=true;
    if (origin?.isConnected && !origin.disabled) origin.focus({preventScroll:true});
    done?.();
  };
  const dismiss=()=>{dialog.close();finish();};
  const back = button("primary",dismiss,label);
  dialog.replaceChildren(tool("x",strings(language).close,dismiss), title, body, back);
  dialog.oncancel=e=>{e.preventDefault();dismiss();};
  dialog.onclose=finish;
  dialog.onkeydown = e => {
    if (e.key !== "Tab") return;
    const controls = [...dialog.querySelectorAll("button:not(:disabled),a[href],input:not(:disabled)")];
    const first = controls[0], last = back;
    if (e.shiftKey && document.activeElement === first) {e.preventDefault(); last.focus();}
    if (!e.shiftKey && document.activeElement === last) {e.preventDefault(); first.focus();}
  };
  dialog.showModal();
  const initial=dialog.scrollHeight>dialog.clientHeight?dialog.querySelector(".tool"):back;
  initial.focus({preventScroll:true});
  dialog.scrollTop=0;
}

export function libraryParents(language){
  const t=strings(language);
  return openDialog(t.library.parentsTitle,el("div","copy",
    ...t.library.parents.map(text=>el("p","",text)),
    el("h3","",t.library.privacyHeading),
    el("p","",t.library.privacy)),
    null,t.close,language);
}
