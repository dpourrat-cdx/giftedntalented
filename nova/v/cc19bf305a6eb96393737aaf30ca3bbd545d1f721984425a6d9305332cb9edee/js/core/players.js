import { gradeByWorld, passesAdventure, starLevels } from "./catalog.js";
import { learningStore } from "./learning.js";
import { explorerStore } from "./explorer.js";
import * as progress from "./progress.js";

// The first player keeps the original keys. Siblings have disjoint namespaces.
// Only a selection made here changes the current tab; another tab may be mid-run.
const directory="nova-quest:profile:v2:";
const lastKey="nova-quest:active:v2";
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
export const maxPlayers=6;
export const avatars=Object.freeze(["space-mission","enchanted-forest","pirate-treasure",
  "dragon-academy","time-machine","egyptian-pyramid","underwater-kingdom","cyber-city",
  "dinosaur-island","lost-civilization","fold-mountain","snow-globe-express"]);
export const defaultPlayer=Object.freeze({id:"guest",nickname:"",avatar:avatars[0],created:0,number:1});

const validId=id=>typeof id==="string" && (id===defaultPlayer.id||uuid.test(id));
function scopeOf(id){
  if(!validId(id))throw new Error("Invalid player");
  return id===defaultPlayer.id?"":"nova-quest:player:v2:"+id+":";
}

