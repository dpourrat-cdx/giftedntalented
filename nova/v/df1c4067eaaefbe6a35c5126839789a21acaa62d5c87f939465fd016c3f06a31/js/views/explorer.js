import { button, el, icon, image, title } from "./dom.js";
import { playerLabel, portrait, profileEditor } from "./players.js";
import { strings } from "../core/locale.js";
import { scarves, skies, gradePins, starterGear, treasures } from "../core/explorer.js";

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

function gift(t,winter,open,skip){
  const x=t.explorer;
  const scene=el("section","gift-arrival"+(winter?" snowy":""),
    el("div","gift-text",image("images/logo.webp","Nova Quest","gift-logo"),
      title(x.gift),el("p","",x.welcome),
      button("primary gift-open",open,x.openGift,icon("gift")),
      button("gift-skip",skip,x.skip,icon("arrow-right"))));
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

function options(group,name,items,current,t,onPick,locks=new Map()){
  const field=el("fieldset","look-group "+group,el("legend","",name));
  for(const item of items){
    const radio=el("input");
    radio.type="radio";
    radio.name=group;
    radio.value=item;
    radio.checked=item===current;
    const lock=locks.get(item);
    radio.disabled=Boolean(lock);
    radio.addEventListener("change",()=>onPick(item));
    let art;
    if(item==="none")art=icon("x");
    else if(group==="gear")art=token(item);
    else art=el("span","swatch swatch-"+item);
    const label=el("label","",radio,art,el("span","gear-name",t.items[item]));
    if(lock){
      label.title=lock;
      radio.setAttribute("aria-label",t.items[item]+". "+lock);
      const number=treasures.indexOf(item)+1;
      label.append(el("span","look-lock",icon("lock"),number?String(number):null));
    }
    field.append(label);
  }
  return field;
}

export function crownProgress(x,status){
  const n=status.unlocked.length;
  const next=treasures[n];
  return el("div","crown-progress",
    el("strong","",icon("crown"),x.crowns+" "+n+"/"+treasures.length),
    next ? el("span","",x.nextCrown(x.items[next])) : el("span","crowns-complete",x.crownLimit));
}

function closet(t,player,language,store,draft,done){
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
    const gear=[...starterGear,...treasures];
    const locks=new Map();
    for(const [i,item] of treasures.entries()){
      if(!unlocked.includes(item))locks.set(item,x.chestNumber(i+1)+". "+x.crownTask);
    }
    if(!space)locks.set("space",x.weeklyTask);
    const total=[...scarves,...gear,...skies].filter(item=>item!=="none").length;
    const counter=el("strong","look-total",x.owned((total-locks.size)+"/"+total));
    counter.setAttribute("role","status");
    const reward=el("div","crown-goal",crownProgress(x,status),
      unlocked.length<treasures.length&&el("p","",x.crownTask),
      ready&&button("primary claim",claim,icon("gift"),x.chest),
      claimed&&el("small","chest-found",icon("circle-check"),x.todayCrown(x.items[status.reward])));
    const panel=el("div","wardrobe-choices",el("div","look-heading",title(x.wardrobe),counter),
      options("scarf-colors",x.scarf,scarves,draft.scarf,x,choose("scarf")),
      options("gear",x.gear,gear,draft.gear,x,choose("gear"),locks),reward,
      options("skies",x.sky,skies,draft.sky,x,choose("sky"),locks),
      el("div","sky-progress",el("strong","",icon(space?"circle-check":"lock"),(space?3:visits)+"/3"),
        el("span","",space?x.spaceEarned:x.weeklyTask)),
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
  const finish=()=>{
    if(!store.explorer.look().started)store.explorer.welcome(draft.winter);
    done();
  };
  if(page==="gift")return gift(t,draft.winter,()=>show("identity"),finish);
  if(page==="closet")return closet(t,player,language,store,draft.look,done);
  const editor=profileEditor(player,worlds,language,()=>show("gift"),next=>{
    delete draft.identity;
    update(next);
    finish();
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
