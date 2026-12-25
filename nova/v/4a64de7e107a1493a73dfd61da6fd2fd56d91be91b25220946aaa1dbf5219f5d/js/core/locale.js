import { levels, modes, skills } from "./catalog.js";
import { reading } from "./text.js";
export { definedLanguages, known, languageNames, languages, supported } from "./text.js";

// The learning record always uses the original item, option and skill IDs.
// Only presentation changes when a player switches editions.

// Each row holds English, French and draft Latin American Spanish in that
// order. Select the value, not its result: some strings need arguments.
// Spanish "tú" for children, "usted" for parents; see docs/nova/spanish-style.md.
function edition(language) {
  const pick=(en,fr,es)=>({en,fr,es})[language];
  return {
    ...reading(language),
    levels:pick(
      levels,
      {standard:"Standard",advanced:"Avancé","gifted-challenge":"Grand défi"},
      {standard:"Estándar",advanced:"Avanzado","gifted-challenge":"Gran desafío"}
    ),
    modes:pick(
      modes,
      {quick:"Entraînement",full:"Aventure complète",reader:"Lecture seule"},
      {quick:"Práctica rápida",full:"Aventura completa",reader:"Solo lectura"}
    ),
    skills:pick(
      Object.fromEntries(skills.map(skill=>[skill,skill])),
      {Verbal:"Vocabulaire",Math:"Mathématiques",Nonverbal:"Raisonnement visuel",Spatial:"Repérage dans l’espace",Patterns:"Suites",Analogies:"Analogies",Categories:"Classement",Logic:"Logique"},
      {Verbal:"Vocabulario",Math:"Matemáticas",Nonverbal:"Razonamiento visual",Spatial:"Orientación espacial",Patterns:"Secuencias",Analogies:"Analogías",Categories:"Clasificación",Logic:"Lógica"}
    ),
    levelHints:{
      standard:pick("One idea at a time", "Une idée à la fois", "Una idea a la vez"),
      advanced:pick("Connect two ideas", "Relie deux idées", "Relaciona dos ideas"),
      "gifted-challenge":pick("Work through several clues", "Combine plusieurs indices", "Combina varias pistas"),
    },
    cancel:pick("Cancel", "Annuler", "Cancelar"),
    voice:pick(
      ["Read page aloud","Pause reading","Resume reading","Replay reading","Stop reading","Reading unavailable."],
      ["Écouter la page","Mettre en pause","Reprendre la lecture","Recommencer la lecture","Arrêter la lecture","Lecture indisponible."],
      ["Escuchar la página","Pausar la lectura","Reanudar la lectura","Volver a empezar la lectura","Detener la lectura","Lectura no disponible."]
    ),
    explorer:{
      gift:pick("A gift for you!","Une surprise pour toi\u00a0!","¡Un regalo para ti!"),
      welcome:pick("Inside this chest is your passport to 25 worlds.","Dans ce coffre, ton passeport pour 25 mondes t’attend.","En este cofre te espera tu pasaporte a 25 mundos."),
      openGift:pick("Open my gift","Ouvrir mon cadeau","Abrir mi regalo"),
      winter:pick("Winter magic","Magie de l’hiver","Magia de invierno"),
      sunny:pick("Sunny skies","Retour au soleil","Día soleado"),
      who:pick("Who’s going exploring?","Qui part à l’aventure ?","¿Quién se va de aventura?"),
      privacy:pick("Use a made-up name, or leave it blank.","Invente un pseudo ou laisse la case vide.","Inventa un apodo o deja la casilla en blanco."),
      explore:pick("Let’s explore","C’est parti !","¡Vamos a explorar!"),
      again:pick("Where to next?","Où veux-tu aller ?","¿Adónde vamos ahora?"),
      regions:pick(["Wild trails","Hidden tides","High skies","Lost legends","Beyond time"],
        ["Sentiers sauvages","Mers secrètes","Plein ciel","Légendes perdues","Hors du temps"],
        ["Rutas salvajes","Mares secretos","Cielo abierto","Leyendas perdidas","Más allá del tiempo"]),
      passport:pick("Passport","Passeport","Pasaporte"),
      shelf:pick("Bookshelf","Livres","Libros"),
      missions:pick("Missions","Missions","Misiones"),
      tabHints:{
        shelf:pick("Read books","Lire","Leer"),
        passport:pick("Unlock books","Gagner des livres","Ganar libros"),
        wardrobe:pick("Try on items","Essayer","Probar"),
        missions:pick("Unlock items","Gagner des objets","Ganar objetos"),
      },
      bookGoal:pick(
        "Finish an adventure with at least 26 of 32 correct to earn its stamp and unlock the book.",
        "Termine une aventure avec au moins 26 bonnes réponses sur 32 pour gagner le tampon et débloquer le livre.",
        "Termina una aventura con al menos 26 aciertos de 32 para ganar el sello y desbloquear el libro."
      ),
      stampsCount:pick(n=>n+" of 5 stamps",n=>n+(n>1?" tampons":" tampon")+" sur 5",n=>n+" de 5 sellos"),
      available:pick("Go exploring","En route !","Explorar"),
      undiscovered:pick("Not discovered","À découvrir","Por descubrir"),
      empty:pick("Each new passport stamp unlocks a book.","Chaque nouveau tampon dans ton passeport débloque un livre.","Cada sello nuevo en tu pasaporte desbloquea un libro."),
      bestEnding:pick(n=>"Best ending: "+n+" of 5",n=>"Meilleure fin : "+n+" sur 5",n=>"Mejor final: "+n+" de 5"),
      openPassport:pick("Open passport","Ouvrir mon passeport","Abrir mi pasaporte"),
      wardrobe:pick("My look","Mon style","Mi estilo"),
      scarf:pick("Scarf","Écharpe","Bufanda"),
      gear:pick("Pins & crowns","Insignes et couronnes","Prendedores y coronas"),
      sky:pick("My sky","Mon ciel","Mi cielo"),
      saveLook:pick("Save my look","Enregistrer mon style","Guardar mi estilo"),
      tabOnly:pick("Changes will only last in this tab.","Les modifications ne seront conservées que dans cet onglet.","Los cambios solo se guardarán en esta pestaña."),
      items:{
        none:pick("None","Aucun","Ninguno"),
        ocean:pick("Ocean","Océan","Océano"),
        sunset:pick("Sunset","Soleil couchant","Atardecer"),
        forest:pick("Forest","Forêt","Bosque"),
        rainbow:pick("Rainbow","Arc-en-ciel","Arcoíris"),
        checkers:pick("Checkers","Damier","Cuadros"),
        islands:pick("Islands","Îles","Islas"),
        winter:pick("Winter","Hiver","Invierno"),
        prairie:pick("Prairie","Prairie","Pradera"),
        glacier:pick("Glacier","Glacier","Glaciar"),
        reef:pick("Reef","Récif","Arrecife"),
        space:pick("Space","Espace","Espacio"),
        compass:pick("Compass pin","Insigne boussole","Brújula"),
        snowflake:pick("Snowflake pin","Insigne flocon","Copo de nieve"),
        star:pick("Star pin","Insigne étoile","Estrella"),
        dino:pick("Dino","Dino","Dino"),
        shell:pick("Shell","Coquillage","Concha"),
        rocket:pick("Rocket","Fusée","Cohete"),
        dragon:pick("Dragon","Dragon","Dragón"),
        watch:pick("Watch","Montre","Reloj"),
        crown:pick("Trail crown","Couronne des sentiers","Corona del sendero"),
        emerald:pick("Emerald crown","Couronne d’émeraude","Corona de esmeralda"),
        ruby:pick("Ruby crown","Couronne de rubis","Corona de rubí"),
        violet:pick("Violet crown","Couronne violette","Corona violeta"),
        rose:pick("Rose crown","Couronne rose","Corona rosa"),
        midnight:pick("Midnight crown","Couronne de minuit","Corona de medianoche"),
        ice:pick("Ice crown","Couronne de glace","Corona de hielo"),
      },
      treasure:pick("Today’s treasure","Trésor du jour","Tesoro del día"),
      chest:pick("Open the chest","Ouvrir le coffre","Abrir el cofre"),
      found:pick("Treasure found!","Trésor trouvé !","¡Encontraste un tesoro!"),
      wear:pick("Try it on","Essayer","Probar"),
      owned:pick(n=>n+" unlocked",n=>n+" débloqués",n=>n+" desbloqueados"),
      homeSky:pick("Home","Accueil","Inicio"),
      roundTask:pick(
        "Finish a Quick Practice or earn an adventure badge for each new item.",
        "Termine un entraînement ou gagne un badge d’aventure pour obtenir un nouvel objet.",
        "Termina una práctica rápida o gana una insignia de aventura para obtener un objeto."
      ),
      roundGoal:pick(
        n=>"Finish "+n+" more "+(n===1?"round":"rounds")+".",
        n=>"Termine encore "+n+(n===1?" partie.":" parties."),
        n=>"Completa "+n+(n===1?" partida más.":" partidas más.")
      ),
      roundsDone:pick("All 14 play rewards collected!","Tu as gagné les 14 récompenses de jeu !","¡Ya tienes los 14 premios por jugar!"),
      nextItem:pick(item=>"Next: "+item,item=>"À gagner : "+item,item=>"Siguiente: "+item),
      newItem:pick(item=>"Unlocked: "+item,item=>"Tu as gagné : "+item,item=>"Desbloqueaste: "+item),
      scarfName:pick(name=>name+" scarf",name=>"Écharpe "+name,name=>"Bufanda "+name),
      skyNames:{
        space:pick("Space sky","Ciel étoilé","Cielo estrellado"),
        reef:pick("Reef sky","Ciel du récif","Cielo del arrecife"),
        glacier:pick("Glacier sky","Ciel du glacier","Cielo del glaciar"),
        prairie:pick("Prairie sky","Ciel de la prairie","Cielo de la pradera"),
      },
      pinName:pick(name=>name+" pin",name=>"Insigne "+name,name=>"Prendedor "+name),
      locked:pick("Locked","Verrouillé","Bloqueado"),
      crowns:pick("Crowns","Couronnes","Coronas"),
      todayCrown:pick(item=>"Today: "+item,item=>"Aujourd’hui : "+item,item=>"Hoy: "+item),
      crownTask:pick(
        "Finish Quick Practice or earn an adventure badge. Open the daily chest for a crown.",
        "Termine un entraînement ou gagne un badge d’aventure. Ouvre le coffre du jour pour gagner une couronne.",
        "Termina una práctica rápida o gana una insignia de aventura. Abre el cofre del día para ganar una corona."
      ),
      chestNumber:pick(n=>"Chest "+n,n=>"Coffre "+n,n=>"Cofre "+n),
      crownLimit:pick("All crowns collected! Chests now repeat.","Tu as toutes les couronnes ! Les coffres redonnent les mêmes.","¡Ya tienes todas las coronas! Ahora los cofres repiten premios."),
      weekly:pick("This week","Cette semaine","Esta semana"),
      weeklyTask:pick("Answer one question in each of 3 different adventures this week, Monday to Sunday.",
        "Entre lundi et dimanche, réponds à une question dans trois aventures différentes.",
        "De lunes a domingo, responde una pregunta en cada una de tres aventuras distintas."),
      spaceWon:pick("Three worlds in one week","Trois mondes en une semaine","Tres mundos en una semana"),
      spaceEarned:pick(
        "You earned Space by answering a question in 3 different adventures in one week.",
        "Tu as gagné le ciel étoilé en répondant à une question dans trois aventures différentes la même semaine.",
        "Ganaste el cielo estrellado al responder una pregunta en cada una de tres aventuras distintas en una semana."
      ),
      worldCount:pick(n=>n+" of 3 worlds",n=>n+(n>1?" mondes":" monde")+" sur 3",n=>n+" de 3 mundos"),
      secret:pick("Secret achievement","Défi secret","Logro secreto"),
      secretHint:pick("In one visit, answer a question in each of 2 different adventures.",
        "En une seule visite, réponds à une question dans chacune de deux aventures différentes.",
        "En una sola visita, responde una pregunta en cada una de dos aventuras distintas."),
      secretName:pick("Wayfinder","As de la boussole","Guía de caminos"),
      traveller:pick("World traveller","Tour du monde","Vuelta al mundo"),
      five:pick("Collect 5 stamps. Finish 5 different adventures with at least 26 out of 32 right in each.",
        "Réunis 5 tampons. Termine 5 aventures différentes avec au moins 26 bonnes réponses sur 32 à chaque fois.",
        "Reúne 5 sellos. Termina 5 aventuras distintas con al menos 26 aciertos de 32 en cada una."),
      chooseEnding:pick(n=>"Ending "+n,n=>"Fin "+n,n=>"Final "+n),
      great:pick(name=>"You got it, "+name+"!",name=>"Bravo, "+name+"\u00a0!",name=>"¡Lo lograste, "+name+"!"),
      noStars:pick("No stars","Sans étoiles","Sin estrellas"),
      creation:pick("Creation","Création","Creación"),
      route:pick("Route","Parcours","Ruta"),
      builds:pick(
        ["Grow the sun tree","Build the skeleton","Restore the reef","Piece the map together","Repair the shuttle","Restore the sun disk","Hatch a dragon","Rebuild the city","Repair the time machine","Light up the city"],
        ["Fais pousser l’arbre du soleil","Assemble le squelette","Redonne vie au récif","Reconstitue la carte","Répare la navette","Reconstitue le disque solaire","Fais éclore l’œuf de dragon","Rebâtis la cité","Répare la machine à voyager dans le temps","Illumine la ville"],
        ["Haz crecer el árbol del sol","Arma el esqueleto","Recupera el arrecife","Reconstruye el mapa","Repara la nave","Restaura el disco solar","Haz que nazca el dragón","Reconstruye la ciudad","Repara la máquina del tiempo","Ilumina la ciudad"]),
      routeNames:pick(
        ["Yarn trail","Pancake stack","Moonrise","Ticket trail","Race circuit","Shadow show","Painted sky","Fold lines","Lift doors","Winning play","Hidden painting","Sea glass","Film reel","Sonar","Mirror city"],
        ["Fil de laine","Pile de crêpes","Lever de lune","Piste des billets","Circuit de course","Théâtre d’ombres","Ciel peint","Lignes de pliage","Portes de l’ascenseur","Action décisive","Tableau caché","Verre de mer","Bobine de film","Sonar","Ville miroir"],
        ["Sendero de lana","Torre de panqueques","Salida de la luna","Ruta de los boletos","Pista de carreras","Teatro de sombras","Cielo pintado","Líneas de pliegue","Puertas del ascensor","Jugada decisiva","Cuadro oculto","Vidrio marino","Rollo de película","Sonar","Ciudad espejo"]),
      win:pick(name=>name?"You did it, "+name+"!":"You did it!",name=>name?"Bravo, "+name+" !":"Bravo !",name=>name?"¡Lo lograste, "+name+"!":"¡Lo lograste!"),
      almost:pick("So close!","Tu y es presque !","¡Ya casi!"),
      keepGoing:pick("Keep exploring!","L’aventure continue !","¡Sigue explorando!"),
      perfect:pick(skill=>skill+": all correct!",skill=>skill+" : tout juste !",skill=>"¡Todo correcto en "+skill+"!"),
      improve:pick(skill=>"Practise "+skill,skill=>"S’entraîner : "+skill,skill=>"Practicar: "+skill),
      best:pick("New personal best","Nouveau record","Nuevo récord personal"),
      improved:pick(n=>n+" above your previous best",n=>n+(n>1?" bonnes réponses de plus":" bonne réponse de plus"),n=>n+(n>1?" aciertos más":" acierto más")),
      tryAgain:pick("Finish every puzzle before time runs out to earn a stamp.",
        "Réponds à toutes les questions avant la fin du chrono pour gagner un tampon.",
        "Responde todas las preguntas antes de que se acabe el tiempo para ganar un sello."),
    },
    app:{
      skip:pick("Skip to adventure", "Aller au jeu", "Ir al juego"),
      pause:pick("Pause", "Pause", "Pausar"),
      loading:pick("Loading adventures...", "Chargement…", "Cargando…"),
      loadingStory:pick("Loading story...", "Chargement de l’histoire…", "Cargando la historia…"),
      loadingPuzzles:pick("Loading puzzles...", "Chargement des questions…", "Cargando las preguntas…"),
      waking:pick(
        "The puzzle server is waking up. This can take about a minute.",
        "Le serveur de questions se réveille. Cela peut prendre une minute.",
        "El servidor de preguntas se está iniciando. Puede tardar un minuto."
      ),
      startFailed:pick("Nova Quest couldn't load", "Impossible d’ouvrir Nova Quest", "No se pudo abrir Nova Quest"),
      adventure:pick("Adventure", "Aventure", "Aventura"),
      saveSuperseded:pick(
        "This game continued in another tab. Your answers here won't be saved.",
        "La partie a continué dans un autre onglet. Ici, tes réponses ne seront plus enregistrées.",
        "La partida continuó en otra pestaña. Aquí tus respuestas ya no se guardarán."
      ),
      saveRemoved:pick(
        "This player was removed. This game won't be saved.",
        "Ce profil a été supprimé. Cette partie ne sera pas enregistrée.",
        "Este perfil se eliminó. Esta partida no se guardará."
      ),
      saveCleared:pick(
        "Scores were cleared on this device. This game won't be saved.",
        "Les scores ont été effacés sur cet appareil. Cette partie ne sera pas enregistrée.",
        "Los puntajes se borraron en este dispositivo. Esta partida no se guardará."
      ),
      saveFailed:pick(
        "Could not save your game. Keep this tab open.",
        "Enregistrement impossible. Garde cet onglet ouvert.",
        "No se pudo guardar la partida. Deja esta pestaña abierta."
      ),
      progressSaved:pick(
        "Progress saves in this browser.",
        "Ta progression est enregistrée dans ce navigateur.",
        "Tu progreso se guarda en este navegador."
      ),
      replacesSaved:pick(
        "A new game replaces your saved game at that difficulty.",
        "Une nouvelle partie remplace la partie en cours de même difficulté.",
        "Una partida nueva reemplaza la partida guardada de esa dificultad."
      ),
      myScores:pick("My scores", "Mes scores", "Mis puntajes"),
      myCollection:pick("My Collection", "Ma collection", "Mi colección"),
      backToGame:pick("Back to game", "Retour au jeu", "Volver al juego"),
      backToAdventure:pick("Back to adventure", "Retour à l’aventure", "Volver a la aventura"),
      routeUnavailable:pick(
        "Earn the earlier adventure badges to unlock this story.",
        "Gagne les badges des aventures précédentes pour débloquer cette histoire.",
        "Gana las insignias de las aventuras anteriores para desbloquear esta historia."
      ),
      routeLocked:pick(
        "Score at least 80% in this story’s Full Adventure to unlock Story Only.",
        "Obtiens au moins 80 % de bonnes réponses dans l’aventure complète pour débloquer ce livre.",
        "Acierta al menos el 80 % de las preguntas de la aventura completa para desbloquear este libro."
      ),
      routeExpired:pick(
        "That guest run has ended. Start a new one.",
        "Cette partie est terminée. Commence une nouvelle partie.",
        "Esta partida terminó. Empieza una nueva."
      ),
      routeMissing:pick(
        "That page isn't available. Choose an adventure here.",
        "Cette page est indisponible. Choisis une aventure ici.",
        "Esta página no está disponible. Elige una aventura aquí."
      ),
      storyFailed:pick("This adventure couldn't load", "Impossible de charger cette aventure", "No se pudo cargar esta aventura"),
      storyFailedHelp:pick(
        "Choose another adventure or try again.",
        "Choisis une autre aventure ou réessaie.",
        "Elige otra aventura o vuelve a intentarlo."
      ),
      puzzlesUnavailable:pick("Puzzles unavailable", "Questions indisponibles", "Preguntas no disponibles"),
      puzzlesUnavailableHelp:pick(
        "Check your connection and try again. If the puzzles have changed, refresh before your next run.",
        "Vérifie ta connexion et réessaie. Si les questions ont changé, actualise la page avant de rejouer.",
        "Revisa tu conexión y vuelve a intentarlo. Si las preguntas cambiaron, actualiza la página antes de volver a jugar."
      ),
      readerUnlocked:pick("Story Only unlocked!", "Lecture débloquée\u00a0!", "¡Lectura desbloqueada!"),
      readerLocked:pick(
        "Score at least 80% in Full Adventure to unlock Story Only.",
        "Obtiens au moins 80 % de bonnes réponses dans l’aventure complète pour débloquer ce livre.",
        "Acierta al menos el 80 % de las preguntas de la aventura completa para desbloquear este libro."
      ),
    },
    pause:{
      leave:pick(
        quick=>"Leave "+(quick?"practice":"adventure"),
        quick=>"Quitter "+(quick?"l’entraînement":"l’aventure"),
        quick=>"Salir de "+(quick?"la práctica":"la aventura")
      ),
      leaveTitle:pick(
        quick=>"Leave this "+(quick?"practice":"adventure")+"?",
        quick=>"Quitter "+(quick?"l’entraînement":"l’aventure")+" ?",
        quick=>"¿Salir de "+(quick?"la práctica":"la aventura")+"?"
      ),
      paused:pick(
        quick=>quick?"Practice paused":"Adventure paused",
        quick=>quick?"Entraînement en pause":"Aventure en pause",
        quick=>quick?"Práctica en pausa":"Aventura en pausa"
      ),
      resume:pick(
        quick=>"Back to "+(quick?"practice":"adventure"),
        quick=>"Reprendre "+(quick?"l’entraînement":"l’aventure"),
        quick=>"Volver a "+(quick?"la práctica":"la aventura")
      ),
      saved:pick(
        "Your progress is saved on this device.",
        "Ta partie est enregistrée sur cet appareil.",
        "Tu partida está guardada en este dispositivo."
      ),
      unsaved:pick(
        "Leaving will end this run. Your guest answers won't be saved.",
        "Si tu quittes la partie, tes réponses ne seront pas conservées.",
        "Si sales de la partida, tus respuestas no se guardarán."
      ),
    },
    stories:{
      pickAdventure:pick("Pick your adventure", "Choisis ton aventure", "Elige tu aventura"),
      finishFirstTwo:pick("Earn badges 1 and 2", "Gagne les badges 1 et 2", "Gana las insignias 1 y 2"),
      finishStory:pick(n=>"Earn badge "+n, n=>"Gagne le badge "+n, n=>"Gana la insignia "+n),
      storyComplete:pick(n=>"Story "+n+" complete", n=>"Histoire "+n+" terminée", n=>"Historia "+n+" terminada"),
      locked:pick("Locked. ", "Verrouillée. ", "Bloqueada. "),
      completed:pick(
        (done,total)=>done+" of "+total+" complete",
        (done,total)=>done+" / "+total+" terminées",
        (done,total)=>done+" de "+total+" terminadas"
      ),
      practiceCount:pick(
        ()=>"8 puzzles",
        bilingual=>bilingual?"8 questions":"8 questions en anglais",
        bilingual=>bilingual?"8 preguntas":"8 preguntas en inglés"
      ),
    },
    setup:{
      modeCopy:{
        full:pick(
          "A story in 8 chapters, 32 puzzles and 5 possible endings",
          "8 chapitres, 32 questions et 5 fins possibles",
          "8 capítulos, 32 preguntas y 5 finales posibles"
        ),
        reader:pick("About 10 minutes without puzzles", "Environ 10 minutes, sans questions", "Unos 10 minutos, sin preguntas"),
      },
      fullEnglishPuzzles:pick(
        "A story in 8 chapters, 32 puzzles and 5 possible endings",
        "8 chapitres, 32 questions en anglais et 5 fins possibles",
        "8 capítulos, 32 preguntas en inglés y 5 finales posibles"
      ),
      readerTask:pick(
        "Score 80% in Full Adventure to unlock",
        "Obtiens 80 % de bonnes réponses dans l’aventure complète",
        "Acierta el 80 % en la aventura completa"
      ),
      badgeGoal:pick(
        (n,total)=>"Get "+n+" of "+total+" right to earn your badge.",
        (n,total)=>n+" bonnes réponses sur "+total+" pour gagner ton badge.",
        (n,total)=>n+" aciertos de "+total+" para ganar tu insignia."
      ),
      inReview:pick("Puzzles in review", "Questions en cours de révision", "Preguntas en revisión"),
      chooseChallenge:pick("Choose your challenge", "Choisis ta difficulté", "Elige tu dificultad"),
      startAdventure:pick("Start adventure", "Commencer", "Empezar"),
      startPractice:pick("Start practice", "Commencer l’entraînement", "Empezar la práctica"),
      guestWarning:pick(
        "Guest play. Refreshing ends your run.",
        "Actualiser la page met fin à la partie.",
        "Si actualizas la página, la partida termina."
      ),
      practiceSummary:pick("8 puzzles · No timer", "8 questions · Sans chrono", "8 preguntas · Sin cronómetro"),
      chooseSkill:pick("Choose a skill", "Choisis une compétence", "Elige una habilidad"),
      mixed:pick("Mix all 8 skills", "Les 8 compétences", "Las 8 habilidades"),
      timer:pick("32-minute timer", "Chronomètre de 32\u00a0minutes", "Cronómetro de 32\u00a0minutos"),
    },
    endings:{
      label:pick(n=>"Ending "+n+" of 5",n=>"Fin "+n+" sur 5",n=>"Final "+n+" de 5"),
      choose:pick("Choose an ending","Choisis une fin","Elige un final"),
      locked:pick(level=>"Locked: "+level,level=>"À débloquer : "+level,level=>"Por desbloquear: "+level),
      best:pick("Your best ending","Ta meilleure fin","Tu mejor final"),
      retry:pick("Try again to earn your badge and discover a new ending!",
        "Réessaie pour gagner ton badge et découvrir une autre fin !",
        "¡Vuelve a intentarlo para ganar tu insignia y descubrir otro final!"),
      next:pick(
        (level,n)=>"Try "+level+" to unlock ending "+n+"!",
        (level,n)=>"Essaie le niveau « "+level+" » pour débloquer la fin "+n+" !",
        (level,n)=>"¡Prueba el nivel "+level+" para desbloquear el final "+n+"!"),
      top:pick("You found the best ending!","Tu as découvert la meilleure fin !","¡Descubriste el mejor final!"),
      kept:pick(n=>"Your best ending is still "+n+".",n=>"Tu gardes ta meilleure fin : la fin "+n+".",
        n=>"Conservas tu mejor final: el "+n+"."),
    },
    play:{
      seeResults:pick("See results", "Voir les résultats", "Ver los resultados"),
      speaker:pick(name=>name+"’s side", name=>name+" raconte", name=>"Cuenta "+name),
      answered:pick("Questions answered", "Questions traitées", "Preguntas respondidas"),
      number:pick(
        (n,total)=>"Puzzle "+n+" of "+total,
        (n,total)=>"Question "+n+" sur "+total,
        (n,total)=>"Pregunta "+n+" de "+total
      ),
      right:pick("That's right!", "Bravo !", "¡Muy bien!"),
      retry:pick("Let's work it out", "Voyons la solution", "Veamos la solución"),
      map:pick("Map", "Carte", "Mapa"),
      nextPuzzle:pick("Next puzzle", "Question suivante", "Siguiente pregunta"),
      continue:pick("Continue", "Continuer", "Continuar"),
      nextChapter:pick("Next chapter", "Chapitre suivant", "Siguiente capítulo"),
      seeEnding:pick("See the ending", "Voir la fin", "Ver el final"),
      revisit:pick(heading=>"Revisit "+heading, heading=>"Revoir : "+heading, heading=>"Volver a ver: "+heading),
      backToFeedback:pick("Back to feedback", "Retour à la réponse", "Volver a la respuesta"),
      answer:pick(solution=>"Answer: "+solution, solution=>"Réponse : "+solution, solution=>"Respuesta: "+solution),
      wrongAnswer:pick(
        (chosen,solution)=>"You chose "+chosen+". The answer is "+solution+".",
        (chosen,solution)=>"Ton choix\u00a0: "+chosen.replace(/[.]$/,"")+". Réponse attendue\u00a0: "+solution.replace(/[.]$/,"")+".",
        (chosen,solution)=>"Elegiste "+chosen.replace(/[.]$/,"")+". La respuesta es "+solution.replace(/[.]$/,"")+"."
      ),
    },
    results:{
      shortfall:pick(
        (n,goal)=>n===1?"Just one more correct answer for your badge!":n+" more correct answers to reach "+goal+" and earn your badge.",
        (n,goal)=>n===1?"Il te manquait une seule bonne réponse pour gagner ton badge !":"Il te manquait "+n+" bonnes réponses pour atteindre "+goal+" et gagner ton badge.",
        (n,goal)=>n===1?"¡Te faltó solo un acierto para ganar tu insignia!":"Te faltaron "+n+" aciertos para llegar a "+goal+" y ganar tu insignia."
      ),
      yourChoice:pick("Your choice: ", "Ton choix : ", "Tu elección: "),
      unanswered:pick("Unanswered", "Sans réponse", "Sin responder"),
      answer:pick("Answer: ", "Réponse : ", "Respuesta: "),
      nextStory:pick("New adventure unlocked", "Nouvelle aventure débloquée", "Nueva aventura desbloqueada"),
      readerUnlocked:pick("Story Only unlocked", "Lecture débloquée", "Lectura desbloqueada"),
      readStory:pick("Read the story", "Lire l’histoire", "Leer la historia"),
      playAgain:pick("Play again", "Rejouer", "Jugar de nuevo"),
      chooseActivity:pick("Choose activity", "Changer d’activité", "Cambiar de actividad"),
      print:pick("Print results", "Imprimer", "Imprimir"),
      timeUp:pick("Time's up", "Temps écoulé", "Se acabó el tiempo"),
      score:pick(
        (correct,total)=>correct+" out of "+total+" correct",
        (correct,total)=>"Résultat\u00a0: "+correct+"\u00a0sur\u00a0"+total,
        (correct,total)=>"Resultado: "+correct+" de "+total
      ),
      counts:pick(
        ({answered,unanswered})=>answered+" answered, "+unanswered+" unanswered",
        ({answered,unanswered})=>{
      if(!unanswered)return "Tu as répondu à toutes les questions.";
      const count=unanswered===1?"Une question":unanswered+" questions";
      return answered+" réponse"+(answered>1?"s":"")+". "+count+" sans réponse.";
    },
        ({answered,unanswered})=>{
      if(!unanswered)return "Respondiste todas las preguntas.";
      const given=answered===1?"1 respuesta":answered+" respuestas";
      const open=unanswered===1?"Una pregunta":unanswered+" preguntas";
      return given+". "+open+" sin responder.";
    }
      ),
      review:pick(
        missed=>"Review missed puzzles ("+missed+")",
        missed=>"Revoir les questions à retravailler ("+missed+")",
        missed=>"Repasar las preguntas a mejorar ("+missed+")"
      ),
    },
    scores:{
      resume:pick("Resume", "Reprendre", "Continuar"),
      timeLeft:pick(time=>time+" left", time=>"Temps restant : "+time, time=>"Tiempo restante: "+time),
      score:pick(" · Score: ", " · Score : ", " · Puntaje: "),
      quickPractice:pick("Quick Practice", "Entraînement", "Práctica rápida"),
      last:pick("Last: ", "Dernier score : ", "Último puntaje: "),
      best:pick("Best: ", "Record : ", "Récord: "),
      empty:pick(
        "No scores on this device yet.",
        "Pas encore de score sur cet appareil.",
        "Todavía no hay puntajes en este dispositivo."
      ),
      clearDone:pick(
        "Scores and unfinished games cleared.",
        "Scores et parties en cours effacés.",
        "Se borraron los puntajes y las partidas en curso."
      ),
      clearFailed:pick("Could not clear scores.", "Effacement impossible.", "No se pudieron borrar los puntajes."),
      confirmClear:pick("Yes, clear", "Oui, effacer", "Sí, borrar"),
      clearPlayer:pick(
        "Clear scores, reports and unfinished games for this player only? They’ll keep their unlocked books and stars.",
        "Effacer les scores, le bilan et les parties en cours de ce profil uniquement ? Les livres débloqués et les étoiles seront conservés.",
        "¿Borrar los puntajes, el informe y las partidas en curso solo de este perfil? Se conservarán los libros desbloqueados y las estrellas."
      ),
      clearBrowser:pick(
        "Clear scores and unfinished games in this browser? Unlocked books will stay available.",
        "Effacer les scores et les parties en cours de ce navigateur ? Les livres débloqués resteront disponibles.",
        "¿Borrar los puntajes y las partidas en curso de este navegador? Los libros desbloqueados seguirán disponibles."
      ),
      clear:pick("Clear scores and saved games", "Effacer les scores et les parties", "Borrar los puntajes y las partidas"),
      player:pick("Player: ", "Profil : ", "Perfil: "),
    },
    players:{
      player:pick(n=>"Player "+n, n=>"Joueur "+n, n=>"Jugador "+n),
      playerAlternate:pick(n=>"Player #"+n, n=>"Joueur n°\u00a0"+n, n=>"Jugador n.º "+n),
      picture:pick("Your picture", "Ton portrait", "Tu retrato"),
      remove:pick("Remove player", "Supprimer le profil", "Eliminar el perfil"),
      removeConfirm:pick(
        "Remove this player, their scores, games, unlocked books and stars from this browser?",
        "Supprimer ce profil, ses scores, ses parties, ses livres débloqués et ses étoiles de ce navigateur ?",
        "¿Eliminar este perfil, sus puntajes, sus partidas, sus libros desbloqueados y sus estrellas de este navegador?"
      ),
      removeFailed:pick("Could not remove this player.", "Impossible de supprimer ce profil.", "No se pudo eliminar este perfil."),
      removeButton:pick("Remove", "Supprimer", "Eliminar"),
      nickname:pick("Nickname (optional)", "Pseudo (facultatif)", "Apodo (opcional)"),
      duplicate:pick(
        "Choose a different nickname or, if you leave it blank, another picture.",
        "Choisis un autre pseudo ou, si tu n’en mets pas, un autre portrait.",
        "Elige otro apodo o, si no pones ninguno, otro retrato."
      ),
      invalid:pick(
        "Choose up to 16 letters, without contact details.",
        "Choisis un pseudo de 16 lettres maximum, sans coordonnées.",
        "Elige un apodo de 16 letras como máximo, sin datos de contacto."
      ),
      saveFailed:pick(
        "Could not save the player in this browser.",
        "Impossible d’enregistrer le profil dans ce navigateur.",
        "No se pudo guardar el perfil en este navegador."
      ),
      save:pick("Save player", "Enregistrer", "Guardar"),
      whoIsPlaying:pick("Who’s playing?", "Qui joue ?", "¿Quién juega?"),
      unavailable:pick("Player unavailable.", "Profil indisponible.", "Perfil no disponible."),
      edit:pick("Edit player", "Modifier le profil", "Editar el perfil"),
      add:pick("New player", "Nouveau profil", "Nuevo perfil"),
      editName:pick(name=>"Edit "+name, name=>"Modifier le profil de "+name, name=>"Editar el perfil de "+name),
      addButton:pick("Add player", "Ajouter un profil", "Agregar un perfil"),
      shared:pick(
        "Players are shared in this browser. No account or password.",
        "Les profils sont partagés sur ce navigateur, sans compte ni mot de passe.",
        "Los perfiles se comparten en este navegador, sin cuenta ni contraseña."
      ),
      switchTo:pick(name=>"Switch player: "+name, name=>"Changer de profil : "+name, name=>"Cambiar de perfil: "+name),
    },
    parents:{
      title:pick("For parents", "Pour les parents", "Para las familias"),
      close:pick("Back to adventure", "Retour", "Volver"),
      readingCode:pick("Reading code", "Code de lecture", "Código de lectura"),
      codeMismatch:pick(
        "That code didn’t match. Try again.",
        "Ce code est incorrect. Réessayez.",
        "Ese código no es correcto. Inténtelo de nuevo."
      ),
      readingUnavailable:pick(
        "Reading is unavailable. Try again.",
        "Lecture indisponible. Réessayez.",
        "La lectura no está disponible. Inténtelo de nuevo."
      ),
      readAll:pick("Read all 25 books", "Lire les 25 livres", "Leer los 25 libros"),
      readingHelp:pick(
        "Opens the books in this tab without changing game progress.",
        "Ouvre les livres dans cet onglet, sans modifier la progression.",
        "Abre los libros en esta pestaña sin cambiar el progreso del juego."
      ),
      intro:pick(
        ()=>"Nova Quest is a collection of story puzzles for grades 1 to 5. Practice words, math, visual reasoning, spatial thinking, patterns, analogies, categories and logic. Stories in all three languages use AI-generated voices and music. If a recording is unavailable, your device may read the text aloud.",
        bilingual=>bilingual?"Les histoires, les questions et les explications sont disponibles en français, en anglais et en espagnol. Vous pouvez changer de langue en cours de partie. Dans les trois langues, les voix et la musique des histoires sont générées par intelligence artificielle. Si un enregistrement est indisponible, votre appareil peut prendre le relais pour lire le texte à voix haute.":"Nova Quest propose des histoires en français et en anglais pour les cinq premières années du primaire. Les questions et les explications restent en anglais.",
        bilingual=>bilingual?"Las historias, las preguntas y las explicaciones están disponibles en español, francés e inglés. Puede cambiar de idioma durante la partida. En los tres idiomas, las voces y la música de las historias se generan con inteligencia artificial. Si una grabación no está disponible, el dispositivo puede leer el texto en voz alta.":"Nova Quest ofrece historias en español, francés e inglés para los grados 1 a 5. Las preguntas y las explicaciones siguen en inglés."
      ),
      paceHeading:pick("Choose a pace", "À chacun son rythme", "A cada quien su ritmo"),
      pace:{
        normal:pick(
          "Quick Practice has eight untimed puzzles and no stars. Choose one skill or mix all eight. Full Adventure has four puzzles per chapter and a 32-minute timer. Only time spent answering counts. Back saves your place and remaining time in this browser. 0–19 right gives ending 1, and 20–25 gives ending 2. An unfinished game can only reach ending 1 or 2. Answer all 32 puzzles and get at least 26 right (80% or more) to unlock the book. Standard earns one star and ending 3, Advanced two stars and ending 4, Gifted Challenge three stars and ending 5. Story Only opens with the best ending earned and lets you read the earlier ones. Finish the first two adventures in a grade in either order. Then each new adventure opens the next.",
          "L’entraînement propose huit questions sans chronomètre et ne rapporte pas d’étoiles. Votre enfant peut travailler une seule compétence ou les huit. L’aventure complète compte huit chapitres de quatre questions. Votre enfant dispose de 32 minutes pour répondre. Le bouton Retour enregistre sa progression et le temps restant dans ce navigateur. De 0 à 19 bonnes réponses, votre enfant découvre la fin 1. De 20 à 25, il découvre la fin 2. Si le temps est écoulé avant la dernière réponse, seules ces deux fins sont possibles. Pour débloquer le livre, il faut répondre aux 32 questions et donner au moins 26 bonnes réponses (80 % ou plus). Le niveau Standard donne une étoile et la fin 3, le niveau Avancé deux étoiles et la fin 4, et le Grand défi trois étoiles et la fin 5. En lecture seule, le livre propose d’abord la meilleure fin obtenue. Votre enfant peut aussi lire les fins précédentes. Les deux premières aventures de chaque niveau se jouent dans l’ordre de votre choix. Les suivantes se débloquent une à une.",
          "La práctica rápida tiene ocho preguntas sin límite de tiempo y no otorga estrellas. Se puede practicar una sola habilidad o combinar las ocho. La aventura completa tiene ocho capítulos de cuatro preguntas. Su hijo o hija tiene 32\u00a0minutos para responder. El botón Volver guarda el progreso y el tiempo restante en este navegador. Con 0 a 19 aciertos se llega al final 1 y con 20 a 25, al final 2. Si se acaba el tiempo antes de responder todas las preguntas, solo se puede llegar a uno de estos dos finales. Para desbloquear el libro, hay que responder las 32 preguntas y acertar al menos 26 (un 80 % o más). El nivel Estándar da una estrella y el final 3, el Avanzado dos estrellas y el final 4, y el Gran desafío tres estrellas y el final 5. En Solo lectura se muestra el mejor final conseguido y también se pueden leer los anteriores. Las dos primeras aventuras de cada grado se juegan en el orden que usted prefiera. Las siguientes se desbloquean una por una."
        ),
        alternate:pick(
          "This reading preview has no puzzles or scores.",
          "Cet aperçu de lecture ne contient ni questions ni résultats.",
          "Esta vista previa de lectura no tiene preguntas ni resultados."
        ),
      },
      privacyHeading:pick("Privacy and progress", "Confidentialité et progression", "Privacidad y progreso"),
      online:pick(
        "Our server checks answers online. To select questions and resume games, it also receives game settings, random game and request IDs, question references and previous answers. No name or email is required. Saved scores, reports and books stay in this browser on this site.",
        "Notre serveur vérifie les réponses en ligne. Pour choisir les questions et reprendre une partie, il reçoit aussi les réglages du jeu, les identifiants aléatoires de la partie et des requêtes, les références des questions et les réponses précédentes. Aucun nom ni aucune adresse électronique ne sont nécessaires. Les scores enregistrés, les bilans et les livres restent dans ce navigateur, sur ce site.",
        "Nuestro servidor comprueba las respuestas en línea. Para elegir las preguntas y reanudar una partida, también recibe la configuración del juego, identificadores aleatorios de la partida y de las solicitudes, referencias de las preguntas y respuestas anteriores. No se necesita nombre ni correo electrónico. Los puntajes guardados, los informes y los libros se conservan en este navegador, en este sitio."
      ),
      privacy:{
        normal:pick(
          "This browser remembers unlocked stories and their best endings for everyone using this profile. Clearing site data resets them.",
          "Les personnes qui utilisent le même profil de navigateur ont accès aux mêmes livres débloqués et à la meilleure fin obtenue pour chacun. Effacer les données du site supprime cette progression.",
          "Las personas que usan el mismo perfil de navegador comparten los libros desbloqueados y el mejor final obtenido en cada uno. Borrar los datos del sitio elimina este progreso."
        ),
        alternate:pick(
          "Storage is unavailable. New books may only stay unlocked until you refresh or close this tab.",
          "Le navigateur ne peut pas enregistrer la progression. Si vous actualisez la page ou fermez cet onglet, les livres risquent de se verrouiller à nouveau.",
          "El navegador no puede guardar el progreso. Si actualiza la página o cierra esta pestaña, los libros podrían volver a bloquearse."
        ),
      },
      profiles:pick(
        "This browser keeps scores, unfinished games, books, outfits, rewards and this week’s worlds for each player. Anyone using it can switch players. Don’t use real names. After a game we keep skill totals and question IDs for the report and to avoid repeats, not individual answers.",
        "Ce navigateur conserve les scores, les parties en cours, les livres débloqués, les tenues, les récompenses et les mondes visités cette semaine pour chaque profil. Toute personne qui utilise ce navigateur peut changer de profil. N’indiquez pas de vrai nom. À la fin d’une partie, les réponses sont effacées. Les résultats par compétence servent au bilan. Le jeu mémorise les numéros des questions déjà posées pour éviter les répétitions.",
        "Este navegador guarda por separado los puntajes, las partidas en curso, los libros, los atuendos, los premios y los mundos visitados esta semana en cada perfil. Cualquier persona que use este navegador puede cambiar de perfil. No use nombres reales. Al terminar una partida, las respuestas se borran. Los resultados por habilidad sirven para el informe. El juego recuerda los números de las preguntas ya hechas para evitar repeticiones."
      ),
      safari:pick(
        "After seven days of Safari use without interaction with this site, Safari may clear scores, unfinished games and unlocked books.",
        "Après sept jours d’utilisation de Safari sans interaction avec ce site, Safari peut effacer les scores, les parties en cours et les livres débloqués.",
        "Después de siete días de uso de Safari sin interactuar con este sitio, Safari puede borrar los puntajes, las partidas en curso y los libros desbloqueados."
      ),
      closing:{
        bilingual:pick(
          "Profiles stay on this device and do not sync across browsers. Clearing site data or using private browsing can remove progress. Scores are for practice, not a rating of ability.",
          "Les profils ne sont pas synchronisés entre appareils. La progression peut être perdue en navigation privée ou si vous effacez les données du site. Les résultats servent à s’entraîner, pas à évaluer les capacités.",
          "Los perfiles no se sincronizan entre dispositivos. El progreso puede perderse en la navegación privada o si borra los datos del sitio. Los resultados sirven para practicar, no para evaluar capacidades."
        ),
        saved:pick(
          "This browser saves scores and unfinished games for everyone using this profile. Individual answers are removed when a game ends. No name is needed. Scores are for practice only.",
          "Ce navigateur conserve les scores et les réponses des parties en cours pour tous les utilisateurs de ce profil. Les réponses sont effacées à la fin de chaque partie. Aucun nom n’est demandé.",
          "Este navegador guarda los puntajes y las respuestas de las partidas en curso para todas las personas que usan este perfil. Las respuestas se borran al terminar cada partida. No se pide ningún nombre."
        ),
        guest:pick(
          "This browser remembers your language choice when possible. No player name is needed. Answers and scores stay in this tab's memory. Refreshing ends the run. Results are for practice, not a rating of ability.",
          "Si ses réglages le permettent, votre navigateur mémorise la langue choisie. Aucun nom n’est demandé. Les réponses et le résultat exact restent en mémoire dans cet onglet. Actualiser la page met fin à la partie. Les résultats servent à s’entraîner, pas à évaluer les capacités.",
          "Si la configuración lo permite, este navegador recuerda el idioma elegido. No se pide ningún nombre. Las respuestas y el resultado exacto quedan en la memoria de esta pestaña. Actualizar la página termina la partida. Los resultados sirven para practicar, no para evaluar capacidades."
        ),
      },
    },
    report:{
      section:pick("Section", "Rubrique", "Sección"),
      notYet:pick("Not yet", "À venir", "Pendiente"),
      practiceRounds:pick("Practice rounds", "Entraînements", "Prácticas"),
      adventures:pick("Adventures", "Aventures", "Aventuras"),
      trend:pick((which,scores)=>which+": "+scores, (which,scores)=>which+" : "+scores, (which,scores)=>which+": "+scores),
      strength:pick("Strength: ", "Point fort : ", "Punto fuerte: "),
      practice:pick("Try together: ", "À travailler : ", "Para practicar: "),
      tips:{
        Verbal:pick(
          "Pick a word in a story. Can you replace it without changing the meaning?",
          "Choisissez un mot dans une histoire. Par quel autre mot peut-on le remplacer sans changer le sens de la phrase ?",
          "Elija una palabra de una historia. ¿Con qué otra palabra se puede reemplazar sin cambiar el sentido de la oración?"
        ),
        Math:pick(
          "Put seven coins in one pile and three in another. How many would you move to make the piles equal?",
          "Faites un tas de sept pièces et un autre de trois. Combien de pièces faut-il déplacer pour en avoir autant de chaque côté ?",
          "Haga un montón de siete monedas y otro de tres. ¿Cuántas monedas hay que mover para que los dos montones queden iguales?"
        ),
        Nonverbal:pick(
          "Arrange four shapes. Have your child look away, then turn one. Which one changed?",
          "Disposez quatre formes sur la table. Demandez à votre enfant de fermer les yeux et faites pivoter une des formes. Laquelle a changé de position ?",
          "Coloque cuatro figuras sobre la mesa. Pida a su hijo o hija que cierre los ojos y gire una de las figuras. ¿Cuál cambió de posición?"
        ),
        Spatial:pick(
          "Take turns giving directions to a hidden object: two steps ahead, one turn to the left.",
          "Cachez un objet et guidez votre enfant : deux pas en avant, un quart de tour à gauche… Puis inversez les rôles.",
          "Esconda un objeto y guíe a su hijo o hija: dos pasos adelante, un cuarto de vuelta a la izquierda… Luego cambien de papel."
        ),
        Patterns:pick(
          "Clap a rhythm twice. Let your child continue it, then swap roles.",
          "Tapez deux fois le même rythme dans vos mains. À votre enfant de continuer, puis d’inventer un autre rythme.",
          "Aplauda dos veces el mismo ritmo. Su hijo o hija lo continúa y luego inventa otro ritmo."
        ),
        Analogies:pick(
          "Shoes go on feet. What goes on hands? Ask what links the two pairs.",
          "On met des chaussures aux pieds. Que met-on aux mains ? Cherchez ensemble ce qui relie les deux paires.",
          "Los zapatos van en los pies. ¿Qué va en las manos? Busquen juntos qué relaciona los dos pares."
        ),
        Categories:pick(
          "Sort objects by shape, then by use. Which ones changed groups?",
          "Triez des objets selon leur forme, puis selon leur usage. Lesquels ont changé de groupe ?",
          "Clasifiquen objetos por su forma y luego por su uso. ¿Cuáles cambiaron de grupo?"
        ),
        Logic:pick(
          "Hide a toy in one of three places. Give two clues that rule out one place each.",
          "Choisissez trois cachettes et placez un jouet dans l’une d’elles. Donnez deux indices qui éliminent chacun une cachette.",
          "Elija tres escondites y ponga un juguete en uno de ellos. Dé dos pistas que descarten cada una un escondite."
        ),
      },
      adaptiveRule:pick(
        "After two finished games of the same type, grade and difficulty, suggest one step up for two scores of 85% or more, or one down for two scores below 60%. Players can always choose.",
        "Le jeu compare deux parties terminées dans les mêmes conditions (niveau, mode et difficulté). Deux scores d’au moins 85 % ? Il propose de passer à la difficulté supérieure. Deux scores inférieurs à 60 % ? Il suggère une difficulté plus facile. Votre enfant garde le choix.",
        "El juego compara dos partidas terminadas en las mismas condiciones (grado, modo y dificultad). ¿Dos puntajes de al menos 85\u00a0%? Propone subir de dificultad. ¿Dos puntajes de menos de 60\u00a0%? Sugiere una dificultad más fácil. Su hijo o hija siempre puede elegir."
      ),
      adaptiveFailed:pick("Could not save this setting.", "Réglage non enregistré.", "No se pudo guardar este ajuste."),
      adaptive:pick("Suggest a difficulty", "Suggérer une difficulté", "Sugerir una dificultad"),
      print:pick("Print", "Imprimer", "Imprimir"),
      printReport:pick("Print report", "Imprimer le bilan", "Imprimir el informe"),
      gradeName:pick("Grade", "Niveau", "Grado"),
      difficulty:pick("Difficulty", "Difficulté", "Dificultad"),
      empty:pick(
        "No results for this grade and difficulty yet. Reports start with the first game finished in this version.",
        "Pas encore de bilan pour ce niveau et cette difficulté. Le bilan commence à la première partie terminée avec cette version.",
        "Todavía no hay resultados para este grado y esta dificultad. El informe empieza con la primera partida terminada en esta versión."
      ),
      correctAnswers:pick("correct answers", "bonnes réponses", "respuestas correctas"),
      noAnswers:pick("No answers", "Aucune réponse", "Sin respuestas"),
      unanswered:pick("Unanswered: ", "Sans réponse : ", "Sin responder: "),
      games:pick("Games: ", "Parties : ", "Partidas: "),
      scope:pick(
        "From the last 20 games per grade. Bars exclude unanswered questions. Tips use at least three answers per skill.",
        "Sur les 20 dernières parties par niveau. Les questions sans réponse ne sont pas comptées dans les barres. Les conseils s’appuient sur au moins trois réponses par compétence.",
        "De las últimas 20 partidas por grado. Las barras no cuentan las preguntas sin responder. Los consejos usan al menos tres respuestas por habilidad."
      ),
      progress:pick("Progress", "Bilan", "Informe"),
      settings:pick("Settings", "Réglages", "Ajustes"),
      suggested:pick("Suggested", "Suggestion", "Sugerencia"),
      today:pick("Today’s mission", "Mission du jour", "Misión del día"),
      todayDone:pick("Mission complete!", "Mission accomplie !", "¡Misión cumplida!"),
      earned:pick("Earned: ", "Gagné : ", "Ganado: "),
      locked:pick("Locked: ", "À gagner : ", "Por ganar: "),
      keepsakes:pick("Stamps", "Tampons", "Sellos"),
      starCount:pick(
        (n,max)=>n+" of "+max+" stars",
        (n,max)=>n+(n>1?" étoiles sur ":" étoile sur ")+max,
        (n,max)=>n+" de "+max+" estrellas"
      ),
      levelUnknown:pick("Level not recorded", "Niveau non enregistré", "Nivel sin registrar"),
      scores:pick("Scores", "Scores", "Puntajes"),
      collection:pick("Collection", "Collection", "Colección"),
    },
    shapes:{
      "▲":pick("filled triangle", "triangle plein", "triángulo relleno"),
      "●":pick("filled circle", "disque plein", "círculo relleno"),
      "■":pick("filled square", "carré plein", "cuadrado relleno"),
      "◆":pick("filled diamond", "losange plein", "rombo relleno"),
      "△":pick("outline triangle", "triangle vide", "triángulo vacío"),
      "○":pick("outline circle", "cercle vide", "círculo vacío"),
      "□":pick("outline square", "carré vide", "cuadrado vacío"),
      "◇":pick("outline diamond", "losange vide", "rombo vacío"),
      "←":pick("left arrow", "flèche vers la gauche", "flecha hacia la izquierda"),
      "→":pick("right arrow", "flèche vers la droite", "flecha hacia la derecha"),
      "↓":pick("down arrow", "flèche vers le bas", "flecha hacia abajo"),
      "↑":pick("up arrow", "flèche vers le haut", "flecha hacia arriba"),
      "★":pick("star", "étoile", "estrella"),
      "?":pick("missing", "signe manquant", "símbolo que falta"),
    },
    speech:{
      nextGroup:pick(", next group, ", ", groupe suivant, ", ", siguiente grupo, "),
      nextRow:pick(", next row, ", ", ligne suivante, ", ", siguiente fila, "),
      row:pick(n=>"Row "+n, n=>"Ligne "+n, n=>"Fila "+n),
      empty:pick("empty", "case vide", "casilla vacía"),
      missingDigit:pick("missing digit followed by ", "chiffre manquant suivi de ", "cifra que falta seguida de "),
      missing:pick("missing", "élément manquant", "elemento que falta"),
      thenCue:pick(". Then: ", ". Puis : ", ". Luego: "),
      blank:pick("blank", "mot manquant", "palabra que falta"),
      pairBlank:pick("blank", "élément manquant", "elemento que falta"),
    },
  };
}

