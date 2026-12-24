import { button, el, icon, image, title } from "./dom.js";
import { playerLabel, portrait, profileEditor } from "./players.js";
import { strings } from "../core/locale.js";
import { scarves, skies, gradePins, gear, treasures, roundPrizes, itemCount, itemSlot } from "../core/explorer.js";

export function token(item){
  const pic=el("span","kit kit-"+item+(item!=="crown"&&treasures.includes(item)?" kit-crown":""));
  const grade=gradePins.indexOf(item)+1;
  if(grade)pic.append(image("images/grade-"+grade+".webp","","grade-pin"));
  pic.setAttribute("aria-hidden","true");
  return pic;
}

export function dressed(player,look){
  return el("span","explorer-face scarf-"+look.scarf,portrait(player.avatar),
    look.scarf!=="none"&&el("span","scarf"),look.gear!=="none"&&token(look.gear));
}

export function celebration(){
  const shower=el("div","confetti");
  shower.setAttribute("aria-hidden","true");
  for(let n=0;n<36;n++){
    const piece=el("i");
    piece.style.left=n*31%99+"%";
    piece.style.animationDelay=n*29%13/12+"s";
    shower.append(piece);
  }
  return shower;
}

function gift(t,winter,open){
  const x=t.explorer;
  const scene=el("section","gift-arrival"+(winter?" snowy":""),
    el("div","gift-text",image("images/logo.webp","Nova Quest","gift-logo"),
      title(x.gift),el("p","",x.welcome),
      button("primary gift-open",open,x.openGift,icon("gift"))));
  const chest=el("div","chest-hit");
  chest.addEventListener("click",open);
  scene.append(chest);
  if(winter){
    const snow=el("div","snowfall");
    snow.setAttribute("aria-hidden","true");
    for(let i=0;i<20;i++){
      const mark=icon("snowflake");
      mark.style.left=i*37%97+"%";
      mark.style.animationDelay=-(i*19%80)/10+"s";
      snow.append(mark);
    }
    scene.append(snow);
  }
  return scene;
}

export function regionTabs(worlds,t,active,choose){
  const tabs=el("div","region-tabs");
  tabs.setAttribute("role","group");
  tabs.setAttribute("aria-label",t.chooseGrade);
  for(const grade of new Set(worlds.map(w=>w.grade))){
    const btn=button("",()=>choose(grade),image("images/grade-"+grade+".webp"),String(grade));
    btn.title=t.grade(grade)+" · "+t.explorer.regions[grade-1];
    btn.setAttribute("aria-label",btn.title);
    btn.setAttribute("aria-pressed",String(grade===active));
    btn.value=grade;
    tabs.append(btn);
  }
  return tabs;
}

export function baseCamp(view,{language,store,passport}){
  const x=strings(language).explorer;
  view.classList.add("base-camp");
  const link=button("primary passport-shortcut",passport,token("compass"),el("span","",x.again),icon("arrow-right"));
  link.title=x.passport;
  link.setAttribute("aria-label",x.again+" "+x.passport);
  link.setAttribute("aria-haspopup","dialog");
  view.querySelector("h1").replaceChildren(link);
  for(const [i,b] of [...view.querySelectorAll(".grade")].entries()){
    if(!b.disabled)b.append(el("small","region-name",x.regions[i]));
  }
  if(store.explorer.temporary())view.append(el("small","temporary-look",x.tabOnly));
  return view;
}

export function tryOn(look,item){
  look[itemSlot(item)]=item;
}

export function itemArt(item){
  if(item==="none")return icon("x");
  if(itemSlot(item)==="gear")return token(item);
  const art=el("span","swatch swatch-"+item);
  art.setAttribute("aria-hidden","true");
  return art;
}

export function itemName(x,item){
  const name=x.items[item];
  if(skies.includes(item))return x.skyNames[item];
  if(scarves.includes(item))return x.scarfName(name);
  return gradePins.includes(item)?x.pinName(name):name;
}

export function playProgress(x,status){
  const item=roundPrizes[status.count];
  const tally=status.count+"/"+roundPrizes.length;
  return el("div","play-progress",item?itemArt(item):icon("circle-check"),
    el("div","",el("strong","",item?x.nextItem(itemName(x,item)):x.roundsDone),
      item&&el("p","",x.roundTask)),el("strong","play-count",tally));
}

function unlockTask(item,x,count){
  if(item==="space")return x.weeklyTask;
  if(item==="compass")return x.secretHint;
  if(item==="star")return x.five;
  const chest=treasures.indexOf(item)+1;
  if(chest)return x.chestNumber(chest)+". "+x.crownTask;
  return x.roundGoal(roundPrizes.indexOf(item)+1-count)+" "+x.roundTask;
}

