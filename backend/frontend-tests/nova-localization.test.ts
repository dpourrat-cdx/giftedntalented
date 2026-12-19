// @vitest-environment jsdom
import { expect, it, vi } from "vitest";
import { sample } from "./nova-fixture";
import { displayRun, labelSkill, frenchNotation } from "@delivered/js/core/locale.js";
import { evaluateChoice, totals } from "../../nova/v/20f8108aecf3b9aac2b23bb9773a178be2cc475edcc5b0aa7a12144c063926b9/js/core/score.js";
import { puzzle, results, shapeText } from "@delivered/js/views/play.js";
import { setup, stories } from "@delivered/js/views/setup.js";

const row={...sample,choices:[...sample.choices].reverse(),fr:{
  prompt:"Combien font 2 + 2 ?",stimulus:null,explanation:"Deux et deux font quatre.",
  choices:{c01:"trois",c02:"quatre",c03:"cinq",c04:"six"},
}};
const run={id:"active",questions:[row],answers:[evaluateChoice(row,"c03")],state:"feedback",
  slot:0,mode:"quick",grade:3,challenge:"standard",timed:false,remaining:null};
const world={lang:"fr",grade:3,id:null,bilingual:true};

it("localizes the presented choices and feedback by ID, not by position, without altering scoring",()=>{
  const before=structuredClone(run);
  const local=displayRun(run,"fr");
  expect(local.questions[0].choices.map(c=>c.text)).toEqual(["six","cinq","quatre","trois"]);
  expect(local.answers[0]).toMatchObject({correct:false,chosen:"cinq",solution:"quatre",choiceId:"c03"});
  expect(local.questions[0].language).toBe("fr");
  expect(displayRun(run,"en")).toBe(run);
  expect(run).toEqual(before);
  for(const id of ["c01","c02","c03","c04"]){
    expect(evaluateChoice(local.questions[0],id).correct).toBe(evaluateChoice(row,id).correct);
  }
});

it("speaks a clock time and spaced ratios separately in the shared narration code",()=>{
  const item={...row,language:"es",skill:"Patterns",prompt:"¿Qué hora es?",stimulus:"3:12  32 : 120  45 : 15  35 : ?"};
  const view=puzzle({...world,lang:"es"},{...run,state:"question",answers:[],questions:[item]},vi.fn());
  expect(view.querySelector(".stimulus .sr")!.textContent)
    .toBe("3 y 12, 32 es a 120, 45 es a 15, 35 es a elemento que falta");
});

it("holds French quotes and trailing punctuation together without changing the assessed text",()=>{
  for(const prompt of ["Que signifie « fragile » ?","Comment dit-on « A » ?","Quelle heure est-il ?"]){
    const item={...row,language:"fr",prompt};
    const title=puzzle(world,{...run,state:"question",answers:[],questions:[item]},vi.fn()).querySelector("h1");
    expect(title.textContent).toBe(prompt);
    const last=title.querySelector(".joined:last-child");
    expect(last?.textContent).toContain(prompt.includes("»")?" » ?":" ?");
  }
});

it("rejects a partial translation rather than mixing answer choices",()=>{
  const bad={...row,fr:{...row.fr,choices:{...row.fr.choices,c02:""}}};
  expect(()=>displayRun({...run,questions:[bad]},"fr")).toThrow(/translation/);
  expect(()=>displayRun({...run,questions:[sample]},"fr")).toThrow(/translation/);
});

