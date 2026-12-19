// Interface text shared by the game and the separate story library.
// The library build ships this file, so keep game-only wording out of it
// (library build tests check this). Game text is in ./locale.js.
// Every language has exactly the same keys and kinds of value; a test checks it.

// A language is *defined* once its interface text is complete, and *offered*
// (in the picker, and as a saved choice) once its content is translated too.
// Spanish is offered alongside English and French.
export const languages=Object.freeze(["en","fr","es"]);
export const languageNames=Object.freeze({en:"English",fr:"Français",es:"Español"});
/** Whether players can choose this language. */
export const supported=code=>languages.includes(code);

const en={
  grade:n=>"Grade "+n,
  outOf:(n,total)=>n+" of "+total,
  back:"Back",
  close:"Close",
  tryAgain:"Try again",
  chooseGrade:"Choose grade",
  theEnd:"The end",
  changeStory:"Change story",
  parentsButton:"For parents",
  language:"Language",
  sound:["Turn sound on","Mute sound"],
  shelf:{
    comingSoon:"Coming soon",
    chooseGrade:"Choose your grade",
    chooseBook:"Choose a book",
  },
  book:{
    previousPage:"Previous page",
    readAgain:"Read again",
    nextPage:"Next page",
    seeEnding:"See the ending",
  },
  library:{
    skip:"Skip to content",
    loading:"Loading books...",
    loadingStory:"Loading story...",
    pageGone:"That page is no longer available.",
    bookFailed:"This book couldn't open",
    backToLibrary:"Back to the library",
    startFailed:"Nova Quest couldn't load",
    parentsTitle:"For parents",
    parents:["The Nova Quest library includes 25 illustrated stories in English, French and Spanish. Each book has eight chapters.",
      "You can switch languages without losing your place in the story."],
    privacyHeading:"Privacy",
    privacy:"No name or account is needed. The library does not save a reading history. This browser remembers your language choice when its settings allow.",
  },
};

const fr={
  grade:n=>"Niveau "+n,
  outOf:(n,total)=>n+" sur "+total,
  back:"Retour",
  close:"Fermer",
  tryAgain:"Réessayer",
  chooseGrade:"Choisir le niveau",
  theEnd:"Fin",
  changeStory:"Changer d’histoire",
  parentsButton:"Parents",
  language:"Langue",
  sound:["Activer le son","Couper le son"],
  shelf:{
    comingSoon:"Bientôt",
    chooseGrade:"Choisis ton niveau",
    chooseBook:"Choisis ton livre",
  },
  book:{
    previousPage:"Page précédente",
    readAgain:"Relire",
    nextPage:"Page suivante",
    seeEnding:"Lire la fin",
  },
  library:{
    skip:"Aller au contenu",
    loading:"Chargement…",
    loadingStory:"Chargement de l’histoire…",
    pageGone:"Cette page n’existe plus.",
    bookFailed:"Impossible d’ouvrir ce livre",
    backToLibrary:"Retour à la bibliothèque",
    startFailed:"Impossible d’ouvrir Nova Quest",
    parentsTitle:"Pour les parents",
    parents:["La bibliothèque de Nova Quest réunit 25 histoires illustrées en français, en anglais et en espagnol. Chaque livre compte huit chapitres.",
      "Vous pouvez changer de langue en cours de lecture. Le livre reste ouvert à la même page."],
    privacyHeading:"Vie privée",
    privacy:"Pas besoin de créer un compte ni de donner son nom. La bibliothèque ne garde pas d’historique de lecture. Si ses réglages le permettent, votre navigateur mémorise la langue choisie.",
  },
};

// Neutral Latin American Spanish: "tú" for the child, "usted" for parents.
// See docs/nova/spanish-style.md. Draft until a native speaker reviews it.
const es={
  grade:n=>"Grado "+n,
  outOf:(n,total)=>n+" de "+total,
  back:"Volver",
  close:"Cerrar",
  tryAgain:"Intentar de nuevo",
  chooseGrade:"Elegir grado",
  theEnd:"Fin",
  changeStory:"Cambiar de historia",
  parentsButton:"Familias",
  language:"Idioma",
  sound:["Activar el sonido","Silenciar"],
  shelf:{
    comingSoon:"Próximamente",
    chooseGrade:"Elige tu grado",
    chooseBook:"Elige un libro",
  },
  book:{
    previousPage:"Página anterior",
    readAgain:"Volver a leer",
    nextPage:"Página siguiente",
    seeEnding:"Leer el final",
  },
  library:{
    skip:"Ir al contenido",
    loading:"Cargando libros…",
    loadingStory:"Cargando la historia…",
    pageGone:"Esa página ya no está disponible.",
    bookFailed:"No se pudo abrir este libro",
    backToLibrary:"Volver a la biblioteca",
    startFailed:"No se pudo abrir Nova Quest",
    parentsTitle:"Para las familias",
    parents:["La biblioteca de Nova Quest reúne 25 historias ilustradas en español, francés e inglés. Cada libro tiene ocho capítulos.",
      "Puede cambiar de idioma sin perder la página de la historia."],
    privacyHeading:"Privacidad",
    privacy:"No hace falta crear una cuenta ni dar un nombre. La biblioteca no guarda un historial de lectura. Si la configuración lo permite, este navegador recuerda el idioma elegido.",
  },
};

const text=Object.freeze({en,fr,es});
/** Every language with complete interface text, offered or not. */
export const definedLanguages=Object.freeze(Object.keys(text));
/** A language code with complete interface text, falling back to English. */
export const known=code=>definedLanguages.includes(code)?code:"en";
/** The shared interface strings for a language, falling back to English. */
export const reading=language=>Object.hasOwn(text,language)?text[language]:en;
