import { avatars, defaultPlayer, maxPlayers, players, removePlayer, selectPlayer, updatePlayer } from "../core/players.js";
import { button, el, icon, image } from "./dom.js";
import { openDialog } from "./books.js";

export function playerLabel(p,fr){
  if(p.nickname)return p.nickname;
  const number=players().find(item=>item.id===p.id)?.number??p.number;
  return (fr?"Joueur ":"Player ")+(number??1);
}
export const portrait=avatar=>image("worlds/"+avatar+"/images/welcome.webp","","portrait");

function choiceList(current,worlds,fr){
  const group=el("fieldset","portraits",el("legend","",fr?"Ton portrait":"Your picture"));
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

function removeControl(editor,player,fr,cancel,select){
  const label=fr?"Supprimer le profil":"Remove player";
  return button("remove-player",()=>{
    const prompt=fr?"Supprimer ce profil, ses scores, ses parties et ses livres débloqués de ce navigateur ?":
      "Remove this player, their scores, games and unlocked books from this browser?";
    const undo=button("secondary",cancel,fr?"Annuler":"Cancel");
    const message=el("p","profile-error");
    message.setAttribute("role","alert");
    const remove=button("remove-player confirm-remove",()=>{
      if(removePlayer(player.id))select(players()[0]);
      else message.textContent=fr?"Impossible de supprimer ce profil.":"Could not remove this player.";
    },icon("trash"),fr?"Supprimer":"Remove");
    editor.replaceChildren(el("p","",playerLabel(player,fr)+" : "+prompt),message,el("div","actions",undo,remove));
    undo.focus();
  },icon("trash"),label);
}

function profileEditor(player,worlds,fr,cancel,select){
  const all=players();
  const pick=player?.avatar??avatars.find(a=>!all.some(p=>p.avatar===a));
  const group=choiceList(pick,worlds,fr);
  const field=el("input","nickname");
  field.type="text";
  field.id="nickname";
  field.maxLength=16;
  field.autocomplete="off";
  field.spellcheck=false;
  field.value=player?.nickname??"";
  const caption=el("label","",fr?"Pseudo (facultatif)":"Nickname (optional)");
  caption.htmlFor=field.id;
  const message=el("p","profile-error");
  message.setAttribute("role","alert");
  const submit=button("primary save-player",()=>{
    const avatar=group.querySelector(":checked")?.value;
    try{
      select(updatePlayer({id:player?.id,avatar,nickname:field.value}));
    }catch(e){
      if(e.message==="duplicate"){
        message.textContent=fr?"Choisis un autre pseudo ou, si tu n’en mets pas, un autre portrait.":"Choose a different nickname or, if you leave it blank, another picture.";
      }else if(e.message==="nickname"){
        message.textContent=fr?"Choisis un pseudo de 16 lettres maximum, sans coordonnées.":"Choose up to 16 letters, without contact details.";
        field.focus();
      }else{
        message.textContent=fr?"Impossible d’enregistrer le profil dans ce navigateur.":"Could not save the player in this browser.";
      }
    }
  },icon("check"),fr?"Enregistrer":"Save player");
  field.addEventListener("keydown",e=>{
    if(e.key==="Enter" && !e.isComposing){e.preventDefault();submit.click();}
  });
  const controls=el("div","actions",button("secondary",cancel,fr?"Annuler":"Cancel"),submit);
  const editor=el("div","profile-editor",group,caption,field,message,controls);
  if(player && player.id!==defaultPlayer.id)editor.append(removeControl(editor,player,fr,cancel,select));
  return editor;
}

function openPlayers(current,worlds,language,switched){
  const fr=language==="fr";
  const body=el("div","player-sheet");
  const title=fr?"Qui joue ?":"Who’s playing?";
  const dialog=document.querySelector("dialog");
  const select=player=>{
    if(!selectPlayer(player.id)){
      const error=el("p","profile-error",fr?"Profil indisponible.":"Player unavailable.");
      error.setAttribute("role","alert");
      body.append(error);
      return;
    }
    dialog.close();
    switched(player);
  };
  const edit=player=>{
    const heading=fr?"Modifier le profil":"Edit player";
    dialog.querySelector("h2").textContent=player?heading:(fr?"Nouveau profil":"New player");
    body.replaceChildren(profileEditor(player,worlds,fr,()=>list(true),select));
    dialog.scrollTop=0;
    body.querySelector("input:checked").focus({preventScroll:true});
  };
  function list(focus=false){
    const roster=players();
    const entries=el("div","player-options");
    for(const player of roster){
      const name=playerLabel(player,fr);
      const active=player.id===current.id;
      const pick=button("pick-player",()=>select(player),portrait(player.avatar),el("span","",name),active&&icon("circle-check"));
      if(active)pick.setAttribute("aria-current","true");
      const pencil=button("edit-player",()=>edit(player),icon("pencil"));
      pencil.title=(fr?"Modifier le profil de ":"Edit ")+name;
      pencil.setAttribute("aria-label",pencil.title);
      entries.append(el("div","player-line",pick,pencil));
    }
    const add=roster.length<maxPlayers && button("secondary new-player",()=>edit(null),
      icon("user-round-plus"),fr?"Ajouter un profil":"Add player");
    body.replaceChildren(entries);
    if(add)body.append(add);
    body.append(el("p","warning",fr?"Les profils sont partagés sur ce navigateur, sans compte ni mot de passe.":
      "Players are shared in this browser. No account or password."));
    if(focus){
      dialog.querySelector("h2").textContent=title;
      body.querySelector("[aria-current]")?.focus();
    }
  }
  list();
  openDialog(title,body,null,fr?"Retour":"Back",language);
}

export function playerButton(player,worlds,language,switched){
  const fr=language==="fr";
  const name=playerLabel(player,fr);
  const btn=button("pill player-switch",()=>openPlayers(player,worlds,language,switched),portrait(player.avatar),
    el("span","",name),icon("chevron-right"));
  btn.title=(fr?"Changer de profil : ":"Switch player: ")+name;
  btn.setAttribute("aria-label",btn.title);
  btn.setAttribute("aria-haspopup","dialog");
  return btn;
}
