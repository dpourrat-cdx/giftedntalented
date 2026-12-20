import { languages, levels, statuses, assess, filtered, summary, csv, number, percent, comparison } from "./metrics.mjs";

const $ = id => document.getElementById(id);
const session = location.pathname.startsWith("/nova-admin/");
const access = session ? "" : location.hash.slice(1);
let deadline = 0;
function lock() {
  document.body.replaceChildren();
  location.replace("./");
}
async function revalidate() {
  document.body.hidden = true;
  if (document.hidden) return;
  if (deadline && Date.now() >= deadline) return lock();
  try {
    await api("sources");
    if (!document.hidden) document.body.hidden = false;
  } catch {
    lock();
  }
}
if (session) {
  const channel = typeof BroadcastChannel === "function" ? new BroadcastChannel("nova-dq") : null;
  if (channel) channel.onmessage = lock;
  $("logout").hidden = false;
  $("logout").onclick = async () => {
    try {
      const response = await fetch("./logout", { method:"POST", redirect:"error" });
      if (!response.ok) throw new Error("Sign out failed");
      channel?.postMessage("logout");
      if (!channel) {
        try { localStorage.setItem("nova-dq-signout", String(Date.now())); } catch { /* Visibility check still applies. */ }
      }
      lock();
    } catch {
      message("Could not sign out. Check your connection and try again.");
    }
  };
  window.addEventListener("pagehide",()=>{document.body.hidden=true;});
  window.addEventListener("pageshow",e=>{if(e.persisted)lock();});
  document.addEventListener("visibilitychange",revalidate);
  // Only a logout notification, never a credential or report.
  if (!channel) window.addEventListener("storage",event=>{
    if (event.key === "nova-dq-signout") lock();
  });
}
const filters = ["lang","grade","challenge","skill"];
let source, rows = [], selected = [], page = 0, tab = "all", generation = 0;
let loadError = false;
const size = 20;

function element(tag, text, className) {
  const el = document.createElement(tag);
  if (text != null) el.textContent = text;
  if (className) el.className = className;
  return el;
}
function icon(name, alt = "") {
  const img = element("img");
  img.alt = alt;
  img.src = "./icons/" + name + ".svg";
  return img;
}
function message(text) {
  $("message").textContent = text;
  $("message").hidden = !text;
}
async function api(path) {
  const response = await fetch("./api/" + path, { headers: session ? {} : { "X-Report":access }, redirect:"error", cache:"no-store" });
  if (session && response.status === 401) lock();
  if (session && !deadline && response.ok) {
    const remaining = Math.max(0, Number(response.headers.get("X-Session-Remaining")));
    deadline = Date.now() + remaining;
    setTimeout(lock, remaining);
  }
  if (!response.ok) throw new Error("Report unavailable");
  return response.json();
}

function status(row) {
  const badge=element("span",row.gap?"Language gap":statuses[row.status],"badge");
  if (row.gap) badge.title=describeGap(row);
  return badge;
}
function describeGap(row) {
  return languages[row.lang]+" is "+row.gap.points+" percentage points below "+languages[row.gap.lang]+" on this question.";
}
function description(row) {
  return ["Grade " + row.grade, row.skill, levels[row.challenge]].join(" · ");
}
function rate(row) {
  const box = element("div", null, "rate");
  box.append(element("span", percent(row.correct,row.count)));
  if (row.count) {
    const meter = element("meter");
    meter.value = row.rate;
    meter.setAttribute("aria-hidden","true");
    box.append(meter);
  }
  return box;
}

