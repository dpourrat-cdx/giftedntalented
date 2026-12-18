import { levels, modes, skills } from "./catalog.js";
import { definedLanguages, known, languageNames, languages, reading, supported } from "./text.js";
export { definedLanguages, known, languageNames, languages, supported };

// The learning record always uses the original item, option and skill IDs.
// Only presentation changes when a player switches editions.

// Every game interface string, by language, on top of the shared strings in
// ./text.js. Each language has exactly the same keys and the same kind of value
// (text or function); a test enforces this. English is the fallback for an
// unknown language. To add a language, add it to ./text.js and add a complete
// entry here.
const en={
  ...reading("en"),
  levels,modes,
  skills:Object.fromEntries(skills.map(skill=>[skill,skill])),
  levelHints:{standard:"One idea at a time",advanced:"Connect two ideas","gifted-challenge":"Work through several clues"},
  cancel:"Cancel",
  voice:["Read page aloud","Pause reading","Resume reading","Replay reading","Stop reading","Reading unavailable."],
  app:{
    skip:"Skip to adventure",
    pause:"Pause",
    loading:"Loading adventures...",
    loadingStory:"Loading story...",
    loadingPuzzles:"Loading puzzles...",
    waking:"The puzzle server is waking up. This can take about a minute.",
    startFailed:"Nova Quest couldn't load",
    adventure:"Adventure",
    saveSuperseded:"This game continued in another tab. Your answers here won't be saved.",
    saveRemoved:"This player was removed. This game won't be saved.",
    saveCleared:"Scores were cleared on this device. This game won't be saved.",
    saveFailed:"Could not save your game. Keep this tab open.",
    progressSaved:"Progress saves in this browser.",
    replacesSaved:"A new game replaces your saved game at that difficulty.",
    myScores:"My scores",
    backToGame:"Back to game",
    backToAdventure:"Back to adventure",
    routeUnavailable:"Finish the earlier Full Adventures to unlock this story.",
    routeLocked:"Finish this story's Full Adventure to unlock Story Only.",
    routeExpired:"That guest run has ended. Start a new one.",
    routeMissing:"That page isn't available. Choose an adventure here.",
    storyFailed:"This adventure couldn't load",
    storyFailedHelp:"Choose another adventure or try again.",
    puzzlesUnavailable:"Puzzles unavailable",
    puzzlesUnavailableHelp:"Check your connection and try again. If the puzzles have changed, refresh before your next run.",
    readerUnlocked:"Story Only unlocked!",
    readerLocked:"Finish Full Adventure to unlock Story Only.",
  },
  pause:{
    leave:quick=>"Leave "+(quick?"practice":"adventure"),
    leaveTitle:quick=>"Leave this "+(quick?"practice":"adventure")+"?",
    paused:quick=>quick?"Practice paused":"Adventure paused",
    resume:quick=>"Back to "+(quick?"practice":"adventure"),
    saved:"Your progress is saved on this device.",
    unsaved:"Leaving will end this run. Your guest answers won't be saved.",
  },
  stories:{
    pickAdventure:"Pick your adventure",
    finishFirstTwo:"Finish stories 1 and 2",
    finishStory:n=>"Finish story "+n,
    storyComplete:n=>"Story "+n+" complete",
    locked:"Locked. ",
    completed:(done,total)=>done+" of "+total+" complete",
    practiceCount:()=>"8 puzzles",
  },
  setup:{
    modeCopy:{full:"A story in 8 chapters, 64 puzzles and 5 possible endings",reader:"About 10 minutes without puzzles"},
    // The full adventure's description when its puzzles stay in English.
    fullEnglishPuzzles:"A story in 8 chapters, 64 puzzles and 5 possible endings",
    readerTask:"Finish Full Adventure to unlock",
    inReview:"Puzzles in review",
    chooseChallenge:"Choose your challenge",
    startAdventure:"Start adventure",
    startPractice:"Start practice",
    guestWarning:"Guest play. Refreshing ends your run.",
    practiceSummary:"8 puzzles, one per skill",
    timer:"32-minute timer",
  },
  play:{
    seeResults:"See results",
    speaker:name=>name+"’s side",
    answered:"Questions answered",
    number:(n,total)=>"Puzzle "+n+" of "+total,
    right:"That's right!",
    retry:"Let's work it out",
    map:"Map",
    nextPuzzle:"Next puzzle",
    continue:"Continue",
    nextChapter:"Next chapter",
    seeEnding:"See the ending",
    revisit:heading=>"Revisit "+heading,
    backToFeedback:"Back to feedback",
    answer:solution=>"Answer: "+solution,
    wrongAnswer:(chosen,solution)=>"You chose "+chosen+". The answer is "+solution+".",
  },
  results:{
    yourChoice:"Your choice: ",
    unanswered:"Unanswered",
    answer:"Answer: ",
    nextStory:"New adventure unlocked",
    readerUnlocked:"Story Only unlocked",
    readStory:"Read the story",
    playAgain:"Play again",
    chooseActivity:"Choose activity",
    print:"Print results",
    timeUp:"Time's up",
    score:(correct,total)=>correct+" out of "+total+" correct",
    counts:({answered,unanswered})=>answered+" answered, "+unanswered+" unanswered",
    review:missed=>"Review missed puzzles ("+missed+")",
  },
  scores:{
    resume:"Resume",
    score:" · Score: ",
    quickPractice:"Quick Practice",
    last:"Last: ",
    best:"Best: ",
    empty:"No scores on this device yet.",
    clearDone:"Scores and unfinished games cleared.",
    clearFailed:"Could not clear scores.",
    confirmClear:"Yes, clear",
    clearPlayer:"Clear scores, reports and unfinished games for this player only? Their books will stay unlocked.",
    clearBrowser:"Clear scores and unfinished games in this browser? Unlocked books will stay available.",
    clear:"Clear scores and saved games",
    player:"Player: ",
  },
  players:{
    player:n=>"Player "+n,
    // A default label that no nickname can match (nicknames allow no "#").
    playerAlternate:n=>"Player #"+n,
    picture:"Your picture",
    remove:"Remove player",
    removeConfirm:"Remove this player, their scores, games and unlocked books from this browser?",
    removeFailed:"Could not remove this player.",
    removeButton:"Remove",
    nickname:"Nickname (optional)",
    duplicate:"Choose a different nickname or, if you leave it blank, another picture.",
    invalid:"Choose up to 16 letters, without contact details.",
    saveFailed:"Could not save the player in this browser.",
    save:"Save player",
    whoIsPlaying:"Who’s playing?",
    unavailable:"Player unavailable.",
    edit:"Edit player",
    add:"New player",
    editName:name=>"Edit "+name,
    addButton:"Add player",
    shared:"Players are shared in this browser. No account or password.",
    switchTo:name=>"Switch player: "+name,
  },
  parents:{
    title:"For parents",
    close:"Back to adventure",
    readingCode:"Reading code",
    codeMismatch:"That code didn’t match. Try again.",
    readingUnavailable:"Reading is unavailable. Try again.",
    readAll:"Read all 25 books",
    readingHelp:"Opens the books in this tab without changing game progress.",
    intro:()=>"Nova Quest is a collection of story puzzles for grades 1 to 5. Practice words, math, visual reasoning, spatial thinking, patterns, analogies, categories and logic.",
    paceHeading:"Choose a pace",
    pace:{
      normal:"Quick Practice has eight puzzles without a story. Full Adventure has eight puzzles per chapter and an optional 32-minute timer. Your score selects one of five endings. Finish all eight chapters at any difficulty to unlock that book in Story Only. Finish the first two adventures in a grade in either order. Then each new adventure opens the next.",
      alternate:"This reading preview has no puzzles or scores.",
    },
    privacyHeading:"Privacy and progress",
    online:"Our server checks answers online. To select questions and resume games, it also receives game settings, random game and request IDs, question references and previous answers. No name or email is required. Saved scores, reports and books stay in this browser on this site.",
    privacy:{
      normal:"This browser remembers unlocked stories and their latest endings for everyone using this profile. Clearing site data resets them.",
      alternate:"Storage is unavailable. New books may only stay unlocked until you refresh or close this tab.",
    },
    profiles:"This browser keeps separate scores, unfinished games and books for each player. Anyone using it can switch players. Don’t use real names. After a game we keep skill totals and question IDs for the report and to avoid repeats, not individual answers.",
    safari:"After seven days of Safari use without interaction with this site, Safari may clear scores, unfinished games and unlocked books.",
    closing:{
      bilingual:"Profiles stay on this device and do not sync across browsers. Clearing site data or using private browsing can remove progress. Scores are for practice, not a rating of ability.",
      saved:"This browser saves scores and unfinished games for everyone using this profile. Individual answers are removed when a game ends. No name is needed. Scores are for practice only.",
      guest:"This browser remembers your language choice when possible. No player name is needed. Answers and scores stay in this tab's memory. Refreshing ends the run. Results are for practice, not a rating of ability.",
    },
  },
  report:{
    section:"Section",
    notYet:"Not yet",
    practiceRounds:"Practice rounds",
    adventures:"Adventures",
    trend:(which,scores)=>which+": "+scores,
    strength:"Strength: ",
    practice:"Try together: ",
    tips:{
      Verbal:"Pick a word in a story. Can you replace it without changing the meaning?",
      Math:"Put seven coins in one pile and three in another. How many would you move to make the piles equal?",
      Nonverbal:"Arrange four shapes. Have your child look away, then turn one. Which one changed?",
      Spatial:"Take turns giving directions to a hidden object: two steps ahead, one turn to the left.",
      Patterns:"Clap a rhythm twice. Let your child continue it, then swap roles.",
      Analogies:"Shoes go on feet. What goes on hands? Ask what links the two pairs.",
      Categories:"Sort objects by shape, then by use. Which ones changed groups?",
      Logic:"Hide a toy in one of three places. Give two clues that rule out one place each.",
    },
    adaptiveRule:"After two finished games of the same type, grade and difficulty, suggest one step up for two scores of 85% or more, or one down for two scores below 60%. Players can always choose.",
    adaptiveFailed:"Could not save this setting.",
    adaptive:"Suggest a difficulty",
    print:"Print",
    printReport:"Print report",
    gradeName:"Grade",
    difficulty:"Difficulty",
    empty:"No results for this grade and difficulty yet. Reports start with the first game finished in this version.",
    correctAnswers:"correct answers",
    noAnswers:"No answers",
    unanswered:"Unanswered: ",
    games:"Games: ",
    scope:"From the last 20 games per grade. Bars exclude unanswered questions. Tips use at least three answers per skill.",
    progress:"Progress",
    settings:"Settings",
    suggested:"Suggested",
    todayTask:"Finish a practice round or an adventure.",
    today:"Today’s mission",
    todayDone:"Mission complete!",
    earned:"Earned: ",
    locked:"Locked: ",
    keepsakes:"Keepsakes",
    scores:"Scores",
    collection:"Collection",
  },
  shapes:{ "▲":"filled triangle", "●":"filled circle", "■":"filled square", "◆":"filled diamond",
    "△":"outline triangle", "○":"outline circle", "□":"outline square", "◇":"outline diamond",
    "←":"left arrow", "→":"right arrow", "↓":"down arrow", "↑":"up arrow", "★":"star", "?":"missing" },
  speech:{
    nextGroup:", next group, ",
    nextRow:", next row, ",
    row:n=>"Row "+n,
    empty:"empty",
    missingDigit:"missing digit followed by ",
    missing:"missing",
    then:". Then: ",
    // A blank, and how a blank inside an analogy pair is read.
    blank:"blank",
    pairBlank:"blank",
  },
};

