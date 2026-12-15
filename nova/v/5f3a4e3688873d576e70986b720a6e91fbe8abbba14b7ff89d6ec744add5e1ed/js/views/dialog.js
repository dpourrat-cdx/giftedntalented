import { button, el, icon } from "./dom.js";
import { openDialog as showDialog } from "./books.js";

export function openDialog(heading,body,done,label="Back to adventure",language="en"){
  return showDialog(heading,body,done,label,language);
}

// This is a shortcut to public books, not an account or authorization service.
// Only a high-entropy code's fingerprint ships; the typed code never leaves this view.
function readingAccess({hash,open},fr) {
  const input=el("input");
  input.type="password";
  input.autocomplete="off";
  input.maxLength=100;
  input.autocapitalize="none";
  input.spellcheck=false;
  input.id="reading-code";
  const label=el("label","",fr?"Code de lecture":"Reading code");
  label.htmlFor=input.id;
  const status=el("span","reading-status");
  status.id="reading-status";
  status.setAttribute("role","status");
  input.setAttribute("aria-describedby",status.id);
  const unlock=button("secondary",async btn=>{
    const dialog=input.closest("dialog");
    const code=input.value.trim();
    input.value="";
    btn.disabled=true;
    status.textContent="";
    input.removeAttribute("aria-invalid");
    try{
      const bytes=new TextEncoder().encode("nova-story-only:v1:"+code);
      const result=await crypto.subtle.digest("SHA-256",bytes);
      if(!dialog?.open || !input.isConnected)return;
      const hex=Array.from(new Uint8Array(result),n=>n.toString(16).padStart(2,"0")).join("");
      if(code && hex===hash){
        dialog.close();
        open();
        return;
      }
      input.setAttribute("aria-invalid","true");
      status.textContent=fr?"Ce code est incorrect. Réessayez.":"That code didn’t match. Try again.";
    }catch{
      status.textContent=fr?"Lecture indisponible. Réessayez.":"Reading is unavailable. Try again.";
    }finally{
      btn.disabled=false;
    }
    input.focus();
  },icon("book-open"),fr?"Lire les 25 livres":"Read all 25 books");
  input.addEventListener("keydown",event=>{
    if(event.key==="Enter" && !event.isComposing){event.preventDefault();unlock.click();}
  });
  return el("div","reading-access",label,
    el("p","",fr?"Ouvre les livres dans cet onglet, sans modifier la progression.":"Opens the books in this tab without changing game progress."),
    input,status,unlock);
}

const information={
  fr:{
    pace:{preview:"Dans cet aperçu privé, les 25 aventures et leurs livres sont accessibles dès le départ.",
      normal:"L’entraînement comprend huit questions sans histoire. L’aventure complète propose huit questions par chapitre et un chronomètre facultatif de 32 minutes. Le score détermine laquelle des cinq fins sera proposée. Terminer les huit chapitres débloque la lecture du livre, quelle que soit la difficulté. Les deux premières aventures se jouent dans l’ordre de votre choix. Les suivantes se débloquent une à une.",
      alternate:"Cet aperçu de lecture ne contient ni questions ni résultats."},
    privacy:{preview:"Les fins obtenues pendant le test sont oubliées à la fermeture ou à l’actualisation de cet onglet.",
      normal:"Les personnes qui utilisent le même profil de navigateur ont accès aux mêmes livres débloqués et à la dernière fin obtenue pour chacun. Effacer les données du site supprime cette progression.",
      alternate:"Le navigateur ne peut pas enregistrer la progression. Si vous actualisez la page ou fermez cet onglet, les livres risquent de se verrouiller à nouveau."},
  },
  en:{
    pace:{preview:"All 25 adventures and books are open from the start in this private preview.",
      normal:"Quick Practice has eight puzzles without a story. Full Adventure has eight puzzles per chapter and an optional 32-minute timer. Your score selects one of five endings. Finish all eight chapters at any difficulty to unlock that book in Story Only. Finish the first two adventures in a grade in either order. Then each new adventure opens the next.",
      alternate:"This reading preview has no puzzles or scores."},
    privacy:{preview:"Test endings are forgotten when this tab is refreshed or closed.",
      normal:"This browser remembers unlocked stories and their latest endings for everyone using this profile. Clearing site data resets them.",
      alternate:"Storage is unavailable. New books may only stay unlocked until you refresh or close this tab."},
  },
};

export function parents(playable, temporary, language="en", allStories=false, reading=null, reset=null) {
  const messages=information[language];
  const paceMode=playable?"normal":"alternate";
  const pace=allStories?messages.pace.preview:messages.pace[paceMode];
  const storageMode=temporary?"alternate":"normal";
  const privacy=allStories?messages.privacy.preview:messages.privacy[storageMode];
  if(language==="fr"){
    openDialog("Pour les parents",el("div","copy",
      reading && readingAccess(reading,true),
      el("p","","Nova Quest propose des histoires en français et en anglais pour les cinq premières années du primaire. Les questions et les explications restent en anglais."),
      el("h3","","À chacun son rythme"),
      el("p","",pace),
      el("h3","","Confidentialité et progression"),
      playable && el("p","",privacy),
      reset,
      el("p","",reset?"Ce navigateur conserve les scores et les réponses des parties en cours pour tous les utilisateurs de ce profil. Les réponses sont effacées à la fin de chaque partie. Aucun nom n’est demandé.":"Si ses réglages le permettent, votre navigateur mémorise la langue choisie. Aucun nom n’est demandé. Les réponses et le résultat exact restent en mémoire dans cet onglet. Actualiser la page met fin à la partie. Les résultats servent à s’entraîner, pas à évaluer les capacités.")),
      null,"Retour","fr");
    return;
  }
  openDialog("For parents", el("div","copy",
    reading && readingAccess(reading,false),
    el("p","", "Nova Quest is a collection of story puzzles for grades 1 to 5. Practice words, math, visual reasoning, spatial thinking, patterns, analogies, categories and logic."),
    el("h3","","Choose a pace"),
    el("p","",pace),
    el("h3","","Privacy and progress"),
    playable && el("p","",privacy),
    reset,
    el("p","",reset?"This browser saves scores and unfinished games for everyone using this profile. Individual answers are removed when a game ends. No name is needed. Scores are for practice only.":"This browser remembers your language choice when possible. No player name is needed. Answers and scores stay in this tab's memory. Refreshing ends the run. Results are for practice, not a rating of ability.")));
}
