import { prerequisites, starLevels } from "../core/catalog.js";
import { asset, button, el, icon, image, starRow } from "./dom.js";
import { token, celebration, regionTabs, crownProgress } from "./explorer.js";

function bindBook(link,world,actions){
  link.href="#/read/"+world.id+"/1";
  if(actions)link.addEventListener("click",event=>{
    if(event.ctrlKey||event.metaKey||event.shiftKey||event.altKey||event.button)return;
    event.preventDefault();
    actions.read(world);
  });
}

function rewardLink(world,t,actions){
  const art=el("div","",image("worlds/"+world.id+"/images/reward.webp"),icon("book-open"));
  const link=el("a","reward-link",art,el("span","",world.title));
  bindBook(link,world,actions);
  link.title=t.results.readStory;
  link.setAttribute("aria-label",t.results.readStory+": "+world.title);
  return link;
}

function stamp(world,earned,stars,completed,t,actions){
  const item=el("li","souvenir");
  item.dataset.grade=world.grade;
  if(earned){
    item.classList.add("earned","rank-"+stars);
    const level=stars?t.levels[starLevels[stars-1]]:t.report.levelUnknown;
    item.append(el("span","sr",t.report.earned),rewardLink(world,t,actions),starRow(stars,t),el("small","story-level",level));
    return item;
  }
  const missing=prerequisites(world.id).filter(id=>!completed(id));
  const allowed=!missing.length;
  const art=el("div","stamp-blank",icon(allowed?"play":"lock"));
  art.style.setProperty("--stamp",'url("'+asset("worlds/"+world.id+"/images/reward.webp")+'")');
  const message=allowed?t.explorer.available:t.explorer.undiscovered;
  const caption=el("span","",world.title);
  if(allowed && actions){
    item.append(button("explore-stamp",()=>actions.open(world),art,caption,el("small","",message)));
  }else{
    const task=allowed?message:actions?.lock(world,missing)??message;
    item.append(art,caption,el("small","",task));
  }
  return item;
}

function passport(worlds,completed,store,t,actions,initial){
  const x=t.explorer;
  const list=el("ol","souvenirs");
  let count=0,total=0;
  // Keep old books without guessing their difficulty from a historical score.
  const sorted=worlds.map(world=>({world,earned:completed(world.id)})).sort((a,b)=>Number(b.earned)-Number(a.earned));
  for(const {world,earned} of sorted){
    const stars=earned?store.stars(world.id):0;
    total+=stars;
    if(earned)count++;
    list.append(stamp(world,earned,stars,completed,t,actions));
  }
  const max=worlds.length*starLevels.length;
  const tally=el("span","star-total",icon("star"),total+"/"+max);
  tally.setAttribute("role","img");
  tally.setAttribute("aria-label",t.report.starCount(total,max));
  const heading=el("h3","",t.report.keepsakes+" · "+count+"/"+worlds.length);
  const tabs=regionTabs(worlds,t,initial,grade=>show(grade));
  const label=el("strong"),number=el("small");
  const show=grade=>{
    const rows=[...list.children].filter(item=>Number(item.dataset.grade)===grade);
    for(const item of list.children)item.hidden=!rows.includes(item);
    for(const btn of tabs.children)btn.setAttribute("aria-pressed",String(Number(btn.value)===grade));
    label.textContent=x.regions[grade-1];
    number.textContent=x.stampsCount(rows.filter(item=>item.classList.contains("earned")).length);
  };
  show(initial);
  const pin=store.explorer?.look().pin??"compass";
  const mark=el("div","passport-mark",token("passport"),el("div","",heading,
    el("span","passport-pin",token(pin),x.items[pin])),tally);
  return el("section","prizes",mark,tabs,el("div","region-heading",label,number),list);
}

