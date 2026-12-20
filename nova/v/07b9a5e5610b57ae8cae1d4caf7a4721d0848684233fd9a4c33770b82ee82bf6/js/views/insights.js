import { skills, starLevels } from "../core/catalog.js";
import { known, strings } from "../core/locale.js";
import { missionComplete, dayStamp, summarize, suggestion } from "../core/learning.js";
import { playerLabel, portrait } from "./players.js";
import { el, button, icon, image, starRow } from "./dom.js";

function sections(first,second,t){
  const box=el("div","panels");
  const nav=el("div","panel-switch");
  nav.setAttribute("role","group");
  nav.setAttribute("aria-label",t.report.section);
  box.append(nav);
  const show=i=>{
    const item=i?second:first;
    const next=item.body;
    if(box.lastChild!==nav && box.lastChild!==next)item.refresh?.();
    if(box.lastChild===nav)box.append(next);
    else if(box.lastChild!==next)box.lastChild.replaceWith(next);
    [...nav.children].forEach((b,j)=>b.setAttribute("aria-pressed",String(i===j)));
    const dialog=box.closest("dialog");
    if(dialog)dialog.scrollTop=0;
  };
  for(const [i,item] of [first,second].entries()){
    nav.append(button(item.name,()=>show(i),icon(item.icon),el("span","",item.title)));
  }
  show(0);
  return box;
}

function picker(className,label,options,selected){
  const input=el("select",className);
  input.setAttribute("aria-label",label);
  for(const [key,text] of options){
    const opt=el("option","",text);
    opt.value=key;
    input.append(opt);
  }
  input.value=selected;
  return input;
}

function barList(rows,t){
  const bars=el("ul","skill-bars");
  for(const skill of skills){
    const {correct,answered}=rows[skill];
    const fill=el("span");
    const bar=el("div","skill-track",fill);
    bar.setAttribute("aria-hidden","true");
    fill.style.width=(answered?correct*100/answered:0)+"%";
    const score=answered?correct+"/"+answered:t.report.notYet;
    bars.append(el("li","",el("span","",t.skills[skill]),bar,el("strong","",score)));
  }
  return bars;
}

function feedback({strength,practice,trend},t){
  const notes=el("div","family-feedback");
  if(trend){
    const {previous,latest,total}=trend;
    const arrow=previous===latest?"equal":previous<latest?"trending-up":"trending-down";
    const mode=total===8?t.report.practiceRounds:t.report.adventures;
    const which=trend.focus?t.skills[trend.focus]:mode;
    const scores=previous+"/"+total+" → "+latest+"/"+total;
    notes.append(el("p","progress-trend",icon(arrow),t.report.trend(which,scores)));
  }
  if(strength)notes.append(el("p","",el("strong","",t.report.strength),t.skills[strength]));
  if(practice){
    const heading=t.report.practice+t.skills[practice];
    notes.append(el("p","",el("strong","",heading)),el("p","family-tip",t.report.tips[practice]));
  }
  return notes;
}

function adaptiveSwitch(store,t){
  const enabled=el("input");
  enabled.type="checkbox";
  enabled.setAttribute("role","switch");
  enabled.checked=store.adaptive();
  const note=el("small","warning",t.report.adaptiveRule);
  enabled.setAttribute("aria-describedby","adaptive-rule");
  note.id="adaptive-rule";
  const error=el("p","profile-error");
  error.setAttribute("role","alert");
  enabled.addEventListener("change",()=>{
    if(!store.setAdaptive(enabled.checked)){
      enabled.checked=!enabled.checked;
      error.textContent=t.report.adaptiveFailed;
    }else error.textContent="";
  });
  return el("div","adaptive",el("label","",enabled,
    t.report.adaptive),note,error);
}