const fr={
  ...reading("fr"),
  levels:{standard:"Standard",advanced:"Avancé","gifted-challenge":"Grand défi"},
  modes:{quick:"Entraînement",full:"Aventure complète",reader:"Lecture seule"},
  skills:{
    Verbal:"Vocabulaire",Math:"Mathématiques",Nonverbal:"Raisonnement visuel",
    Spatial:"Repérage dans l’espace",Patterns:"Suites",Analogies:"Analogies",
    Categories:"Classement",Logic:"Logique",
  },
  levelHints:{standard:"Une idée à la fois",advanced:"Relie deux idées","gifted-challenge":"Combine plusieurs indices"},
  cancel:"Annuler",
  voice:["Écouter la page","Mettre en pause","Reprendre la lecture","Recommencer la lecture","Arrêter la lecture","Lecture indisponible."],
  app:{
    skip:"Aller au jeu",
    pause:"Pause",
    loading:"Chargement…",
    loadingStory:"Chargement de l’histoire…",
    loadingPuzzles:"Chargement des questions…",
    waking:"Le serveur de questions se réveille. Cela peut prendre une minute.",
    startFailed:"Impossible d’ouvrir Nova Quest",
    adventure:"Aventure",
    saveSuperseded:"La partie a continué dans un autre onglet. Ici, tes réponses ne seront plus enregistrées.",
    saveRemoved:"Ce profil a été supprimé. Cette partie ne sera pas enregistrée.",
    saveCleared:"Les scores ont été effacés sur cet appareil. Cette partie ne sera pas enregistrée.",
    saveFailed:"Enregistrement impossible. Garde cet onglet ouvert.",
    progressSaved:"Ta progression est enregistrée dans ce navigateur.",
    replacesSaved:"Une nouvelle partie remplace la partie en cours de même difficulté.",
    myScores:"Mes scores",
    backToGame:"Retour au jeu",
    backToAdventure:"Retour à l’aventure",
    routeUnavailable:"Termine les aventures précédentes pour débloquer cette histoire.",
    routeLocked:"Termine l’aventure complète pour débloquer ce livre.",
    routeExpired:"Cette partie est terminée. Commence une nouvelle partie.",
    routeMissing:"Cette page est indisponible. Choisis une aventure ici.",
    storyFailed:"Impossible de charger cette aventure",
    storyFailedHelp:"Choisis une autre aventure ou réessaie.",
    puzzlesUnavailable:"Questions indisponibles",
    puzzlesUnavailableHelp:"Vérifie ta connexion et réessaie. Si les questions ont changé, actualise la page avant de rejouer.",
    readerUnlocked:"Lecture débloquée\u00a0!",
    readerLocked:"Termine l’aventure complète pour débloquer ce livre.",
  },
  pause:{
    leave:quick=>"Quitter "+(quick?"l’entraînement":"l’aventure"),
    leaveTitle:quick=>"Quitter "+(quick?"l’entraînement":"l’aventure")+" ?",
    paused:quick=>quick?"Entraînement en pause":"Aventure en pause",
    resume:quick=>"Reprendre "+(quick?"l’entraînement":"l’aventure"),
    saved:"Ta partie est enregistrée sur cet appareil.",
    unsaved:"Si tu quittes la partie, tes réponses ne seront pas conservées.",
  },
  stories:{
    pickAdventure:"Choisis ton aventure",
    finishFirstTwo:"Termine les histoires 1 et 2",
    finishStory:n=>"Termine l’histoire "+n,
    storyComplete:n=>"Histoire "+n+" terminée",
    locked:"Verrouillée. ",
    completed:(done,total)=>done+" / "+total+" terminées",
    practiceCount:bilingual=>bilingual?"8 questions":"8 questions en anglais",
  },
  setup:{
    modeCopy:{full:"8 chapitres, 64 questions et 5 fins possibles",reader:"Environ 10 minutes, sans questions"},
    fullEnglishPuzzles:"8 chapitres, 64 questions en anglais et 5 fins possibles",
    readerTask:"Termine l’aventure complète pour lire le livre",
    inReview:"Questions en cours de révision",
    chooseChallenge:"Choisis ta difficulté",
    startAdventure:"Commencer",
    startPractice:"Commencer l’entraînement",
    guestWarning:"Actualiser la page met fin à la partie.",
    practiceSummary:"8 questions, une par compétence",
    timer:"Chronomètre de 32\u00a0minutes",
  },
  play:{
    seeResults:"Voir les résultats",
    speaker:name=>name+" raconte",
    answered:"Questions traitées",
    number:(n,total)=>"Question "+n+" sur "+total,
    right:"Bravo !",
    retry:"Voyons la solution",
    map:"Carte",
    nextPuzzle:"Question suivante",
    continue:"Continuer",
    nextChapter:"Chapitre suivant",
    seeEnding:"Voir la fin",
    revisit:heading=>"Revoir : "+heading,
    backToFeedback:"Retour à la réponse",
    answer:solution=>"Réponse : "+solution,
    wrongAnswer:(chosen,solution)=>"Ton choix\u00a0: "+chosen.replace(/[.]$/,"")+". Réponse attendue\u00a0: "+solution.replace(/[.]$/,"")+".",
  },
  results:{
    yourChoice:"Ton choix : ",
    unanswered:"Sans réponse",
    answer:"Réponse : ",
    nextStory:"Nouvelle aventure débloquée",
    readerUnlocked:"Lecture débloquée",
    readStory:"Lire l’histoire",
    playAgain:"Rejouer",
    chooseActivity:"Changer d’activité",
    print:"Imprimer",
    timeUp:"Temps écoulé",
    score:(correct,total)=>"Résultat\u00a0: "+correct+"\u00a0sur\u00a0"+total,
    counts:({answered,unanswered})=>{
      if(!unanswered)return "Tu as répondu à toutes les questions.";
      const count=unanswered===1?"Une question":unanswered+" questions";
      return answered+" réponse"+(answered>1?"s":"")+". "+count+" sans réponse.";
    },
    review:missed=>"Revoir les questions à retravailler ("+missed+")",
  },
  scores:{
    resume:"Reprendre",
    score:" · Score : ",
    quickPractice:"Entraînement",
    last:"Dernier score : ",
    best:"Record : ",
    empty:"Pas encore de score sur cet appareil.",
    clearDone:"Scores et parties en cours effacés.",
    clearFailed:"Effacement impossible.",
    confirmClear:"Oui, effacer",
    clearPlayer:"Effacer les scores, le bilan et les parties en cours de ce profil uniquement ? Les livres resteront débloqués.",
    clearBrowser:"Effacer les scores et les parties en cours de ce navigateur ? Les livres débloqués resteront disponibles.",
    clear:"Effacer les scores et les parties",
    player:"Profil : ",
  },
  players:{
    player:n=>"Joueur "+n,
    playerAlternate:n=>"Joueur n°\u00a0"+n,
    picture:"Ton portrait",
    remove:"Supprimer le profil",
    removeConfirm:"Supprimer ce profil, ses scores, ses parties et ses livres débloqués de ce navigateur ?",
    removeFailed:"Impossible de supprimer ce profil.",
    removeButton:"Supprimer",
    nickname:"Pseudo (facultatif)",
    duplicate:"Choisis un autre pseudo ou, si tu n’en mets pas, un autre portrait.",
    invalid:"Choisis un pseudo de 16 lettres maximum, sans coordonnées.",
    saveFailed:"Impossible d’enregistrer le profil dans ce navigateur.",
    save:"Enregistrer",
    whoIsPlaying:"Qui joue ?",
    unavailable:"Profil indisponible.",
    edit:"Modifier le profil",
    add:"Nouveau profil",
    editName:name=>"Modifier le profil de "+name,
    addButton:"Ajouter un profil",
    shared:"Les profils sont partagés sur ce navigateur, sans compte ni mot de passe.",
    switchTo:name=>"Changer de profil : "+name,
  },
  parents:{
    title:"Pour les parents",
    close:"Retour",
    readingCode:"Code de lecture",
    codeMismatch:"Ce code est incorrect. Réessayez.",
    readingUnavailable:"Lecture indisponible. Réessayez.",
    readAll:"Lire les 25 livres",
    readingHelp:"Ouvre les livres dans cet onglet, sans modifier la progression.",
    intro:bilingual=>bilingual?"Les histoires, les questions et les explications sont disponibles en français et en anglais. Vous pouvez changer de langue en cours de partie.":"Nova Quest propose des histoires en français et en anglais pour les cinq premières années du primaire. Les questions et les explications restent en anglais.",
    paceHeading:"À chacun son rythme",
    pace:{
      normal:"L’entraînement propose huit questions, sans histoire. L’aventure complète compte huit chapitres de huit questions. Le chronomètre de 32 minutes est facultatif. Selon son score, votre enfant découvre l’une des cinq fins. Une fois l’aventure terminée, le livre est débloqué, quelle que soit la difficulté choisie. Les deux premières aventures de chaque niveau se jouent dans l’ordre de votre choix. Les suivantes se débloquent une à une.",
      alternate:"Cet aperçu de lecture ne contient ni questions ni résultats.",
    },
    privacyHeading:"Confidentialité et progression",
    online:"Notre serveur vérifie les réponses en ligne. Pour choisir les questions et reprendre une partie, il reçoit aussi les réglages du jeu, les identifiants aléatoires de la partie et des requêtes, les références des questions et les réponses précédentes. Aucun nom ni aucune adresse électronique ne sont nécessaires. Les scores enregistrés, les bilans et les livres restent dans ce navigateur, sur ce site.",
    privacy:{
      normal:"Les personnes qui utilisent le même profil de navigateur ont accès aux mêmes livres débloqués et à la dernière fin obtenue pour chacun. Effacer les données du site supprime cette progression.",
      alternate:"Le navigateur ne peut pas enregistrer la progression. Si vous actualisez la page ou fermez cet onglet, les livres risquent de se verrouiller à nouveau.",
    },
    profiles:"Ce navigateur conserve les scores, les parties en cours et les livres débloqués de chaque profil. Toute personne qui utilise ce navigateur peut changer de profil. N’indiquez pas de vrai nom. À la fin d’une partie, les réponses sont effacées. Les résultats par compétence servent au bilan. Le jeu mémorise les numéros des questions déjà posées pour éviter les répétitions.",
    safari:"Après sept jours d’utilisation de Safari sans interaction avec ce site, Safari peut effacer les scores, les parties en cours et les livres débloqués.",
    closing:{
      bilingual:"Les profils ne sont pas synchronisés entre appareils. La progression peut être perdue en navigation privée ou si vous effacez les données du site. Les résultats servent à s’entraîner, pas à évaluer les capacités.",
      saved:"Ce navigateur conserve les scores et les réponses des parties en cours pour tous les utilisateurs de ce profil. Les réponses sont effacées à la fin de chaque partie. Aucun nom n’est demandé.",
      guest:"Si ses réglages le permettent, votre navigateur mémorise la langue choisie. Aucun nom n’est demandé. Les réponses et le résultat exact restent en mémoire dans cet onglet. Actualiser la page met fin à la partie. Les résultats servent à s’entraîner, pas à évaluer les capacités.",
    },
  },
  report:{
    section:"Rubrique",
    notYet:"À venir",
    practiceRounds:"Entraînements",
    adventures:"Aventures",
    trend:(which,scores)=>which+" : "+scores,
    strength:"Point fort : ",
    practice:"À travailler : ",
    tips:{
      Verbal:"Choisissez un mot dans une histoire. Par quel autre mot peut-on le remplacer sans changer le sens de la phrase ?",
      Math:"Faites un tas de sept pièces et un autre de trois. Combien de pièces faut-il déplacer pour en avoir autant de chaque côté ?",
      Nonverbal:"Disposez quatre formes sur la table. Demandez à votre enfant de fermer les yeux et faites pivoter une des formes. Laquelle a changé de position ?",
      Spatial:"Cachez un objet et guidez votre enfant : deux pas en avant, un quart de tour à gauche… Puis inversez les rôles.",
      Patterns:"Tapez deux fois le même rythme dans vos mains. À votre enfant de continuer, puis d’inventer un autre rythme.",
      Analogies:"On met des chaussures aux pieds. Que met-on aux mains ? Cherchez ensemble ce qui relie les deux paires.",
      Categories:"Triez des objets selon leur forme, puis selon leur usage. Lesquels ont changé de groupe ?",
      Logic:"Choisissez trois cachettes et placez un jouet dans l’une d’elles. Donnez deux indices qui éliminent chacun une cachette.",
    },
    adaptiveRule:"Le jeu compare deux parties terminées dans les mêmes conditions (niveau, mode et difficulté). Deux scores d’au moins 85 % ? Il propose de passer à la difficulté supérieure. Deux scores inférieurs à 60 % ? Il suggère une difficulté plus facile. Votre enfant garde le choix.",
    adaptiveFailed:"Réglage non enregistré.",
    adaptive:"Suggérer une difficulté",
    print:"Imprimer",
    printReport:"Imprimer le bilan",
    gradeName:"Niveau",
    difficulty:"Difficulté",
    empty:"Pas encore de bilan pour ce niveau et cette difficulté. Le bilan commence à la première partie terminée avec cette version.",
    correctAnswers:"bonnes réponses",
    noAnswers:"Aucune réponse",
    unanswered:"Sans réponse : ",
    games:"Parties : ",
    scope:"Sur les 20 dernières parties par niveau. Les questions sans réponse ne sont pas comptées dans les barres. Les conseils s’appuient sur au moins trois réponses par compétence.",
    progress:"Bilan",
    settings:"Réglages",
    suggested:"Suggestion",
    todayTask:"Termine un entraînement ou une aventure.",
    today:"Mission du jour",
    todayDone:"Mission accomplie !",
    earned:"Gagné : ",
    locked:"À gagner : ",
    keepsakes:"Souvenirs",
    scores:"Scores",
    collection:"Collection",
  },
  shapes:{ "▲":"triangle plein", "●":"disque plein", "■":"carré plein", "◆":"losange plein",
    "△":"triangle vide", "○":"cercle vide", "□":"carré vide", "◇":"losange vide",
    "←":"flèche vers la gauche", "→":"flèche vers la droite", "↓":"flèche vers le bas", "↑":"flèche vers le haut", "★":"étoile", "?":"signe manquant" },
  speech:{
    nextGroup:", groupe suivant, ",
    nextRow:", ligne suivante, ",
    row:n=>"Ligne "+n,
    empty:"case vide",
    missingDigit:"chiffre manquant suivi de ",
    missing:"élément manquant",
    then:". Puis : ",
    blank:"mot manquant",
    pairBlank:"élément manquant",
  },
};