it("uses French on the shelf, practice, feedback, review, accessible descriptions and results",()=>{
  const local=displayRun(run,"fr");
  const noop=vi.fn();
  const shelf=stories(3,[{...world,id:"space-mission",title:"Espace",mission:"Vol"}],noop,true);
  expect(shelf.querySelector(".practice-link").textContent).not.toContain("anglais");
  const panel=setup(world,"quick",noop);
  expect(panel.textContent).toContain("Entraînement");
  expect(panel.textContent).not.toMatch(/Start|Grade|puzzles|anglais/);
  const page=puzzle(world,local,noop);
  expect(page.querySelector(".feedback strong").textContent).toContain("cinq");
  expect(page.querySelector(".feedback p").textContent).toBe(row.fr.explanation);
  expect(page.querySelector("h1").getAttribute("aria-label")).toContain("2 plus 2");
  expect(page.querySelector("progress").getAttribute("aria-label")).toBe("Questions traitées");
  expect(page.querySelector(".skill").textContent).toBe(labelSkill("Math","fr"));
  expect(page.querySelector(".right").textContent).toContain("quatre");
  const summary=results(world,local,noop,noop,totals(local.questions,local.answers));
  expect(summary.textContent).toContain("Entraînement");
  expect(summary.querySelector(".review").textContent).toContain("quatre");
  expect(summary.textContent).not.toMatch(/Review|chosen|choice|correct|answered|Play again|activity/);
  expect(shapeText("▲   ○\n↑ ?","fr")).toContain("ligne suivante");
  expect(shapeText("▲   ○\n↑ ?","fr")).not.toMatch(/filled|next|missing|arrow/);
});

it("reads French codes by letter and timetable blanks without changing the printed question",()=>{
  const coded={prompt:"Dans ce code, que devient PORT ?",stimulus:null};
  expect(frenchNotation(coded.prompt,coded)).toBe("Dans ce code, que devient P O R T ?");
  expect(frenchNotation("STOP",coded)).toBe("S T O P");
  const sequence={prompt:"À quelle heure ?",stimulus:"9 h 55   ?"};
  expect(frenchNotation(sequence.stimulus,sequence)).toMatch(/élément manquant/);
  expect(frenchNotation(sequence.prompt,sequence)).toBe(sequence.prompt);
  const item={...row,language:"fr",...sequence};
  const dialog=puzzle(world,{...run,state:"question",questions:[item],answers:[]},vi.fn());
  expect(dialog.querySelector(".clock-series").textContent).toBe(sequence.stimulus);
  expect(dialog.querySelector(".stimulus .sr").textContent).toBe("9 heures 55, élément manquant");
});

it("keeps ordinary French punctuation distinct from spoken analogy pairs",()=>{
  const prompt="La règle est la même : double chaque nombre. Que manque-t-il ?";
  const q={skill:"Analogies",prompt,stimulus:"3 : 6 • 5 : ___"};
  expect(frenchNotation(prompt,q)).toBe(prompt);
  expect(frenchNotation("1. "+prompt,q)).toBe("1. "+prompt);
  expect(frenchNotation("Réponse : 3 : 6",q)).toBe("Réponse : 3 pour 6");
  expect(frenchNotation("3 : 6",q)).toBe("3 pour 6");
  expect(frenchNotation("Un seul ordre : Léa, Ali, Sam.",{prompt:"Qui passe en premier ?",skill:"Logic"}))
    .toBe("Un seul ordre : Léa, Ali, Sam.");
  expect(frenchNotation("Pour ce code, remplace A par B.",q)).toBe("Pour ce code, remplace A par B.");
});

it("groups both parts of a transfer on mobile without merging them in speech",()=>{
  for(const [language,text,spoken] of [
    ["fr","brosse : dents • ___ : crayon","brosse pour dents. Puis : élément manquant pour crayon"],
    ["en","bathtub : bathroom • car : ___","bathtub to bathroom. Then: car to blank"],
  ]){
    const q={...row,skill:"Analogies",language,stimulus:text};
    const page=puzzle({...world,lang:language},{...run,state:"question",answers:[],questions:[q]},vi.fn());
    const printed=page.querySelector(".stimulus [aria-hidden]");
    expect(printed.textContent).toBe(text);
    expect([...printed.querySelectorAll(".relation")].map(n=>n.textContent)).toEqual(text.split(" • "));
    expect(page.querySelector(".stimulus .sr").textContent).toBe(spoken);
  }
});