function normalize(name){
  if(typeof name!=="string")throw new Error("nickname");
  const nickname=name.normalize("NFC").trim().replaceAll(/ +/g," ");
  if(nickname.length>16 || (nickname && !/^\p{L}[\p{L}\p{M} '’-]*(?: [1-9])?$/u.test(nickname)))throw new Error("nickname");
  return nickname;
}

function read(id){
  if(!validId(id))return null;
  try{
    const data=JSON.parse(localStorage.getItem(directory+id));
    if(data?.id===id && avatars.includes(data.avatar) && Number.isSafeInteger(data.created) && data.created>=0){
      const validNumber=Number.isInteger(data.number)&&data.number>1&&data.number<=maxPlayers;
      let number=validNumber?data.number:null;
      if(id===defaultPlayer.id)number=1;
      return {id,avatar:data.avatar,nickname:normalize(data.nickname),created:data.created,number};
    }
  }catch{ /* An invalid profile never becomes a storage namespace. */ }
  return id===defaultPlayer.id?defaultPlayer:null;
}

function freeNumber(used){
  let number=2;
  while(used.has(number))number++;
  return number;
}

export function players(){
  const first=read(defaultPlayer.id);
  try{
    const others=Object.keys(localStorage).filter(k=>k.startsWith(directory))
      .map(k=>k.slice(directory.length)).filter(id=>uuid.test(id)).map(read).filter(Boolean)
      .sort((a,b)=>a.created-b.created||a.id.localeCompare(b.id));
    // Older profiles had no persistent number. Resolve those and concurrent
    // assignments in creation order without rewriting another tab's selection.
    const used=new Set();
    for(const p of others){
      if(!p.number || used.has(p.number))p.number=freeNumber(used);
      used.add(p.number);
    }
    return [first,...others];
  }catch{return [first];}
}

export function activePlayer(){
  try{return read(localStorage.getItem(lastKey))??read(defaultPlayer.id);}
  catch{return defaultPlayer;}
}

export function selectPlayer(id){
  if(!read(id))return false;
  try{localStorage.setItem(lastKey,id);return true;}
  catch{return false;}
}

export function updatePlayer({id,nickname,avatar}){
  const list=players();
  const existing=list.find(p=>p.id===id);
  if(!avatars.includes(avatar) || (id!==undefined && !existing))throw new Error("Invalid player");
  if(!existing && list.length>=maxPlayers)throw new Error("limit");
  const player={id:existing?.id??crypto.randomUUID(),nickname:normalize(nickname),avatar,
    number:existing?.number??freeNumber(new Set(list.map(p=>p.number))),created:existing?.created??Date.now()};
  const reserved=player.nickname.normalize("NFD").replaceAll(/\p{M}/gu,"");
  // A new or changed nickname cannot take any language's default label ("Player 2",
  // "Joueur 2", "Jugador 2"). One saved before its language existed is kept as it
  // is; the other player's default label then takes a distinct form (playerLabel).
  const renamed=player.nickname!==existing?.nickname;
  if(renamed && /^(player|joueur|jugador|jugadora) [1-6]$/i.test(reserved))throw new Error("duplicate");
  if(list.some(p=>p.id!==id && (player.nickname ? p.nickname.localeCompare(player.nickname,undefined,{sensitivity:"base"})===0 :
      !p.nickname && p.avatar===avatar)))throw new Error("duplicate");
  localStorage.setItem(directory+player.id,JSON.stringify(player));
  return player;
}

export function removePlayer(id){
  if(!uuid.test(id)||!read(id))return false;
  try{
    const prefix=scopeOf(id);
    if(localStorage.getItem(lastKey)===id)localStorage.removeItem(lastKey);
    localStorage.removeItem(directory+id);
    for(const key of Object.keys(localStorage))if(key.startsWith(prefix))localStorage.removeItem(key);
    return true;
  }catch{return false;}
}

export const profileChanged=key=>key===null||key.startsWith(directory);
export function playerStore(id){
  const scope=scopeOf(id);
  const exists=()=>Boolean(read(id));
  const bookKey=world=>{
    if(!Object.hasOwn(gradeByWorld,world))throw new Error("Unknown world");
    return scope+"nova-quest:reader:v1:"+world;
  };
  // A separate mark per level keeps replays monotonic even in tabs without
  // Web Locks. Like books, marks survive a score reset but not profile removal.
  const starKey=(world,level)=>scope+"nova-quest:stars:v1:"+world+":"+level;
  const tabStars=new Map();
  function stars(world){
    const here=tabStars.get(world)??0;
    try{
      const best=starLevels.findLastIndex(level=>localStorage.getItem(starKey(world,level))==="1");
      return Math.max(here,best+1);
    }catch{return here;}
  }
  // An incomplete timed game can score well but never earns a badge.
  function awardStars(run,tabOnly){
    const {worldId,challenge}=run;
    const count=starLevels.indexOf(challenge)+1;
    if(run.earned!==true || run.mode!=="full" || run.state!=="ending" || !count ||
        !passesAdventure({total:run.total??run.questions?.length,answered:run.answers.length,
          correct:run.answers.filter(a=>a.correct).length}) ||
        gradeByWorld[worldId]!==run.grade || !exists())return;
    if(!tabOnly){
      try{localStorage.setItem(starKey(worldId,challenge),"1");return;}
      catch{ /* Keep the award in this tab without interrupting the ending. */ }
    }
    tabStars.set(worldId,Math.max(count,tabStars.get(worldId)??0));
  }
  const {note,clearHistory,...learning}=learningStore(scope,exists);
  function stampCount(){
    if(!exists())return 0;
    let count=0;
    for(const world of Object.keys(gradeByWorld)){
      if(tabStars.has(world)){count++;continue;}
      try{
        const saved=localStorage.getItem(bookKey(world));
        if(saved==="1"||/^finale-[1-5]$/.test(saved))count++;
      }catch{ /* Only tab awards are available without storage. */ }
    }
    return count;
  }
  const explorer=explorerStore(scope,exists,stampCount);
  // Credit existing validated history as well as new results. Free starter items are not awards.
  explorer.credit(learning.history());
  return {
    id,bookKey,stars,awardStars,exists,explorer,...learning,
    savedGames:config=>progress.savedGames(config,scope),
    saveVersion:setup=>progress.saveVersion(setup,scope),
    canPersist:progress.canPersist,
    forgetGames:()=>progress.forgetGames(scope) && clearHistory() && explorer.clearVisits(),
    checkpointConflict:game=>exists()?progress.checkpointConflict(game,scope):"removed",
    saveRun(config,run,expected){
      if(!exists())return null;
      // US16: the history row (deduplicated by run ID) is written before the
      // score that commits a completion, so a crash in between replays it once.
      const finished=run.state==="ending" || run.state==="results";
      if(finished && progress.checkpointConflict(expected,scope)===null)note(run,false);
      const saved=progress.saveRun(config,run,expected,scope);
      if(saved && finished){
        const entry=learning.history().find(row=>row.id===run.id);
        if(entry)explorer.credit([entry]);
        else explorer.creditScore(run,saved);
      }
      // Count new answers after a weekly boundary, not a reopened feedback screen.
      if(saved && run.mode==="full" && run.state==="feedback" &&
        run.answers.length>(expected?.pending?.picks.length??0))explorer.visit(run.worldId);
      if(saved && !finished)note(run,run.receipt ? expected===undefined : expected===undefined||expected?.digest!==config.digest);
      return saved;
    },
  };
}
