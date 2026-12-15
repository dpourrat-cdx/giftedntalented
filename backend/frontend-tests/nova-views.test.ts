// @vitest-environment jsdom
import { describe,it,expect,vi } from "vitest";
import { grades, stories, setup, modeMenu } from "../../nova/v/5668bfe25cb3e30be1b182ce75d606e7de48bf57b212beefb597ff66313407da/js/views/setup.js";
import { spread, journey, puzzle, results, shapeText, updateClock } from "../../nova/v/5668bfe25cb3e30be1b182ce75d606e7de48bf57b212beefb597ff66313407da/js/views/play.js";
import { libraryShelf } from "../../nova/v/5668bfe25cb3e30be1b182ce75d606e7de48bf57b212beefb597ff66313407da/js/views/books.js";
import { openDialog } from "../../nova/v/5668bfe25cb3e30be1b182ce75d606e7de48bf57b212beefb597ff66313407da/js/views/dialog.js";
import { skills } from "../../nova/v/5668bfe25cb3e30be1b182ce75d606e7de48bf57b212beefb597ff66313407da/js/core/catalog.js";
import { evaluateChoice } from "../../nova/v/5668bfe25cb3e30be1b182ce75d606e7de48bf57b212beefb597ff66313407da/js/core/score.js";
import { result } from "../../nova/v/5668bfe25cb3e30be1b182ce75d606e7de48bf57b212beefb597ff66313407da/js/core/session.js";
import registry from "../../nova/v/5668bfe25cb3e30be1b182ce75d606e7de48bf57b212beefb597ff66313407da/data/worlds.json";
import forest from "../../nova/v/5668bfe25cb3e30be1b182ce75d606e7de48bf57b212beefb597ff66313407da/worlds/enchanted-forest/story.json";
import island from "../../nova/v/5668bfe25cb3e30be1b182ce75d606e7de48bf57b212beefb597ff66313407da/worlds/dinosaur-island/story.json";
import reef from "../../nova/v/5668bfe25cb3e30be1b182ce75d606e7de48bf57b212beefb597ff66313407da/worlds/underwater-kingdom/story.json";
import chart from "../../nova/v/5668bfe25cb3e30be1b182ce75d606e7de48bf57b212beefb597ff66313407da/worlds/pirate-treasure/story.json";
import space from "../../nova/v/5668bfe25cb3e30be1b182ce75d606e7de48bf57b212beefb597ff66313407da/worlds/space-mission/story.json";
import pyramid from "../../nova/v/5668bfe25cb3e30be1b182ce75d606e7de48bf57b212beefb597ff66313407da/worlds/egyptian-pyramid/story.json";
import academy from "../../nova/v/5668bfe25cb3e30be1b182ce75d606e7de48bf57b212beefb597ff66313407da/worlds/dragon-academy/story.json";
import garden from "../../nova/v/5668bfe25cb3e30be1b182ce75d606e7de48bf57b212beefb597ff66313407da/worlds/lost-civilization/story.json";
import workshop from "../../nova/v/5668bfe25cb3e30be1b182ce75d606e7de48bf57b212beefb597ff66313407da/worlds/time-machine/story.json";
import city from "../../nova/v/5668bfe25cb3e30be1b182ce75d606e7de48bf57b212beefb597ff66313407da/worlds/cyber-city/story.json";
import bank from "../../nova/data/fb04676ff0ac7e838eae08ed16c3f25ffa7bab1eef89c4cf597804df38bede1a.json";
const starter=skills.map(skill=>bank.questions.find(q=>q.grade===3&&q.challenge==="standard"&&q.skill===skill)!);
const grade4=bank.questions.filter(q=>q.grade===4&&q.skill==="Patterns");
const grade5=bank.questions.filter(q=>q.grade===5&&q.skill==="Patterns");
const fractions=bank.questions.filter(q=>q.grade===5&&q.skill==="Math");