function renderRow(row) {
  const tr = element("tr", null, row.status);
  const title = element("td");
  const button = element("button", row.prompt || row.item_id, "question");
  button.lang = row.lang === "unknown" ? "en" : row.lang;
  button.title = row.item_id + " · Revision " + row.revision + " · " + row.catalog.slice(0,8);
  title.append(button, element("div",description(row),"meta"));
  const correct = element("td", number(row.correct) + " / " + number(row.count));
  const success = element("td");
  const timed = element("td",number(row.timeouts));
  success.append(rate(row));
  correct.dataset.label = "Correct / total";
  success.dataset.label = "Success";
  timed.dataset.label = "Timeouts";
  const badge = element("td");
  badge.append(status(row));
  const more = element("td");
  more.append(icon("chevron-right"));
  tr.append(title,element("td",languages[row.lang]),correct,success,timed,badge,more);
  tr.addEventListener("click", async ()=>{
    button.focus({preventScroll:true});
    await inspect(row);
  });
  return tr;
}

function showPage() {
  const start = page * size;
  const segment = selected.slice(start,start + size);
  $("rows").replaceChildren(...segment.map(renderRow));
  $("prev").disabled = !page;
  $("next").disabled = start + size >= selected.length;
  $("export").disabled = !selected.length;
  $("page").textContent = selected.length ? number(start + 1) + " to " + number(start + segment.length) +
    " of " + number(selected.length) : "0 results";
}
function render() {
  page = 0;
  const results = filtered(rows,{ query:$("search").value, sort:$("sort").value,
    filters:Object.fromEntries(filters.map(key=>[key,$(key).value])) });
  for (const [key,val] of Object.entries(summary(results))) $(key).textContent = val;
  selected = tab === "all" ? results : results.filter(row => row.status === tab);
  for (const btn of $("tabs").children) btn.setAttribute("aria-pressed",String(btn.dataset.tab === tab));
  showPage();
  message(resultNotice());
}
function resultNotice() {
  if (loadError) return "Could not load results. Check the report server and refresh.";
  if (selected.length) return "";
  if (rows.length) return "No matching results.";
  if (source === "Local play") return "No local attempts yet. Play a question, then refresh this report.";
  return "No attempts in this period.";
}
function reset() {
  tab = "all";
  $("search").value = "";
  for (const f of [...filters,"sort"]) $(f).selectedIndex = 0;
}
async function reload() {
  const mine = ++generation;
  loadError = false;
  rows = [];
  render();
  $("asof").textContent = "Updating...";
  message("");
  for (const b of $("sources").children) b.setAttribute("aria-pressed",String(source === b.dataset.source));
  try {
    const data = await api("report?" + new URLSearchParams({ source, days:$("days").value }));
    if (mine !== generation) return;
    rows = assess(data);
    const label = {"Sample data":"Illustrative counts only","Local play":"This local session only",Live:"Live aggregate counts"};
    $("asof").textContent = label[source] + " · Updated " + new Date().toLocaleTimeString();
    render();
  } catch {
    if (mine !== generation) return;
    $("asof").textContent = "Report unavailable";
    loadError = true;
    render();
  }
}
function questionText(record, lang) {
  const text = record.locales[lang];
  const article = element("article");
  article.lang = lang;
  article.append(element("p",text.prompt));
  if (text.stimulus) article.append(element("pre",text.stimulus));
  const list = element("ol");
  for (const [id,value] of Object.entries(text.choices)) {
    const li = element("li", value);
    if (id === record.answerId) {
      li.className = "key";
      li.append(icon("check", {en:"Correct",fr:"Bonne réponse",es:"Respuesta correcta"}[lang]));
    }
    list.append(li);
  }
  article.append(list,element("strong",{en:"Explanation",fr:"Explication",es:"Explicación"}[lang]),element("p",text.explanation));
  return article;
}
function stats(row) {
  const box = element("div",null,"grade " + row.status);
  box.append(element("span",number(row.correct) + " correct"),element("span",number(row.incorrect) + " incorrect"),
    element("span",number(row.timeouts) + " timeouts"),status(row));
  return box;
}
async function inspect(row) {
  const panel = $("detail");
  const dialog = document.querySelector("dialog");
  const details = element("div");
  panel.replaceChildren(element("div",description(row),"meta"),element("p",row.item_id + " · Revision " + row.revision +
    " · " + row.catalog.slice(0,8),"meta"),details);
  details.append(stats(row));
  dialog.showModal();
  dialog.scrollTop = 0;
  if (!row.prompt) {
    if (row.gap) details.append(element("p",describeGap(row),"gap-note"));
    details.append(element("p","No matching text for this edition and language."));
    return;
  }
  try {
    const record = await api("item/" + encodeURIComponent(row.item_id));
    const tabs = element("div",null,"versions");
    const content = element("div");
    const variants = rows.filter(r=>r.catalog===row.catalog && r.item_id===row.item_id && r.revision===row.revision);
    function activate(lang) {
      const metrics = variants.find(r=>r.lang===lang);
      for (const btn of tabs.children) btn.setAttribute("aria-pressed",String(btn.dataset.lang===lang));
      const peers = comparison(rows,{...row,lang});
      content.replaceChildren(metrics ? stats(metrics) : element("p","No answers in this language.","grade"));
      if (metrics?.gap) content.append(element("p",describeGap(metrics),"gap-note"));
      if (peers) content.append(element("p","Other questions at this grade, skill, level and language: " +
        peers.rate + " across " + number(peers.count) + " answers.","meta"));
      content.append(questionText(record,lang));
    }
    for (const lang of Object.keys(languages).filter(key=>record.locales[key])) {
      const m = variants.find(r=>r.lang===lang);
      const button = element("button", languages[lang]);
      button.dataset.lang = lang;
      button.append(element("span",m ? percent(m.correct,m.count) + " · " + number(m.count) : "No data"));
      button.onclick = ()=>activate(lang);
      tabs.append(button);
    }
    details.replaceChildren(tabs,content);
    activate(row.lang);
  } catch {
    details.append(element("p","Question text unavailable."));
  }
}