function bookshelf(books,t,actions,grade){
  const x=t.explorer;
  if(!books.length)return el("div","empty-shelf",token("passport"),el("p","",x.empty),
    actions && button("secondary",()=>actions.shelf(grade),x.findStory,icon("arrow-right")));
  const row=el("div","bookshelf");
  for(const book of books){
    const best=actions?.ending(book.id);
    const link=el("a","book-spine",image("worlds/"+book.id+"/images/small.webp"),
      el("strong","",book.title),Number.isInteger(best)&&el("small","",x.bestEnding(best+1)));
    bindBook(link,book,actions);
    row.append(link);
  }
  return row;
}

function milestone(symbol,name,message,done){
  return el("div","milestone"+(done?" won":""),icon(symbol),el("div","",el("strong","",name),el("p","",message)),
    done&&icon("circle-check"));
}

function missions(store,books,t,actions,grade){
  const x=t.explorer;
  const view=el("section","missions");
  const status=store.explorer.status(store.history());
  const {visits,ready,claimed,secret,space}=status;
  const reward=gear=>{
    const heading=el("h3","",x.found);
    heading.tabIndex=-1;
    view.replaceChildren(el("div","treasure-open",token(gear),heading,el("p","",x.items[gear]),
      crownProgress(x,store.explorer.status(store.history())),
      store.explorer.temporary()&&el("small","",x.tabOnly),
      button("primary try-on",()=>actions.wear(gear),x.wear,icon("shirt")),celebration()));
    heading.focus();
  };
  function claim(){
    const gear=store.explorer.claim(store.history());
    if(gear)reward(gear);
    else view.replaceWith(missions(store,books,t,actions,grade));
  }
  let heading,detail,action;
  if(claimed){
    heading=x.found;
    detail=x.todayCrown(x.items[status.reward]);
    action=button("secondary try-on",()=>actions.wear(status.reward),x.wear,icon("shirt"));
  }else if(ready){
    heading=t.report.todayDone;
    detail=x.treasure;
    action=button("primary claim",claim,x.chest,icon("gift"));
  }else{
    heading=x.treasure;
    detail=x.crownTask;
    action=button("primary mission-practice",()=>actions.practice(grade),t.modes.quick,icon("zap"));
  }
  const intro=el("div","daily",el("div","",el("strong","kicker",t.report.today),
    el("h3","",heading),el("p","",detail),crownProgress(x,status),action),
    token(claimed?status.reward:"chest"));
  view.append(intro,
    milestone("calendar-days",space?x.spaceWon:x.weekly+" · "+x.worldCount(visits),space?x.spaceEarned:x.weeklyTask,space),
    milestone("trophy",x.traveller+" · "+Math.min(books.length,5)+"/5",x.five,books.length>=5),
    milestone("sparkles",secret?x.secretName:x.secret,x.secretHint,secret));
  return view;
}

export function collection(store,worlds,completed,t,actions){
  const x=t.explorer;
  const history=store.history();
  const books=worlds.filter(w=>completed(w.id));
  const grade=actions?.grade??books[0]?.grade??history[0]?.grade??worlds[0].grade;
  const box=el("div","collection-page");
  const nav=el("div","passport-nav");
  nav.setAttribute("role","group");
  nav.setAttribute("aria-label",t.report.collection);
  const pane=el("div","passport-pane");
  function show(page){
    for(const b of nav.children)b.setAttribute("aria-pressed",String(b.value===page));
    if(page==="shelf")pane.replaceChildren(bookshelf(books,t,actions,grade));
    else if(page==="missions")pane.replaceChildren(missions(store,books,t,actions,grade));
    else pane.replaceChildren(passport(worlds,completed,store,t,actions,grade));
    const dialog=box.closest("dialog");
    if(dialog)dialog.scrollTop=0;
  }
  for(const [page,symbol] of [["shelf","library-big"],["passport","stamp"],["missions","trophy"]]){
    const b=button(page+"-link",()=>show(page),icon(symbol),x[page]);
    b.value=page;
    nav.append(b);
  }
  box.append(nav,pane);
  show(actions?.page??"shelf");
  return box;
}