function report(player,store,language){
  const t=strings(language);
  const rows=store.history();
  const print=button("secondary print-report",()=>window.print(),icon("printer"),t.report.print);
  print.title=t.report.printReport;
  print.setAttribute("aria-label",print.title);
  const title=el("div","report-title",portrait(player.avatar),el("h3","",playerLabel(player,language)),print);
  const names=t.levels;
  const gradeName=t.report.gradeName;
  const grades=[1,2,3,4,5].map(n=>[n,gradeName+" "+n]);
  const grade=picker("report-grade",gradeName,grades,rows[0]?.grade??1);
  const level=picker("report-level",t.report.difficulty,Object.entries(names),rows[0]?.challenge??"standard");
  const content=el("div","report-content");
  content.setAttribute("aria-live","polite");
  function show(){
    const data=summarize(store.history(),Number(grade.value),level.value);
    print.disabled=data.total===0;
    const date=new Intl.DateTimeFormat(known(language),{dateStyle:"medium",timeZone:"UTC"});
    const format=day=>date.format(new Date(day+"T12:00:00Z")).replaceAll(" ","\u00a0");
    const label=[gradeName+" "+grade.value,names[level.value],format(dayStamp())].join(" · ");
    const head=el("h3","print-subject","Nova Quest · "+label);
    if(!data.total){
      content.replaceChildren(el("p","family-empty",t.report.empty));
      return;
    }
    const counts=el("div","family-counts",el("strong","",data.correct+"/"+data.answered),t.report.correctAnswers);
    if(!data.answered)counts.replaceChildren(t.report.noAnswers);
    if(data.unanswered)counts.append(el("small","",t.report.unanswered+data.unanswered));
    const recent=t.report.games;
    const from=data.entries.at(-1).day;
    const to=data.entries[0].day;
    const activity=el("p","report-period",recent+data.entries.length+" · "+format(from)+(from!==to?" – "+format(to):""));
    content.replaceChildren(head,counts,activity,barList(data.rows,t),feedback(data,t),
      el("small","warning",t.report.scope));
  }
  grade.addEventListener("change",()=>{
    level.value=store.history().find(r=>r.grade===Number(grade.value))?.challenge??"standard";
    show();
  });
  level.addEventListener("change",show);
  show();
  const field=input=>el("div","report-picker",input,icon("chevron-right"));
  // The parent can clear this player's results without closing the dialog.
  const body=el("section","report-sheet",title,el("div","report-filters",field(grade),field(level)),content,adaptiveSwitch(store,t));
  return {body,refresh:show};
}

export function familyPanels(player,store,language){
  const t=strings(language);
  const stats=report(player,store,language);
  return body=>sections({name:"family-report",title:t.report.progress,icon:"chart-no-axes-combined",...stats},
    {name:"family-settings",title:t.report.settings,icon:"users-round",body},t);
}

export function suggestChallenge(section,store,grade,language){
  if(!store.adaptive())return;
  const picker=section.querySelector("select[name=focus]");
  let manual=false;
  section.addEventListener("change",event=>{
    if(event.target.matches("input[name=challenge]"))manual=true;
  });
  function refresh(){
    section.querySelector(".suggested")?.remove();
    const next=suggestion(store.history(),grade,picker?.value||undefined);
    const radio=section.querySelector('input[value="'+(next??"standard")+'"]');
    if(!manual)radio.checked=true;
    if(next)radio.nextElementSibling.append(el("span","suggested",icon("badge-check"),strings(language).report.suggested));
  }
  picker?.addEventListener("change",refresh);
  refresh();
}

function today(history,t){
  const done=history.some(h=>h.day===dayStamp() && missionComplete(h));
  return el("div","today"+(done?" achieved":""),icon(done?"badge-check":"calendar-check"),
    el("span","",el("strong","",t.report.today),el("small","",
      done?t.report.todayDone:t.report.todayTask)));
}

function rewardLink(world,t){
  const art=el("div","",image("worlds/"+world.id+"/images/reward.webp"),icon("book-open"));
  const link=el("a","reward-link",art,el("span","",world.title));
  link.href="#/read/"+world.id+"/1";
  link.title=t.results.readStory;
  link.setAttribute("aria-label",t.results.readStory+": "+world.title);
  return link;
}

function prizes(worlds,completed,store,t){
  const list=el("ol","souvenirs");
  let count=0,total=0;
  const sorted=worlds.map(world=>({world,earned:completed(world.id)})).sort((a,b)=>Number(b.earned)-Number(a.earned));
  for(const {world,earned} of sorted){
    const item=el("li","souvenir"+(earned?" earned":""));
    if(earned){
      count++;
      // Legacy books have no difficulty. Scores include timeouts, so can't fill that gap.
      const stars=store.stars(world.id);
      total+=stars;
      const level=stars?t.levels[starLevels[stars-1]]:t.report.levelUnknown;
      item.append(el("span","sr",t.report.earned),rewardLink(world,t),starRow(stars,t),el("small","story-level",level));
    }else{
      item.append(el("div","",icon("lock")),el("span","",el("span","sr",t.report.locked),world.title));
    }
    list.append(item);
  }
  const max=worlds.length*starLevels.length;
  const tally=el("span","star-total",icon("star"),total+"/"+max);
  tally.setAttribute("role","img");
  tally.setAttribute("aria-label",t.report.starCount(total,max));
  const title=el("h3","",t.report.keepsakes+" · "+count+"/"+worlds.length);
  return el("section","prizes",el("div","prize-heading",title,tally),list);
}

export function scorePanels(player,store,worlds,completed,language){
  const t=strings(language);
  const rewards=el("div","collection-page",today(store.history(),t),prizes(worlds,completed,store,t));
  return body=>el("div","",el("div","score-owner",portrait(player.avatar),el("strong","",playerLabel(player,language))),
    sections({name:"collection-tab",title:t.report.collection,icon:"medal",body:rewards},
    {name:"score-tab",title:t.report.scores,icon:"trophy",body},t));
}