function download() {
  const file = new Blob([csv(selected)],{type:"text/csv;charset=utf-8"});
  const link = element("a");
  link.href = URL.createObjectURL(file);
  link.download = "nova-" + source.toLowerCase().replaceAll(" ","-") + "-" + $("days").value + "d-" + new Date().toISOString().slice(0,10) + ".csv";
  link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),1000);
}
async function start() {
  const { names,game } = await api("sources");
  if (game) {
    $("game").href = game;
    $("game").hidden = false;
  }
  source = names[0];
  for (const name of names) {
    const button = element("button", name);
    button.dataset.source = name;
    button.onclick = async ()=>{source=name;reset();await reload();};
    $("sources").append(button);
  }
  const options = {lang:languages,challenge:levels,grade:Object.fromEntries([1,2,3,4,5].map(i=>[i,"Grade "+i])),
    skill:Object.fromEntries(["Analogies","Categories","Logic","Math","Nonverbal","Patterns","Spatial","Verbal"].map(s=>[s,s]))};
  for (const [key,choices] of Object.entries(options)) {
    for (const [value,label] of Object.entries(choices)) $(key).add(new Option(label,value));
    $(key).onchange = render;
  }
  for (const b of $("tabs").children) b.onclick = ()=>{tab=b.dataset.tab; render();};
  $("prev").onclick = ()=>{page--;showPage(); $("tabs").scrollIntoView();};
  $("next").onclick = ()=>{page++;showPage(); $("tabs").scrollIntoView();};
  $("close").onclick = ()=>document.querySelector("dialog").close();
  $("search").oninput = render;
  $("sort").onchange = render;
  $("refresh").onclick = $("days").onchange = reload;
  $("export").onclick = download;
  $("reset").onclick = event=>{event.preventDefault(); reset(); render();};
  await reload();
}
try {
  await start();
} catch {
  $("asof").textContent = "Report locked";
  message(session ? "Refresh to reconnect." : "Open the current link from the local report server.");
}