const noop=()=>{};
const mount=element=>{document.body.replaceChildren(element);return element;};
const texts=root=>[...root.querySelectorAll("button")].map(b=>b.textContent);
const click=(root,label)=>[...root.querySelectorAll("button")].find(b=>b.textContent.includes(label)).click();
const world={...registry.find(r=>r.id===space.id),...space};

describe("Grade and mode views",()=>{
  it("opens every library cover directly without awarding or requiring a game completion",()=>{
    const go=vi.fn();
    for(const grade of [1,2,3,4,5]){
      const shelf=mount(libraryShelf(grade,registry,go));
      expect(shelf.querySelectorAll(".expanded .story:enabled")).toHaveLength(5);
      expect(shelf.querySelector(".finished,.practice-link,.completed-count,.mode")).toBeNull();
      for(const btn of shelf.querySelectorAll(".story")){
        btn.click();
        expect(go).toHaveBeenLastCalledWith("read/"+btn.dataset.world+"/1");
      }
    }
    expect(go).toHaveBeenCalledTimes(25);
  });
  it("shows every test story without claiming unearned completions",()=>{
    const shelf=mount(stories(3,registry,noop,true,id=>id==="fold-mountain",()=>true));
    expect(shelf.querySelectorAll(".story:enabled")).toHaveLength(5);
    expect(shelf.querySelectorAll(".story.finished")).toHaveLength(1);
    expect(shelf.querySelector(".finished").dataset.world).toBe("fold-mountain");
    expect(shelf.querySelector(".completed-count").textContent).toBe("1 of 5 complete");
  });
  it("shows available grades and routes back through explicit actions",()=>{
    const go=vi.fn();
    const view=mount(grades(registry,go));
    expect(texts(view)).toEqual([1,2,3,4,5].map(n=>"Grade "+n));
    click(view,"Grade 3");expect(go).toHaveBeenCalledWith("grade/3");
    const choice=mount(stories(3,registry,go,true));
    expect(choice.querySelectorAll("img")).toHaveLength(5);
    expect(choice.querySelectorAll(".story:disabled")).toHaveLength(3);
    click(choice,"Quick Practice");expect(go).toHaveBeenCalledWith("practice/3");
    expect(stories(3,registry,go,false).querySelector(".practice-link")).toBeNull();
    click(choice,"Captain");expect(go).toHaveBeenCalledWith("story/space-mission");
    const locked=mount(modeMenu(world,go,true));
    expect(locked.querySelectorAll(":disabled")).toHaveLength(1);
    const reader=locked.querySelector(".mode:last-child");
    expect(reader.disabled).toBe(true);
    expect(reader.textContent).toContain("Full Adventure");
    expect(reader.querySelector("svg:last-child rect")).toBeTruthy();
    go.mockClear();
    click(locked,"Story Only");
    expect(go).not.toHaveBeenCalled();
    click(locked,"Full");expect(go).toHaveBeenCalledWith("setup/space-mission/full");
    const modes=mount(modeMenu(world,go,true,true));
    click(modes,"Story Only");expect(go).toHaveBeenCalledWith("read/space-mission/1");
    click(modes,"Full");expect(go).toHaveBeenCalledWith("setup/space-mission/full");
    const standalone=mount(modeMenu(world,go,false));
    expect(texts(standalone).filter(label=>label.includes("Puzzles in review"))).toHaveLength(1);
    expect(standalone.querySelector(".mode:disabled").textContent).toContain("Full Adventure");
    go.mockClear();
    click(standalone,"Story Only");
    expect(go).toHaveBeenCalledWith("read/space-mission/1");
  });
  it("offers Quick Practice once per grade and keeps every story menu story-specific",()=>{
    const go=vi.fn();
    for(const grade of [1,2,3,4,5]){
      const picker=mount(stories(grade,registry,go,true));
      expect(picker.querySelectorAll(".practice-link")).toHaveLength(1);
      click(picker,"Quick Practice");
      expect(go).toHaveBeenLastCalledWith("practice/"+grade);
      for(const w of registry.filter(w=>w.grade===grade)){
        for(const [playable,earned] of [[true,false],[true,true],[false,false]]){
          const menu=mount(modeMenu(w,go,playable,earned));
          expect([...menu.querySelectorAll(".mode strong")].map(el=>el.textContent))
            .toEqual(["Full Adventure","Story Only"]);
          expect(menu.textContent).not.toContain("Quick Practice");
          expect(menu.querySelector(".reader").disabled).toBe(playable&&!earned);
        }
      }
    }
  });
  it("separates challenge from time",()=>{
    const start=vi.fn();
    const v=mount(setup(world,"full",start));
    v.querySelectorAll("input")[2].click();
    v.querySelector("[type=checkbox]").click();
    click(v,"Start");
    expect(start).toHaveBeenCalledWith({worldId:world.id,grade:3,mode:"full",timed:true,challenge:"gifted-challenge"});
    expect(setup(world,"quick",start).querySelector("[type=checkbox]")).toBeNull();
    const practice=mount(setup({id:null,grade:3},"quick",start));
    expect(practice.querySelector("img")).toBeNull();
    expect(practice.textContent).not.toContain(world.title);
    click(practice,"Start practice");
    expect(start).toHaveBeenCalledWith({worldId:null,grade:3,mode:"quick",timed:false,challenge:"standard"});
  });
});

