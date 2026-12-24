import { gradeByWorld, skills } from "./catalog.js";
import { dayStamp, missionComplete } from "./learning.js";

export const scarves=["none","ocean","sunset","forest","rainbow","checkers"];
export const skies=["islands","winter","reef","space"];
export const treasures=["crown","emerald","ruby","violet","rose","midnight","ice"];
const pins=new Set(["compass","snowflake"]);
export const gradePins=["dino","shell","rocket","dragon","watch"];
export const starterGear=["none",...pins,"star",...gradePins];

export function weekStart(date){
  const monday=new Date(date);
  monday.setDate(date.getDate()-(date.getDay()+6)%7);
  return dayStamp(monday);
}

export function coachFor(rows){
  const attempts=skills.filter(k=>rows[k]?.answered>0);
  const rate=k=>rows[k].correct/rows[k].answered;
  attempts.sort((a,b)=>rate(a)-rate(b));
  return {practice:attempts.find(k=>rate(k)<1),strength:attempts.findLast(k=>rate(k)>=.8)};
}

// Cosmetics have their own namespace. They never imply a score, a star, or access to a book.
export function explorerStore(scope,exists){
  const prefix=scope+"nova-quest:explorer:v1:";
  const temporary=new Map();
  const trip=new Set();

  function read(key){
    if(!exists())return null;
    if(temporary.has(key))return temporary.get(key);
    try{return JSON.parse(localStorage.getItem(prefix+key));}catch{return null;}
  }
  function write(key,value){
    if(!exists())return false;
    try{
      localStorage.setItem(prefix+key,JSON.stringify(value));
      temporary.delete(key);
      return true;
    }catch{
      temporary.set(key,value);
      return false;
    }
  }
  function chest(){
    const record=read("chest");
    if(!/^\d{4}-\d{2}-\d{2}$/.test(record?.day)||!Number.isInteger(record?.count)||record.count<1)return null;
    return record;
  }
  function allowedGear(){
    return [...starterGear,...treasures.slice(0,chest()?.count??0)];
  }
  function look(){
    const raw=read("look");
    return {
      started:raw?.started===true,
      pin:pins.has(raw?.pin)?raw.pin:"compass",
      scarf:scarves.includes(raw?.scarf)?raw.scarf:"none",
      gear:allowedGear().includes(raw?.gear)?raw.gear:"none",
      sky:skies.includes(raw?.sky) && (raw.sky!=="space" || read("space")===true)?raw.sky:"islands",
    };
  }
  function welcome(winter){
    const current=look();
    if(current.started)return true;
    return write("look",{...current,started:true,sky:winter?"winter":"islands",pin:winter?"snowflake":"compass"});
  }
  function setLook({scarf,gear,sky}){
    if(!scarves.includes(scarf)||!allowedGear().includes(gear)||!skies.includes(sky)||
      (sky==="space" && read("space")!==true))return false;
    return write("look",{...look(),started:true,sky,scarf,gear});
  }
  function weekRecord(monday){
    const row=read("week");
    if(typeof row?.monday==="string" && row.monday<monday)removeWeek();
    return row?.monday===monday ? row : null;
  }
  function visited(date){
    const row=weekRecord(weekStart(date));
    if(!Array.isArray(row?.worlds))return [];
    return [...new Set(row.worlds.filter(id=>typeof id==="string" && Object.hasOwn(gradeByWorld,id)))];
  }
  function visit(world,date=new Date()){
    if(!Object.hasOwn(gradeByWorld,world)||!exists())return;
    trip.add(world);
    if(trip.size===2 && !read("secret"))write("secret",true);
    const worlds=visited(date);
    if(worlds.includes(world))return;
    worlds.push(world);
    write("week",{monday:weekStart(date),worlds});
    if(worlds.length>=3 && !read("space"))write("space",true);
  }
  function status(history,date=new Date()){
    const day=dayStamp(date),record=chest();
    const claimed=record?.day===day;
    const ready=!claimed && history.some(row=>row.day===day && missionComplete(row));
    return {claimed,ready,unlocked:treasures.slice(0,record?.count??0),
      reward:claimed?treasures[(record.count-1)%treasures.length]:null,
      visits:visited(date).length,space:read("space")===true,secret:read("secret")===true};
  }
  function claim(history,date=new Date()){
    if(!exists() || !status(history,date).ready)return null;
    const count=(chest()?.count??0)+1;
    write("chest",{day:dayStamp(date),count});
    return treasures[(count-1)%treasures.length];
  }
  function removeWeek(){
    temporary.delete("week");
    try{localStorage.removeItem(prefix+"week");return true;}catch{return false;}
  }
  function clearVisits(){
    trip.clear();
    return removeWeek();
  }
  // Retire last week's IDs on return, even if the player never opens Missions.
  weekRecord(weekStart(new Date()));
  return {look,welcome,setLook,status,claim,visit,clearVisits,
    temporary:()=>temporary.size>0,changed:key=>key===null||key.startsWith(prefix)};
}