const en=edition("en");
const fr=edition("fr");
const es=edition("es");

const ui=Object.freeze({en,fr,es});
/** The interface strings for a language, falling back to English. */
export const strings=language=>Object.hasOwn(ui,language)?ui[language]:en;

// Kept for the authoring scripts, which import these names directly.
export const frLevels=fr.levels;
export const frModes=fr.modes;
export const labelSkill=(skill,language)=>strings(language).skills[skill]??skill;

function required(text){
  if(typeof text!=="string" || !text.trim())throw new Error("Missing translation");
  return text;
}

export function frenchQuestion(row){
  const fr=row.fr;
  const prompt=required(fr?.prompt);
  const choices=row.choices.map(({id})=>({id,text:required(fr.choices?.[id])}));
  if(new Set(choices.map(choice=>choice.text.trim())).size!==4)throw new Error("Duplicate translation");
  const stimulus=fr.stimulus===null && row.stimulus===null ? null : required(fr.stimulus);
  return {...row,language:"fr",prompt,choices,stimulus,explanation:required(fr.explanation)};
}

export function displayRun(run,language){
  if(language!=="fr")return run;
  const questions=run.questions.map(frenchQuestion);
  const answers=run.answers.map((answer,i)=>{
    const {fr,answerId,explanation}=questions[i];
    return {...answer,chosen:fr.choices[answer.choiceId],solution:fr.choices[answerId],explanation};
  });
  return {...run,questions,answers};
}