describe("Accessible story and assessment surfaces",()=>{
  it.each([forest,island,reef,chart,space,pyramid,academy,garden,workshop,city])("eight complete reader pages, separate Full openings and endings for $id",data=>{
    const w={...registry.find(r=>r.id===data.id),...data};
    const sources=new Set();
    for(const [i,b] of w.chapters.entries()){
      const page=spread(w,i,{next:noop});
      expect(b.readerText).toBeTruthy();
      expect(page.querySelector("p").textContent).toBe(b.readerText);
      expect(page.textContent).not.toMatch(/correct|score|%|results|you solved/i);
      expect(page.querySelector("img").alt).toBe(b.description);
      sources.add(page.querySelector("img").src);
      const map=journey(w,i,noop);
      expect(map.querySelectorAll(".reached")).toHaveLength(i+1);
      expect(map.querySelector('[aria-current="step"]').textContent).toBe(String(i+1));
      expect(map.querySelectorAll(".connection.done")).toHaveLength(i);
      expect(map.querySelectorAll(".connection.pending")).toHaveLength(1);
      expect(map.querySelectorAll("button[data-station]")).toHaveLength(i+1);
      const recall=vi.fn(), proceed=vi.fn();
      const interactive=mount(journey(w,i,proceed,recall));
      const firstStation=interactive.querySelector("button[data-station]");
      firstStation.click();
      if(i===0)expect(proceed).toHaveBeenCalledTimes(1);
      else{
        expect(recall).toHaveBeenCalledWith(0);
        expect(proceed).not.toHaveBeenCalled();
      }
      const arriving=spread(w,i,{next:noop,intro:true});
      expect(arriving.querySelector("p").textContent).toBe(b.text);
      expect(arriving.textContent).not.toContain(b.close);
      expect(arriving.querySelectorAll(".connection.done")).toHaveLength(i);
      expect(page.querySelector(".route-progress")).toBeNull();
    }
    expect(sources.size).toBe(8);
    const last=spread(w,8,{ending:true,again:noop,exit:noop});
    expect(last.textContent).not.toMatch(/correct|score|%|results/i);
    expect(texts(last)).toContain("Read again");
    expect(last.textContent).toContain(w.ending.text);
    for(const [tier,finale] of w.finales.entries()){
      const scored=spread(w,8,{ending:true,report:noop,tier});
      const book=spread(w,8,{ending:true,again:noop,exit:noop,tier});
      expect(book.querySelector("p").textContent).toBe(finale.text+"\n\n"+finale.after);
      expect(book.querySelector(".scene").alt).toBe(finale.description);
      expect(book.querySelector(".prize,.route-progress")).toBeNull();
      expect(scored.textContent).not.toContain(finale.after);
      expect(scored.textContent).toContain(w.reward);
      expect(scored.querySelector(".prize img").src).toContain(w.id+"/images/reward.webp");
      expect(scored.querySelectorAll(".connection.done")).toHaveLength(8);
      expect(scored.textContent).toContain(finale.text);
      expect(scored.querySelector("h1").textContent).toBe(finale.heading);
      expect(scored.querySelector(".scene").src).toContain("/"+finale.image+".webp");
      expect(scored.querySelector(".scene").alt).toBe(finale.description);
      expect(last.textContent).not.toContain(finale.text);
    }
  });
  it.each([reef,chart])("keeps a visual record of earned steps without sound in $id",story=>{
    const view=journey(story,4,noop,noop);
    const progress=view.querySelector(".route-progress");
    expect(progress.getAttribute("aria-label")).toBe("4 of 8 "+story.collection);
    expect(progress.querySelectorAll(".done svg[aria-hidden=true]")).toHaveLength(4);
    expect(progress.querySelectorAll(".connection:not(.done) svg")).toHaveLength(0);
    if(story===reef){
      expect(view.querySelector(".map-art .staff")?.getAttribute("aria-hidden")).toBe("true");
      expect(new Set(Array.from(progress.querySelectorAll("svg"),icon=>icon.innerHTML)).size).toBe(4);
    }
  });
  it("introduces clues used by later pages without requiring Full feedback or a map",()=>{
    for(const [story,index,clue] of [[forest,0,/Moss/],[island,0,/Tiko/],
      [reef,0,/Luma/],[chart,0,/mail boat/],[pyramid,0,/feather/i],[academy,0,/rip|tore|tear/i],
      [garden,2,/bridge/i],[workshop,5,/envelope/i],[city,0,/musicians|drum/i]] as const){
      const page=spread(story,index,{next:noop});
      expect(page.querySelector("p").textContent).toMatch(clue);
      expect(texts(page)).toEqual(["Next page"]);
    }
  });
  it("never changes the guide with the key or gives a reader a scored reward",()=>{
    for(const w of [space,pyramid]){
      const run={questions:starter,slot:0,answers:[],timed:false,mode:"full"};
      const v=puzzle(w,run,noop);
      expect(v.querySelector(".guide").src).toMatch(/thinking.webp$/);
      expect(v.querySelector(".guide").alt).toBe("");
      expect(v.querySelector(".route-progress").getAttribute("aria-label")).toContain("0 of 8");
      expect(results(w,{...run,challenge:"standard"},noop,noop,result(run)).querySelector(".guide").src).toMatch(/cheer.webp$/);
    }
  });
  it("keeps Quick completely free of story presentation even from a story shortcut",()=>{
    for(const w of [space,pyramid,{id:null,grade:3}]){
      const run={questions:starter,slot:0,answers:[],timed:false,mode:"quick",challenge:"standard",grade:3};
      const practice=puzzle(w,run,noop);
      expect(practice.querySelector("img,.chapter-label,.scene-strip,.route-progress,time")).toBeNull();
      expect(practice.textContent).toContain("Quick Practice");
      expect(practice.querySelectorAll(".answer")).toHaveLength(4);
      const report=results(w,run,noop,noop,result(run));
      expect(report.querySelector("img,.prize,.finale,.summary-grid")).toBeNull();
      expect(report.textContent).not.toMatch(/signal|discovery|ending|story/i);
    }
  });
  it("does not leak answer cues and announces feedback for either outcome",()=>{
    const send=vi.fn();
    const run={questions:starter,slot:0,answers:[],timed:true,remaining:1920000,mode:"full",challenge:"standard"};
    const v=mount(puzzle(world,run,send));
    expect(v.querySelector("time").textContent).toBe("32:00");
    updateClock({...run,remaining:999});
    expect(v.querySelector("time").textContent).toBe("0:01");
    expect(v.textContent).not.toContain(starter[0].explanation);
    for(const [i,choice] of starter[0].choices.entries()){
      v.querySelectorAll("button")[i].click();
      expect(send).toHaveBeenCalledWith("answer",choice.id);
      const answered={...run,answers:[evaluateChoice(starter[0],choice.id)]};
      const feedback=puzzle(world,answered,send);
      expect(feedback.querySelectorAll(".right")).toHaveLength(1);
      expect(feedback.querySelectorAll("button:disabled")).toHaveLength(4);
      expect(feedback.querySelector(".feedback").textContent).toContain(starter[0].explanation);
      expect(feedback.querySelector(".feedback").textContent).toContain("quiet");
    }
    expect(shapeText("▲ ●\n□")).toContain("filled triangle filled circle, next row, outline square");
    expect(shapeText("●●   ▲▲")).toBe("filled circle filled circle, next group, filled triangle filled triangle");
    expect(shapeText("▲   \n   ○")).toBe("filled triangle, next row, outline circle");
    expect(shapeText("●"+" ".repeat(100000)+"A")).toBe("filled circle A");
    const sequence=stimulus=>puzzle(world,{...run,questions:[{...starter[0],stimulus}]},send).querySelector("pre");
    const twin=sequence("1  10  3  20  5  30  ?  ?");
    expect(twin.querySelector(".sr").textContent).toBe("1, 10, 3, 20, 5, 30, missing, missing");
    expect(sequence("2:5   4:9   7:?").querySelector(".sr").textContent).toBe("2 to 5, 4 to 9, 7 to missing");
    expect(sequence("26   36   ?6   56   66").querySelector(".sr").textContent).toContain("missing digit followed by 6");
  });
  it.each([
    ["g4-patterns-tempo","9 30, 9 40, 9 45, 9 55, missing","10 oh 5","10 o'clock"],
    ["g4-patterns-balance","2 to 18, 6 to 14, 10 to 10","14 to 14","14 to 6"],
    ["g4-patterns-pairs","4 to 6, 7 to 12, 10 to 18","11 to 20","13 to 24"],
    ["g5-patterns-scroll","A B C D E, D E A B C, B C D E A","A E B C D","E A B C D"],
    ["g5-math-flour",null,"1 and 5 over 12","1 and 7 over 12"],
  ])("reads the displayed notation through feedback and review for %s",(family,spoken,other,solution)=>{
    const row=[...grade4,...grade5,...fractions].find(q=>q.familyId===family)!;
    const pick=family==="g4-patterns-tempo"?2:0;
    const run={questions:[row],slot:0,answers:[evaluateChoice(row,row.choices[pick].id)],mode:"quick",challenge:row.challenge};
    const view=puzzle(world,run,noop);
    const review=results(world,run,noop,noop,result(run));
    for(const page of [view,review]){
      if(spoken)expect(page.querySelector(".stimulus .sr")?.textContent).toBe(spoken);
      expect(page.querySelector(".stimulus [aria-hidden=true]")?.textContent??null).toBe(row.stimulus);
      const speech=[...page.querySelectorAll(".feedback .sr,.review-row .sr")].map(n=>n.textContent).join(" ");
      expect(speech).toContain(other);
      expect(speech).toContain(solution);
      expect(speech).not.toMatch(/\d:\d|\d\/\d|[A-Z]{2,}/);
    }
    row.choices.forEach((c,i)=>{
      const label=view.querySelectorAll(".answer-label")[i];
      expect(label.querySelector("[aria-hidden=true]")?.textContent).toBe(c.text);
      expect(label.querySelector(".sr")?.textContent).toBeTruthy();
    });
  });
  it("keeps operation grouping, missing words and codes audible without editing the printed text",()=>{
    for(const [prompt,speech] of [
      ["Divide by (3 + 6).","Divide by open parenthesis 3 plus 6 close parenthesis."],
      ["Today we jump. Yesterday we ___.","Today we jump. Yesterday we blank."],
      ["In a code, CAT becomes TAB.","In a code, C A T becomes T A B."],
      ["What time is 10 minutes after 9:55?","What time is 10 minutes after 9 55?"],
    ]){
      const row={...starter[0],prompt};
      const run={questions:[row],slot:0,answers:[],mode:"quick",challenge:row.challenge};
      for(const heading of [puzzle(world,run,noop).querySelector("h1"),results(world,run,noop,noop,result(run)).querySelector("h3")]){
        expect(heading.textContent).toContain(prompt);
        expect(heading.getAttribute("aria-label")).toContain(speech);
      }
    }
  });
  it("keeps adjacent symbols distinct without changing the grid, answers or spoken script",()=>{
    const row={...starter[0],stimulus:"●○●\n□■■\n▲▲?",choices:starter[0].choices.map((c,i)=>({
      ...c,text:["■■","□■","●● then □□","▲★▲"][i]
    }))};
    const other=row.choices.find(c=>c.id!==row.answerId)!;
    const run={questions:[row],slot:0,answers:[evaluateChoice(row,other.id)],mode:"quick",challenge:row.challenge};
    const view=puzzle(world,run,noop);
    const review=results(world,run,noop,noop,result(run));
    for(const page of [view,review]){
      const printed=page.querySelector(".stimulus [aria-hidden=true]");
      expect(printed.textContent).toBe(row.stimulus);
      expect([...printed.querySelectorAll(".mark")].map(n=>n.textContent)).toEqual([...row.stimulus.replaceAll("\n","")]);
      expect(page.querySelector(".stimulus .sr").textContent).toBe(shapeText(row.stimulus));
      for(const label of page.querySelectorAll(".feedback strong,.review-row strong,.answer-label")){
        const visible=label.querySelector("[aria-hidden=true]");
        expect(label.querySelector(".sr").textContent).toBe(shapeText(visible.textContent));
        expect(visible.querySelectorAll(".mark")).toHaveLength(visible.textContent.match(/[■□●★▲]/g).length);
      }
    }
    expect(view.querySelectorAll(".answer-label")[2].querySelectorAll(".mark-run")).toHaveLength(2);
    expect(view.querySelectorAll(".answer-label")[2].firstChild.textContent).toBe("●● then □□");
  });
  it("does not award points for unanswered puzzles",()=>{
    const answers=starter.slice(0,7).map((q,i)=>evaluateChoice(q,i<5?q.answerId:q.choices.find(c=>c.id!==q.answerId)!.id));
    const run={questions:starter,answers,mode:"quick",challenge:"advanced"};
    const v=results(world,run,noop,noop,result(run));
    expect(v.textContent).toContain("5 out of 8 correct");
    expect(v.querySelectorAll(".review-row")).toHaveLength(3);
    expect(v.textContent).toContain("Unanswered");
    const full=results(world,{...run,mode:"full"},noop,noop,result(run));
    expect(full.querySelectorAll("li")).toHaveLength(skills.length);
  });
  it("traps both directions of keyboard focus in an open pause dialog",()=>{
    const dialog=mount(document.createElement("dialog"));
    dialog.showModal=()=>dialog.open=true;
    openDialog("Pause",document.createElement("p"),noop);
    const [first,last]=dialog.querySelectorAll("button");
    expect(document.activeElement).toBe(last);
    dialog.dispatchEvent(new KeyboardEvent("keydown",{key:"Tab"}));
    expect(document.activeElement).toBe(first);
    dialog.dispatchEvent(new KeyboardEvent("keydown",{key:"Tab",shiftKey:true}));
    expect(document.activeElement).toBe(last);
  });
});
