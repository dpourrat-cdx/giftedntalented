import { avatars, defaultPlayer, maxPlayers, players, removePlayer, selectPlayer, updatePlayer } from "../core/players.js";
import { button, el, icon, image } from "./dom.js";
import { openDialog } from "./books.js";
import { strings } from "../core/locale.js";

const plain=text=>text.normalize("NFD").replaceAll(/\p{M}/gu,"").toLowerCase();

export function playerLabel(p,language){
  if(p.nickname)return p.nickname;
  const roster=players();
  const number=roster.find(item=>item.id===p.id)?.number??p.number??1;
  const t=strings(language).players;
  const label=t.player(number);
  // A nickname kept from before this language existed may read the same.
  const taken=roster.some(other=>other.id!==p.id && other.nickname && plain(other.nickname)===plain(label));
  return taken?t.playerAlternate(number):label;
}
export const portrait=avatar=>image("worlds/"+avatar+"/images/welcome.webp","","portrait");

function choiceList(current,worlds,t){
  const group=el("fieldset","portraits",el("legend","",t.players.picture));
  for(const avatar of avatars){
    const radio=el("input");
    radio.type="radio";
    radio.name="avatar";
    radio.checked=avatar===current;
    radio.value=avatar;
    const label=worlds.find(w=>w.id===avatar)?.title;
    group.append(el("label","",radio,portrait(avatar),icon("check"),el("span","sr",label)));
  }
  return group;
}

function removeControl(editor,player,language,cancel,select){
  const t=strings(language);
  return button("remove-player",()=>{
    const undo=button("secondary",cancel,t.cancel);
    const message=el("p","profile-error");
    message.setAttribute("role","alert");
    const remove=button("remove-player confirm-remove",()=>{
      if(removePlayer(player.id))select(players()[0]);
      else message.textContent=t.players.removeFailed;
    },icon("trash"),t.players.removeButton);
    editor.replaceChildren(el("p","",playerLabel(player,language)+" : "+t.players.removeConfirm),message,el("div","actions",undo,remove));
    undo.focus();
  },icon("trash"),t.players.remove);
}

export function profileEditor(player,worlds,language,cancel,select,{first=false,standalone=false}={}){
  const t=strings(language);
  const all=players();
  const pick=player?.avatar??avatars.find(a=>!all.some(p=>p.avatar===a));
  const group=choiceList(pick,worlds,t);
  const field=el("input","nickname");
  field.type="text";
  field.id="nickname";
  field.maxLength=16;
  field.autocomplete="off";
  field.spellcheck=false;
  field.value=player?.nickname??"";
  const caption=el("label","",t.players.nickname);
  caption.htmlFor=field.id;
  const message=el("p","profile-error");
  message.setAttribute("role","alert");
  const submit=button("primary save-player",()=>{
    const avatar=group.querySelector(":checked")?.value;
    if(first && player && avatar===player.avatar && field.value.trim()===player.nickname){
      select(player);
      return;
    }
    try{
      select(updatePlayer({id:player?.id,avatar,nickname:field.value}));
    }catch(e){
      if(e.message==="duplicate"){
        message.textContent=t.players.duplicate;
      }else if(e.message==="nickname"){
        message.textContent=t.players.invalid;
        field.focus();
      }else{
        message.textContent=t.players.saveFailed;
      }
    }
  },icon(first?"arrow-right":"check"),first?t.explorer.explore:t.players.save);
  field.addEventListener("keydown",e=>{
    if(e.key==="Enter" && !e.isComposing){e.preventDefault();submit.click();}
  });
  const controls=el("div","actions",button("secondary",cancel,standalone?t.back:t.cancel),submit);
  const editor=el("div","profile-editor",group,caption,field,first&&el("small","name-tip",t.explorer.privacy),message,controls);
  if(!standalone && player && player.id!==defaultPlayer.id)editor.append(removeControl(editor,player,language,cancel,select));
  return editor;
}

function openPlayers(current,worlds,language,switched){
  const t=strings(language);
  const body=el("div","player-sheet");
  const title=t.players.whoIsPlaying;
  const dialog=document.querySelector("dialog");
  const select=player=>{
    if(!selectPlayer(player.id)){
      const error=el("p","profile-error",t.players.unavailable);
      error.setAttribute("role","alert");
      body.append(error);
      return;
    }
    dialog.close();
    switched(player);
  };
  const edit=player=>{
    dialog.querySelector("h2").textContent=player?t.players.edit:t.players.add;
    body.replaceChildren(profileEditor(player,worlds,language,()=>list(true),select));
    dialog.scrollTop=0;
    body.querySelector("input:checked").focus({preventScroll:true});
  };
  function list(focus=false){
    const roster=players();
    const entries=el("div","player-options");
    for(const player of roster){
      const name=playerLabel(player,language);
      const active=player.id===current.id;
      const pick=button("pick-player",()=>select(player),portrait(player.avatar),el("span","",name),active&&icon("circle-check"));
      if(active)pick.setAttribute("aria-current","true");
      const pencil=button("edit-player",()=>edit(player),icon("pencil"));
      pencil.title=t.players.editName(name);
      pencil.setAttribute("aria-label",pencil.title);
      entries.append(el("div","player-line",pick,pencil));
    }
    const add=roster.length<maxPlayers && button("secondary new-player",()=>edit(null),
      icon("user-round-plus"),t.players.addButton);
    body.replaceChildren(entries);
    if(add)body.append(add);
    body.append(el("p","warning",t.players.shared));
    if(focus){
      dialog.querySelector("h2").textContent=title;
      body.querySelector("[aria-current]")?.focus();
    }
  }
  list();
  openDialog(title,body,null,t.back,language);
}

export function playerButton(player,worlds,language,switched,picture=portrait(player.avatar)){
  const name=playerLabel(player,language);
  const btn=button("pill player-switch",()=>openPlayers(player,worlds,language,switched),picture,
    el("span","",name),icon("chevron-right"));
  btn.title=strings(language).players.switchTo(name);
  btn.setAttribute("aria-label",btn.title);
  btn.setAttribute("aria-haspopup","dialog");
  return btn;
}