function options(group,name,items,current,x,onPick,status){
  const field=el("fieldset","look-group "+group,el("legend","",name));
  const hint=el("div","look-hint");
  hint.setAttribute("role","status");
  hint.id="hint-"+group;
  let active;
  const hide=()=>{
    active?.setAttribute("aria-expanded","false");
    active=undefined;
    hint.replaceChildren();
  };
  for(const item of items){
    const home=group==="skies" && !skies.includes(item);
    const title=home?x.homeSky:x.items[item];
    const art=home?icon("house"):itemArt(item);
    const label=el("span","gear-name",title);
    const prize=item!=="none" && !home;
    let tile;
    if(prize && !status.owned.includes(item)){
      const task=unlockTask(item,x,status.count);
      const lock=el("span","look-lock",icon("lock"));
      tile=button("locked-look",btn=>{
        const closing=active===btn;
        hide();
        if(closing)return;
        active=btn;
        btn.setAttribute("aria-expanded","true");
        hint.replaceChildren(itemArt(item),el("div","",el("strong","",itemName(x,item)),el("p","",task)));
        hint.scrollIntoView?.({block:"nearest"});
      },art,label,lock);
      tile.title=task;
      tile.setAttribute("aria-label",title+". "+x.locked+". "+task);
      tile.setAttribute("aria-controls",hint.id);
      tile.setAttribute("aria-expanded","false");
    }else{
      const radio=el("input");
      radio.type="radio";
      radio.name=group;
      radio.value=item;
      radio.checked=item===current;
      radio.addEventListener("change",()=>{hide();onPick(item);});
      tile=el("label","",radio,art,label);
    }
    if(prize)tile.dataset.item=item;
    field.append(tile);
  }
  field.append(hint);
  return field;
}

export function crownProgress(x,status){
  const n=status.unlocked.length;
  const next=treasures[n];
  return el("div","crown-progress",
    el("strong","",icon("crown"),x.crowns+" "+n+"/"+treasures.length),
    next ? el("span","",x.nextItem(x.items[next])) : el("span","crowns-complete",x.crownLimit));
}

export function closet(player,language,store,draft,done,openMissions){
  const t=strings(language);
  const x=t.explorer;
  const figure=el("figure","outfit");
  const paint=()=>{
    figure.dataset.sky=draft.sky;
    figure.replaceChildren(dressed(player,draft),el("figcaption","",playerLabel(player,language)));
  };
  const choose=key=>value=>{draft[key]=value;paint();};
  paint();
  const message=el("p","profile-error");
  message.setAttribute("role","alert");
  const save=()=>{
    if(store.explorer.setLook(draft)||store.explorer.temporary())done();
    else message.textContent=t.players.saveFailed;
  };
  const wardrobe=el("section","wardrobe");
  const claim=()=>{
    const item=store.explorer.claim(store.history());
    if(item)choose("gear")(item);
    refresh();
    wardrobe.querySelector(".gear :checked").focus({preventScroll:true});
  };
  function refresh(){
    const status=store.explorer.status(store.history());
    const {space,visits,unlocked,ready,claimed}=status;
    const counter=el("strong","look-total",x.owned(status.owned.length+"/"+itemCount));
    counter.setAttribute("role","status");
    const reward=el("div","crown-goal",crownProgress(x,status),
      unlocked.length<treasures.length&&el("p","",x.crownTask),
      ready&&button("primary claim",claim,icon("gift"),x.chest),
      claimed&&el("small","chest-found",icon("circle-check"),x.todayCrown(x.items[status.reward])));
    const earn=openMissions && status.owned.length<itemCount &&
      button("earn-items",openMissions,icon("trophy"),x.missions,icon("arrow-right"));
    const panel=el("div","wardrobe-choices",el("div","look-heading",counter,earn),
      playProgress(x,status),
      options("scarf-colors",x.scarf,scarves,draft.scarf,x,choose("scarf"),status),
      options("gear",x.gear,gear,draft.gear,x,choose("gear"),status),reward,
      options("skies",x.sky,[store.explorer.homeSky(),...skies],draft.sky,x,choose("sky"),status),
      el("div","sky-progress",el("strong","",icon(space?"circle-check":"lock"),(space?3:visits)+"/3"),
        el("span","",space?x.spaceEarned:x.nextItem(itemName(x,"space"))+". "+x.weeklyTask)),
      store.explorer.temporary()&&el("small","temporary-look",x.tabOnly),
      message,button("primary save-look",save,icon("check"),x.saveLook));
    wardrobe.replaceChildren(figure,panel);
  }
  refresh();
  return wardrobe;
}

// Retain only the draft for this visit. The existing editor still owns profile validation.
export function introduction({page,player,worlds,language,store,draft,show,done,update}){
  const t=strings(language);
  if(page==="gift")return gift(t,draft.winter,()=>show("identity"));
  const editor=profileEditor(player,worlds,language,()=>show("gift"),next=>{
    delete draft.identity;
    update(next);
    if(!store.explorer.look().started)store.explorer.welcome(draft.winter);
    done();
  },{first:true,standalone:true});
  const field=editor.querySelector(".nickname");
  const selected=()=>editor.querySelector("input:checked");
  if(draft.identity){
    field.value=draft.identity.nickname;
    editor.querySelector('input[value="'+draft.identity.avatar+'"]').checked=true;
  }
  const remember=()=>{draft.identity={nickname:field.value,avatar:selected().value};};
  editor.addEventListener("input",remember);
  editor.addEventListener("change",remember);
  return el("section","identity-sheet",title(t.explorer.who),editor);
}
