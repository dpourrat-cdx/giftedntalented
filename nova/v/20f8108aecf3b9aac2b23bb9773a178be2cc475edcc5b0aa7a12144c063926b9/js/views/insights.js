import { skills, levels } from "../core/catalog.js";
import { frLevels, labelSkill } from "../core/locale.js";
import { dayStamp, summarize, suggestion } from "../core/learning.js";
import { playerLabel, portrait } from "./players.js";
import { el, button, icon, image } from "./dom.js";

const tips={
  Verbal:["Pick a word in a story. Can you replace it without changing the meaning?",
    "Choisissez un mot dans une histoire. Par quel autre mot peut-on le remplacer sans changer le sens de la phrase ?"],
  Math:["Put seven coins in one pile and three in another. How many would you move to make the piles equal?",
    "Faites un tas de sept pièces et un autre de trois. Combien de pièces faut-il déplacer pour en avoir autant de chaque côté ?"],
  Nonverbal:["Arrange four shapes. Have your child look away, then turn one. Which one changed?",
    "Disposez quatre formes sur la table. Demandez à votre enfant de fermer les yeux et faites pivoter une des formes. Laquelle a changé de position ?"],
  Spatial:["Take turns giving directions to a hidden object: two steps ahead, one turn to the left.",
    "Cachez un objet et guidez votre enfant : deux pas en avant, un quart de tour à gauche… Puis inversez les rôles."],
  Patterns:["Clap a rhythm twice. Let your child continue it, then swap roles.",
    "Tapez deux fois le même rythme dans vos mains. À votre enfant de continuer, puis d’inventer un autre rythme."],
  Analogies:["Shoes go on feet. What goes on hands? Ask what links the two pairs.",
    "On met des chaussures aux pieds. Que met-on aux mains ? Cherchez ensemble ce qui relie les deux paires."],
  Categories:["Sort objects by shape, then by use. Which ones changed groups?",
    "Triez des objets selon leur forme, puis selon leur usage. Lesquels ont changé de groupe ?"],
  Logic:["Hide a toy in one of three places. Give two clues that rule out one place each.",
    "Choisissez trois cachettes et placez un jouet dans l’une d’elles. Donnez deux indices qui éliminent chacun une cachette."],
};

