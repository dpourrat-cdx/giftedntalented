import { gradeByWorld, skills } from "./catalog.js";
import { dayStamp, missionComplete } from "./learning.js";

export const scarves=["none","ocean","sunset","forest","rainbow","checkers"];
export const skies=["reef","prairie","glacier","space"];
export const treasures=["crown","emerald","ruby","violet","rose","midnight","ice"];
export const gradePins=["dino","shell","rocket","dragon","watch"];
export const gear=["none","compass","snowflake","star",...gradePins,...treasures];
export const roundPrizes=["ocean","snowflake","sunset","dino","reef","forest","shell",
  "rainbow","rocket","prairie","checkers","dragon","glacier","watch"];
export const itemCount=roundPrizes.length+treasures.length+3;
export function itemSlot(item){
  if(skies.includes(item))return "sky";
  return scarves.includes(item)?"scarf":"gear";
}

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
export function explorerStore(scope,exists,stampCount){
  const prefix=scope+"nova-quest:explorer:v1:";
  const temporary=new Map();
  const trip=new Set();
  let qualifyingDay;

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
    if(!/^\d{4}-\d{2}-\d{2}$/.test(record?.day)||!Number.isSafeInteger(record?.count)||record.count<1)return null;
    return record;
  }
  // Keep at most fourteen run IDs so a restored result or a second tab cannot pay twice.
  // A score reset drops these IDs, not the items already earned.
  function validId(id){
    return typeof id==="string" && id.length>0 && id.length<=64;
  }
  function rounds(){
    const record=read("rounds");
    if(!Number.isInteger(record?.count)||record.count<0||record.count>roundPrizes.length||
        !Array.isArray(record.ids)||record.ids.length>record.count||
        !record.ids.every(validId)||new Set(record.ids).size!==record.ids.length)return {count:0,ids:[]};
    return record;
  }
  function credit(history){
    if(!exists())return;
    const record=rounds();
    if(record.count===roundPrizes.length)return;
    const before=record.count;
    for(const row of history.slice().reverse()){
      if(!validId(row.id)||!missionComplete(row)||record.ids.includes(row.id))continue;
      record.ids.push(row.id);
      if(++record.count===roundPrizes.length)break;
    }
    if(before!==record.count)write("rounds",record);
  }
  function roundPrize(id){
    const {count,ids}=rounds();
    const index=ids.indexOf(id);
    return index<0?undefined:roundPrizes[count-ids.length+index];
  }
  // If optional report storage is full, a committed score still earns a
  // play reward and makes today's chest available in this visit.
  function creditScore(run,score){
    const row={id:run.id,mode:run.mode,total:score.lastTotal,correct:score.last,
      answered:run.totals?.answered??run.answers.length};
    if(!missionComplete(row))return;
    qualifyingDay=dayStamp();
    credit([row]);
  }
  function earned(withStamps=true){
    const count=rounds().count;
    const unlocked=treasures.slice(0,chest()?.count??0);
    const owned=roundPrizes.slice(0,count).concat(unlocked);
    const space=read("space")===true,secret=read("secret")===true;
    const stamps=withStamps?stampCount():0;
    if(space)owned.push("space");
    if(secret)owned.push("compass");
    if(stamps>=5)owned.push("star");
    return {owned,unlocked,space,secret,stamps,count};
  }
  function homeSky(raw=read("look")){
    if(raw?.sky==="islands"||raw?.sky==="winter")return raw.sky;
    return raw?.pin==="snowflake"?"winter":"islands";
  }
  function look(){
    const raw=read("look");
    const home=homeSky(raw);
    // The header draws often. Only the Star pin needs a scan of all the books.
    const {owned}=earned(raw?.gear==="star");
    return {
      started:raw?.started===true,
      pin:home==="winter"?"snowflake":"compass",
      scarf:scarves.includes(raw?.scarf)&&owned.includes(raw.scarf)?raw.scarf:"none",
      gear:gear.includes(raw?.gear)&&owned.includes(raw.gear)?raw.gear:"none",
      sky:skies.includes(raw?.sky)&&owned.includes(raw.sky)?raw.sky:home,
    };
  }
  function welcome(winter){
    const current=look();
    if(current.started)return true;
    return write("look",{...current,started:true,sky:winter?"winter":"islands",pin:winter?"snowflake":"compass"});
  }
  function setLook({scarf,gear:badge,sky}){
    const {owned}=earned();
    if(!scarves.includes(scarf)||!gear.includes(badge)||
        ![scarf,badge].every(item=>item==="none"||owned.includes(item))||
        (sky!==homeSky()&&(!skies.includes(sky)||!owned.includes(sky))))return false;
    return write("look",{...look(),started:true,sky,scarf,gear:badge});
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
    const ready=!claimed && (qualifyingDay===day || history.some(row=>row.day===day && missionComplete(row)));
    return {claimed,ready,...earned(),
      reward:claimed?treasures[(record.count-1)%treasures.length]:null,
      visits:visited(date).length,trip:trip.size};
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
    qualifyingDay=undefined;
    const {count,ids}=rounds();
    if(ids.length && !write("rounds",{count,ids:[]}))return false;
    return removeWeek();
  }
  // Retire last week's IDs on return, even if the player never opens Missions.
  weekRecord(weekStart(new Date()));
  return {look,homeSky,welcome,setLook,status,claim,visit,clearVisits,credit,creditScore,roundPrize,
    temporary:()=>temporary.size>0,changed:key=>key===null||key.startsWith(prefix)};
}