// Neutral Latin American Spanish: "tú" for the child, "usted" for parents.
// See docs/nova/spanish-style.md. Draft until a native speaker reviews it.
const es={
  ...reading("es"),
  levels:{standard:"Estándar",advanced:"Avanzado","gifted-challenge":"Gran desafío"},
  modes:{quick:"Práctica rápida",full:"Aventura completa",reader:"Solo lectura"},
  skills:{
    Verbal:"Vocabulario",Math:"Matemáticas",Nonverbal:"Razonamiento visual",
    Spatial:"Orientación espacial",Patterns:"Secuencias",Analogies:"Analogías",
    Categories:"Clasificación",Logic:"Lógica",
  },
  levelHints:{standard:"Una idea a la vez",advanced:"Relaciona dos ideas","gifted-challenge":"Combina varias pistas"},
  cancel:"Cancelar",
  voice:["Escuchar la página","Pausar la lectura","Reanudar la lectura","Volver a empezar la lectura","Detener la lectura","Lectura no disponible."],
  app:{
    skip:"Ir al juego",
    pause:"Pausar",
    loading:"Cargando…",
    loadingStory:"Cargando la historia…",
    loadingPuzzles:"Cargando las preguntas…",
    waking:"El servidor de preguntas se está iniciando. Puede tardar un minuto.",
    startFailed:"No se pudo abrir Nova Quest",
    adventure:"Aventura",
    saveSuperseded:"La partida continuó en otra pestaña. Aquí tus respuestas ya no se guardarán.",
    saveRemoved:"Este perfil se eliminó. Esta partida no se guardará.",
    saveCleared:"Los puntajes se borraron en este dispositivo. Esta partida no se guardará.",
    saveFailed:"No se pudo guardar la partida. Deja esta pestaña abierta.",
    progressSaved:"Tu progreso se guarda en este navegador.",
    replacesSaved:"Una partida nueva reemplaza la partida guardada de esa dificultad.",
    myScores:"Mis puntajes",
    backToGame:"Volver al juego",
    backToAdventure:"Volver a la aventura",
    routeUnavailable:"Termina las aventuras anteriores para desbloquear esta historia.",
    routeLocked:"Termina la aventura completa para desbloquear este libro.",
    routeExpired:"Esta partida terminó. Empieza una nueva.",
    routeMissing:"Esta página no está disponible. Elige una aventura aquí.",
    storyFailed:"No se pudo cargar esta aventura",
    storyFailedHelp:"Elige otra aventura o vuelve a intentarlo.",
    puzzlesUnavailable:"Preguntas no disponibles",
    puzzlesUnavailableHelp:"Revisa tu conexión y vuelve a intentarlo. Si las preguntas cambiaron, actualiza la página antes de volver a jugar.",
    readerUnlocked:"¡Lectura desbloqueada!",
    readerLocked:"Termina la aventura completa para desbloquear este libro.",
  },
  pause:{
    leave:quick=>"Salir de "+(quick?"la práctica":"la aventura"),
    leaveTitle:quick=>"¿Salir de "+(quick?"la práctica":"la aventura")+"?",
    paused:quick=>quick?"Práctica en pausa":"Aventura en pausa",
    resume:quick=>"Volver a "+(quick?"la práctica":"la aventura"),
    saved:"Tu partida está guardada en este dispositivo.",
    unsaved:"Si sales de la partida, tus respuestas no se guardarán.",
  },
  stories:{
    pickAdventure:"Elige tu aventura",
    finishFirstTwo:"Termina las historias 1 y 2",
    finishStory:n=>"Termina la historia "+n,
    storyComplete:n=>"Historia "+n+" terminada",
    locked:"Bloqueada. ",
    completed:(done,total)=>done+" de "+total+" terminadas",
    practiceCount:bilingual=>bilingual?"8 preguntas":"8 preguntas en inglés",
  },
  setup:{
    modeCopy:{full:"8 capítulos, 64 preguntas y 5 finales posibles",reader:"Unos 10 minutos, sin preguntas"},
    fullEnglishPuzzles:"8 capítulos, 64 preguntas en inglés y 5 finales posibles",
    readerTask:"Termina la aventura completa para leer el libro",
    inReview:"Preguntas en revisión",
    chooseChallenge:"Elige tu dificultad",
    startAdventure:"Empezar",
    startPractice:"Empezar la práctica",
    guestWarning:"Si actualizas la página, la partida termina.",
    practiceSummary:"8 preguntas, una por habilidad",
    timer:"Cronómetro de 32\u00a0minutos",
  },
  play:{
    seeResults:"Ver los resultados",
    speaker:name=>"Cuenta "+name,
    answered:"Preguntas respondidas",
    number:(n,total)=>"Pregunta "+n+" de "+total,
    right:"¡Muy bien!",
    retry:"Veamos la solución",
    map:"Mapa",
    nextPuzzle:"Siguiente pregunta",
    continue:"Continuar",
    nextChapter:"Siguiente capítulo",
    seeEnding:"Ver el final",
    revisit:heading=>"Volver a ver: "+heading,
    backToFeedback:"Volver a la respuesta",
    answer:solution=>"Respuesta: "+solution,
    wrongAnswer:(chosen,solution)=>"Elegiste "+chosen.replace(/[.]$/,"")+". La respuesta es "+solution.replace(/[.]$/,"")+".",
  },
  results:{
    yourChoice:"Tu elección: ",
    unanswered:"Sin responder",
    answer:"Respuesta: ",
    nextStory:"Nueva aventura desbloqueada",
    readerUnlocked:"Lectura desbloqueada",
    readStory:"Leer la historia",
    playAgain:"Jugar de nuevo",
    chooseActivity:"Cambiar de actividad",
    print:"Imprimir",
    timeUp:"Se acabó el tiempo",
    score:(correct,total)=>"Resultado: "+correct+" de "+total,
    counts:({answered,unanswered})=>{
      if(!unanswered)return "Respondiste todas las preguntas.";
      const given=answered===1?"1 respuesta":answered+" respuestas";
      const open=unanswered===1?"Una pregunta":unanswered+" preguntas";
      return given+". "+open+" sin responder.";
    },
    review:missed=>"Repasar las preguntas a mejorar ("+missed+")",
  },
  scores:{
    resume:"Continuar",
    score:" · Puntaje: ",
    quickPractice:"Práctica rápida",
    last:"Último puntaje: ",
    best:"Récord: ",
    empty:"Todavía no hay puntajes en este dispositivo.",
    clearDone:"Se borraron los puntajes y las partidas en curso.",
    clearFailed:"No se pudieron borrar los puntajes.",
    confirmClear:"Sí, borrar",
    clearPlayer:"¿Borrar los puntajes, el informe y las partidas en curso solo de este perfil? Los libros seguirán desbloqueados.",
    clearBrowser:"¿Borrar los puntajes y las partidas en curso de este navegador? Los libros desbloqueados seguirán disponibles.",
    clear:"Borrar los puntajes y las partidas",
    player:"Perfil: ",
  },
  players:{
    player:n=>"Jugador "+n,
    playerAlternate:n=>"Jugador n.º "+n,
    picture:"Tu retrato",
    remove:"Eliminar el perfil",
    removeConfirm:"¿Eliminar este perfil, sus puntajes, sus partidas y sus libros desbloqueados de este navegador?",
    removeFailed:"No se pudo eliminar este perfil.",
    removeButton:"Eliminar",
    nickname:"Apodo (opcional)",
    duplicate:"Elige otro apodo o, si no pones ninguno, otro retrato.",
    invalid:"Elige un apodo de 16 letras como máximo, sin datos de contacto.",
    saveFailed:"No se pudo guardar el perfil en este navegador.",
    save:"Guardar",
    whoIsPlaying:"¿Quién juega?",
    unavailable:"Perfil no disponible.",
    edit:"Editar el perfil",
    add:"Nuevo perfil",
    editName:name=>"Editar el perfil de "+name,
    addButton:"Agregar un perfil",
    shared:"Los perfiles se comparten en este navegador, sin cuenta ni contraseña.",
    switchTo:name=>"Cambiar de perfil: "+name,
  },
  parents:{
    title:"Para las familias",
    close:"Volver",
    readingCode:"Código de lectura",
    codeMismatch:"Ese código no es correcto. Inténtelo de nuevo.",
    readingUnavailable:"La lectura no está disponible. Inténtelo de nuevo.",
    readAll:"Leer los 25 libros",
    readingHelp:"Abre los libros en esta pestaña sin cambiar el progreso del juego.",
    intro:bilingual=>bilingual?"Las historias, las preguntas y las explicaciones están disponibles en español, francés e inglés. Puede cambiar de idioma durante la partida.":"Nova Quest ofrece historias en español, francés e inglés para los grados 1 a 5. Las preguntas y las explicaciones siguen en inglés.",
    paceHeading:"A cada quien su ritmo",
    pace:{
      normal:"La práctica rápida tiene ocho preguntas, sin historia. La aventura completa tiene ocho capítulos de ocho preguntas y un cronómetro opcional de 32\u00a0minutos. Según su puntaje, su hijo o hija descubre uno de los cinco finales. Al terminar la aventura, en cualquier dificultad, se desbloquea el libro. Las dos primeras aventuras de cada grado se juegan en el orden que usted prefiera. Las siguientes se desbloquean una por una.",
      alternate:"Esta vista previa de lectura no tiene preguntas ni resultados.",
    },
    privacyHeading:"Privacidad y progreso",
    online:"Nuestro servidor comprueba las respuestas en línea. Para elegir las preguntas y reanudar una partida, también recibe la configuración del juego, identificadores aleatorios de la partida y de las solicitudes, referencias de las preguntas y respuestas anteriores. No se necesita nombre ni correo electrónico. Los puntajes guardados, los informes y los libros se conservan en este navegador, en este sitio.",
    privacy:{
      normal:"Las personas que usan el mismo perfil de navegador comparten los libros desbloqueados y el último final obtenido en cada uno. Borrar los datos del sitio elimina este progreso.",
      alternate:"El navegador no puede guardar el progreso. Si actualiza la página o cierra esta pestaña, los libros podrían volver a bloquearse.",
    },
    profiles:"Este navegador guarda por separado los puntajes, las partidas en curso y los libros desbloqueados de cada perfil. Cualquier persona que use este navegador puede cambiar de perfil. No use nombres reales. Al terminar una partida, las respuestas se borran. Los resultados por habilidad sirven para el informe. El juego recuerda los números de las preguntas ya hechas para evitar repeticiones.",
    safari:"Después de siete días de uso de Safari sin interactuar con este sitio, Safari puede borrar los puntajes, las partidas en curso y los libros desbloqueados.",
    closing:{
      bilingual:"Los perfiles no se sincronizan entre dispositivos. El progreso puede perderse en la navegación privada o si borra los datos del sitio. Los resultados sirven para practicar, no para evaluar capacidades.",
      saved:"Este navegador guarda los puntajes y las respuestas de las partidas en curso para todas las personas que usan este perfil. Las respuestas se borran al terminar cada partida. No se pide ningún nombre.",
      guest:"Si la configuración lo permite, este navegador recuerda el idioma elegido. No se pide ningún nombre. Las respuestas y el resultado exacto quedan en la memoria de esta pestaña. Actualizar la página termina la partida. Los resultados sirven para practicar, no para evaluar capacidades.",
    },
  },
  report:{
    section:"Sección",
    notYet:"Pendiente",
    practiceRounds:"Prácticas",
    adventures:"Aventuras",
    trend:(which,scores)=>which+": "+scores,
    strength:"Punto fuerte: ",
    practice:"Para practicar: ",
    tips:{
      Verbal:"Elija una palabra de una historia. ¿Con qué otra palabra se puede reemplazar sin cambiar el sentido de la oración?",
      Math:"Haga un montón de siete monedas y otro de tres. ¿Cuántas monedas hay que mover para que los dos montones queden iguales?",
      Nonverbal:"Coloque cuatro figuras sobre la mesa. Pida a su hijo o hija que cierre los ojos y gire una de las figuras. ¿Cuál cambió de posición?",
      Spatial:"Esconda un objeto y guíe a su hijo o hija: dos pasos adelante, un cuarto de vuelta a la izquierda… Luego cambien de papel.",
      Patterns:"Aplauda dos veces el mismo ritmo. Su hijo o hija lo continúa y luego inventa otro ritmo.",
      Analogies:"Los zapatos van en los pies. ¿Qué va en las manos? Busquen juntos qué relaciona los dos pares.",
      Categories:"Clasifiquen objetos por su forma y luego por su uso. ¿Cuáles cambiaron de grupo?",
      Logic:"Elija tres escondites y ponga un juguete en uno de ellos. Dé dos pistas que descarten cada una un escondite.",
    },
    adaptiveRule:"El juego compara dos partidas terminadas en las mismas condiciones (grado, modo y dificultad). ¿Dos puntajes de al menos 85\u00a0%? Propone subir de dificultad. ¿Dos puntajes de menos de 60\u00a0%? Sugiere una dificultad más fácil. Su hijo o hija siempre puede elegir.",
    adaptiveFailed:"No se pudo guardar este ajuste.",
    adaptive:"Sugerir una dificultad",
    print:"Imprimir",
    printReport:"Imprimir el informe",
    gradeName:"Grado",
    difficulty:"Dificultad",
    empty:"Todavía no hay resultados para este grado y esta dificultad. El informe empieza con la primera partida terminada en esta versión.",
    correctAnswers:"respuestas correctas",
    noAnswers:"Sin respuestas",
    unanswered:"Sin responder: ",
    games:"Partidas: ",
    scope:"De las últimas 20 partidas por grado. Las barras no cuentan las preguntas sin responder. Los consejos usan al menos tres respuestas por habilidad.",
    progress:"Informe",
    settings:"Ajustes",
    suggested:"Sugerencia",
    todayTask:"Termina una práctica o una aventura.",
    today:"Misión del día",
    todayDone:"¡Misión cumplida!",
    earned:"Ganado: ",
    locked:"Por ganar: ",
    keepsakes:"Recuerdos",
    scores:"Puntajes",
    collection:"Colección",
  },
  shapes:{ "▲":"triángulo relleno", "●":"círculo relleno", "■":"cuadrado relleno", "◆":"rombo relleno",
    "△":"triángulo vacío", "○":"círculo vacío", "□":"cuadrado vacío", "◇":"rombo vacío",
    "←":"flecha hacia la izquierda", "→":"flecha hacia la derecha", "↓":"flecha hacia abajo", "↑":"flecha hacia arriba", "★":"estrella", "?":"símbolo que falta" },
  speech:{
    nextGroup:", siguiente grupo, ",
    nextRow:", siguiente fila, ",
    row:n=>"Fila "+n,
    empty:"casilla vacía",
    missingDigit:"cifra que falta seguida de ",
    missing:"elemento que falta",
    then:". Luego: ",
    blank:"palabra que falta",
    pairBlank:"elemento que falta",
  },
};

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
  if(row.skill==="Analogies")text=text.replaceAll(" : "," es a ");
  if(/\bc[oó]digo\b/i.test(row.prompt))text=text.replaceAll(/\b[A-Z]{2,}\b/g,word=>[...word].join(" "));
  if(text===row.stimulus)text=text.replaceAll("?","elemento que falta");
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