const fractions={"1/2":"un demi","1/3":"un tiers","1/4":"un quart"};
function frenchFraction(match,top,bottom){
  if(!bottom)return match;
  return fractions[match]??top+" sur "+bottom;
}

function spokenPairs(text,row){
  if(row.skill!=="Analogies" || !text.includes(" : "))return text;
  // An ordinary colon in a prompt or in the feedback label is a pause,
  // not part of a pair. Older questions embed a model inside guillemets.
  if(text.endsWith(row.prompt) || text===row.explanation){
    return text.replaceAll(/«([^«»]+)»/gu,(_,pair)=>"«"+pair.replaceAll(" : "," pour ")+"»");
  }
  return text.replaceAll(/(Réponse|Ton choix|Réponse attendue) : | : /gu,(match,label)=>label?match:" pour ");
}

export function frenchNotation(text,row){
  text=spokenPairs(text,row);
  if(/\bcode\b/i.test(row.prompt))text=text.replaceAll(/\b[A-Z]{2,}\b/g,word=>[...word].join(" "));
  if(text===row.stimulus)text=text.replaceAll("?","élément manquant");
  const paired=row.stimulus?.includes(":")&&!/horloge|heure|minutes?/i.test(row.prompt);
  return text.replaceAll(/(\d+)(?::(\d+|\?))?/g,(match,a,b)=>{
    if(!b)return match;
    if(paired||b.length!==2)return a+" pour "+b;
    return a+" h"+(b==="00"?"":" "+b);
  }).replaceAll(/_{3,}/g,"mot manquant")
    .replaceAll(/\b(\d+) (\d+)\/(\d+)\b/g,"$1 et $2 sur $3")
    .replaceAll(/(\d+)(?:\/(\d+))?/g,frenchFraction)
    .replaceAll(" + "," plus ").replaceAll(" - "," moins ").replaceAll(" = "," égale ")
    .replaceAll(" × "," fois ").replaceAll(" ÷ "," divisé par ")
    .replaceAll(/\((\d+(?: plus \d+)+)\)/g,"ouvrir la parenthèse $1 fermer la parenthèse");
}