function sections(first,second,fr){
  const box=el("div","panels");
  const nav=el("div","panel-switch");
  nav.setAttribute("role","group");
  nav.setAttribute("aria-label",fr?"Rubrique":"Section");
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

function barList(rows,fr){
  const bars=el("ul","skill-bars");
  for(const skill of skills){
    const {correct,answered}=rows[skill];
    const fill=el("span");
    const bar=el("div","skill-track",fill);
    bar.setAttribute("aria-hidden","true");
    fill.style.width=(answered?correct*100/answered:0)+"%";
    const score=answered?correct+"/"+answered:(fr?"À venir":"Not yet");
    bars.append(el("li","",el("span","",labelSkill(skill,fr?"fr":"en")),bar,el("strong","",score)));
  }
  return bars;
}

function feedback({strength,practice,trend},fr){
  const notes=el("div","family-feedback");
  if(trend){
    const {previous,latest,total}=trend;
    const arrow=previous===latest?"equal":previous<latest?"trending-up":"trending-down";
    const which=total===8?(fr?"Entraînements":"Practice rounds"):(fr?"Aventures":"Adventures");
    const scores=previous+"/"+total+" → "+latest+"/"+total;
    notes.append(el("p","progress-trend",icon(arrow),which+(fr?" : ":": ")+scores));
  }
  if(strength)notes.append(el("p","",el("strong","",fr?"Point fort : ":"Strength: "),labelSkill(strength,fr?"fr":"en")));
  if(practice){
    const heading=(fr?"À travailler : ":"Try together: ")+labelSkill(practice,fr?"fr":"en");
    notes.append(el("p","",el("strong","",heading)),el("p","family-tip",tips[practice][Number(fr)]));
  }
  return notes;
}

function adaptiveSwitch(store,fr){
  const enabled=el("input");
  enabled.type="checkbox";
  enabled.setAttribute("role","switch");
  enabled.checked=store.adaptive();
  const note=el("small","warning",fr?
    "Le jeu compare deux parties terminées dans les mêmes conditions (niveau, mode et difficulté). Deux scores d’au moins 85 % ? Il propose de passer à la difficulté supérieure. Deux scores inférieurs à 60 % ? Il suggère une difficulté plus facile. Votre enfant garde le choix.":
    "After two finished games of the same type, grade and difficulty, suggest one step up for two scores of 85% or more, or one down for two scores below 60%. Players can always choose.");
  enabled.setAttribute("aria-describedby","adaptive-rule");
  note.id="adaptive-rule";
  const error=el("p","profile-error");
  error.setAttribute("role","alert");
  enabled.addEventListener("change",()=>{
    if(!store.setAdaptive(enabled.checked)){
      enabled.checked=!enabled.checked;
      error.textContent=fr?"Réglage non enregistré.":"Could not save this setting.";
    }else error.textContent="";
  });
  return el("div","adaptive",el("label","",enabled,
    fr?"Suggérer une difficulté":"Suggest a difficulty"),note,error);
}

function report(player,store,fr){
  const rows=store.history();
  const print=button("secondary print-report",()=>window.print(),icon("printer"),fr?"Imprimer":"Print");
  print.title=fr?"Imprimer le bilan":"Print report";
  print.setAttribute("aria-label",print.title);
  const title=el("div","report-title",portrait(player.avatar),el("h3","",playerLabel(player,fr)),print);
  const names=fr?frLevels:levels;
  const gradeName=fr?"Niveau":"Grade";
  const grades=[1,2,3,4,5].map(n=>[n,gradeName+" "+n]);
  const grade=picker("report-grade",gradeName,grades,rows[0]?.grade??1);
  const level=picker("report-level",fr?"Difficulté":"Difficulty",Object.entries(names),rows[0]?.challenge??"standard");
  const content=el("div","report-content");
  content.setAttribute("aria-live","polite");
  function show(){
    const data=summarize(store.history(),Number(grade.value),level.value);
    print.disabled=data.total===0;
    const date=new Intl.DateTimeFormat(fr?"fr":"en",{dateStyle:"medium",timeZone:"UTC"});
    const format=day=>date.format(new Date(day+"T12:00:00Z")).replaceAll(" ","\u00a0");
    const label=[gradeName+" "+grade.value,names[level.value],format(dayStamp())].join(" · ");
    const head=el("h3","print-subject","Nova Quest · "+label);
    if(!data.total){
      content.replaceChildren(el("p","family-empty",fr?
        "Pas encore de bilan pour ce niveau et cette difficulté. Le bilan commence à la première partie terminée avec cette version.":
        "No results for this grade and difficulty yet. Reports start with the first game finished in this version."));
      return;
    }
    const counts=el("div","family-counts",el("strong","",data.correct+"/"+data.answered),fr?"bonnes réponses":"correct answers");
    if(!data.answered)counts.replaceChildren(fr?"Aucune réponse":"No answers");
    if(data.unanswered)counts.append(el("small","",(fr?"Sans réponse : ":"Unanswered: ")+data.unanswered));
    const recent=fr?"Parties : ":"Games: ";
    const from=data.entries.at(-1).day;
    const to=data.entries[0].day;
    const activity=el("p","report-period",recent+data.entries.length+" · "+format(from)+(from!==to?" – "+format(to):""));
    content.replaceChildren(head,counts,activity,barList(data.rows,fr),feedback(data,fr),
      el("small","warning",fr?
        "Sur les 20 dernières parties par niveau. Les questions sans réponse ne sont pas comptées dans les barres. Les conseils s’appuient sur au moins trois réponses par compétence.":
        "From the last 20 games per grade. Bars exclude unanswered questions. Tips use at least three answers per skill."));
  }
  grade.addEventListener("change",()=>{
    level.value=store.history().find(r=>r.grade===Number(grade.value))?.challenge??"standard";
    show();
  });
  level.addEventListener("change",show);
  show();
  const field=input=>el("div","report-picker",input,icon("chevron-right"));
  // The parent can clear this player's results without closing the dialog.
  const body=el("section","report-sheet",title,el("div","report-filters",field(grade),field(level)),content,adaptiveSwitch(store,fr));
  return {body,refresh:show};
}

export function familyPanels(player,store,fr){
  const stats=report(player,store,fr);
  return body=>sections({name:"family-report",title:fr?"Bilan":"Progress",icon:"chart-no-axes-combined",...stats},
    {name:"family-settings",title:fr?"Réglages":"Settings",icon:"users-round",body},fr);
}

export function suggestChallenge(section,store,grade,fr){
  if(!store.adaptive())return;
  const next=suggestion(store.history(),grade);
  if(!next)return;
  const radio=section.querySelector('input[value="'+next+'"]');
  radio.checked=true;
  radio.nextElementSibling.append(el("span","suggested",icon("badge-check"),fr?"Suggestion":"Suggested"));
}

function today(history,fr){
  const done=history.some(h=>h.day===dayStamp() && h.answered===(h.mode==="quick"?8:64));
  const task=fr?"Termine un entraînement ou une aventure.":"Finish a practice round or an adventure.";
  return el("div","today"+(done?" achieved":""),icon(done?"badge-check":"calendar-check"),
    el("span","",el("strong","",fr?"Mission du jour":"Today’s mission"),el("small","",
      done?(fr?"Mission accomplie !":"Mission complete!"):task)));
}

function prizes(worlds,completed,fr){
  const list=el("ol","souvenirs");
  let count=0;
  const sorted=worlds.map(world=>({world,earned:completed(world.id)})).sort((a,b)=>Number(b.earned)-Number(a.earned));
  for(const {world,earned} of sorted){
    if(earned)count++;
    const art=earned?image("worlds/"+world.id+"/images/reward.webp"):icon("lock");
    list.append(el("li","souvenir"+(earned?" earned":""),el("div","",art),
      el("span","sr",earned?(fr?"Gagné : ":"Earned: "):(fr?"À gagner : ":"Locked: ")),world.title));
  }
  const label=fr?"Souvenirs":"Keepsakes";
  return el("section","prizes",el("h3","",label+" · "+count+"/"+worlds.length),list);
}

export function scorePanels(player,store,worlds,completed,fr){
  const rewards=el("div","collection-page",today(store.history(),fr),prizes(worlds,completed,fr));
  return body=>el("div","",el("div","score-owner",portrait(player.avatar),el("strong","",playerLabel(player,fr))),
    sections({name:"score-tab",title:"Scores",icon:"trophy",body},
    {name:"collection-tab",title:"Collection",icon:"medal",body:rewards},fr));
}
