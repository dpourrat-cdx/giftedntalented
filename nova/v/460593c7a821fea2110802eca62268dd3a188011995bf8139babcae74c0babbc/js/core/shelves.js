// Slot order is part of the progression contract, not supplied by a URL or saved data.
const shelves = [
  ["enchanted-forest","dinosaur-island","runaway-sock","pancake-mountain","moon-under-my-bed"],
  ["underwater-kingdom","pirate-treasure","snow-globe-express","desk-drawer-grand-prix","midnight-mammoth"],
  ["space-mission","egyptian-pyramid","sky-buffalo","fold-mountain","monster-hotel"],
  ["dragon-academy","lost-civilization","eleven-minute-final","sunday-vanishing","glassback-whale"],
  ["time-machine","cyber-city","missing-reel","signal-under-ice","two-skies"]
];
export const gradeByWorld = Object.freeze(Object.fromEntries(
  shelves.flatMap((ids,i)=>ids.map(id=>[id,i+1]))
));

export function prerequisites(id) {
  const shelf=shelves[gradeByWorld[id]-1];
  if(!shelf)throw new Error("Unknown story");
  const index=shelf.indexOf(id);
  return index<2 ? [] : shelf.slice(0,index);
}

export function forGrades(grades,playable) {
  return Object.keys(gradeByWorld).filter(id=>grades.includes(gradeByWorld[id]) &&
    (playable || !prerequisites(id).length));
}