const spanishFractions={"1/2":"un medio","1/3":"un tercio","1/4":"un cuarto"};
function spanishFraction(match,top,bottom){
  if(!bottom)return match;
  return spanishFractions[match]??top+" sobre "+bottom;
}

// A clock word in the prompt, as a whole word: "hora" but not "ahora" or "horario".
// (No lookbehind: older Safari versions reject it.)
const spanishClock=/(?:^|[^\p{L}])(?:reloj(?:es)?|horas?|minutos?)(?!\p{L})/iu;

// Spanish questions write a clock time as 3:15, with a clock word in the prompt;
// any other colon between numbers, in a stimulus or an answer choice, is a pair
// or ratio. An analogy pair has a spaced colon ("zapato : pie"); a label's colon
// has no space before it ("Respuesta: "). See docs/nova/spanish-style.md.
export function spanishNotation(text,row){
  const stimulus=text===row.stimulus;
  text=text.replaceAll(/[−–]\s*(?=\d)/g,"menos ");
  if(row.skill==="Analogies")text=text.replaceAll(" : "," es a ");
  // A spaced numeric pair is a ratio even when the prompt also mentions a clock.
  text=text.replaceAll(/(\d) : (?=[\d?])/g,"$1 es a ");
  if(/\bc[oó]digo\b/i.test(row.prompt))text=text.replaceAll(/\b[A-Z]{2,}\b/g,word=>[...word].join(" "));
  if(stimulus)text=text.replaceAll("?","elemento que falta");
  const clock=spanishClock.test(row.prompt);
  return text.replaceAll(/(\d+)(?::(\d+|\?))?/g,(match,a,b)=>{
    if(!b)return match;
    if(!clock||b.length!==2)return a+" es a "+b;
    return b==="00"?a+" en punto":a+" y "+Number(b);
  }).replaceAll(/_{3,}/g,"palabra que falta")
    .replaceAll(/\b(\d+) (\d+)\/(\d+)\b/g,"$1 y $2 sobre $3")
    .replaceAll(/(\d+)(?:\/(\d+))?/g,spanishFraction)
    .replaceAll(" + "," más ").replaceAll(" - "," menos ").replaceAll(" = "," es igual a ")
    .replaceAll(" × "," por ").replaceAll(" ÷ "," entre ")
    .replaceAll(/\((\d+(?: más \d+)+)\)/g,"abre paréntesis $1 cierra paréntesis");
}
