import { symbols } from "./lucide.js";

const base = new URL("../../", import.meta.url);
export const asset = path => new URL(path,base).href;

export function el(tag, className, ...children) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.append(...children.filter(c=>c !== null && c !== undefined && c !== false));
  return node;
}

export function icon(name) {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns,"svg");
  svg.setAttribute("aria-hidden","true");
  svg.setAttribute("class","icon");
  svg.setAttribute("viewBox","0 0 24 24");
  for (const [tag, attributes] of symbols[name]) {
    const node=document.createElementNS(ns,tag);
    for (const [key,value] of Object.entries(attributes)) node.setAttribute(key,value);
    svg.append(node);
  }
  return svg;
}

export function timeLabel(ms) {
  const seconds=Math.ceil(ms/1000);
  return Math.floor(seconds/60)+":"+String(seconds%60).padStart(2,"0");
}

export function starRow(count,t){
  const row=el("span","story-stars");
  const max=Object.keys(t.levels).length;
  if(count){
    row.setAttribute("role","img");
    row.setAttribute("aria-label",t.report.starCount(count,max));
  }
  for(let i=0;i<max;i++){
    const star=icon("star");
    if(i<count)star.classList.add("filled");
    row.append(star);
  }
  return row;
}

export function image(src, alt="", className="") {
  const node = el("img",className);
  node.src = asset(src);
  node.alt = alt;
  node.addEventListener("error",()=>{node.hidden=true;},{once:true});
  return node;
}

export function guide(world,pose) {
  const img=image("worlds/"+world.id+"/images/"+pose+".webp","","guide");
  img.width=img.height=88;
  return img;
}

export function button(className, action, ...children) {
  const node = el("button",className,...children);
  node.type = "button";
  node.addEventListener("click",()=>{ if (node.isConnected) action(node); });
  return node;
}

export function tool(name, label, action) {
  const node = button("tool",action,icon(name));
  node.title = label;
  node.setAttribute("aria-label",label);
  return node;
}

export function title(text) {
  const node=el("h1","",text);
  node.tabIndex = -1;
  return node;
}

export async function readJson(path,signal) {
  const url=path instanceof URL ? path : asset(path);
  const res=await fetch(url,{signal,cache:"no-store"});
  if (!res.ok) throw new Error("Asset unavailable");
  return res.json();
}
