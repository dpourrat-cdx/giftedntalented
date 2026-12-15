export function routeFor(hash, worlds, active) {
  if (!hash || hash === "#/grades") return { page:"grades" };
  const home = { page:"grades", fallback:"grades" };
  const [prefix, page, id, option, ...extra] = hash.split("/");
  if (prefix !== "#") return home;
  if ((page === "play" || page === "results") && page === active && id === undefined) return {page};
  if(page==="practice" && option===undefined && worlds.some(w=>String(w.grade)===id)) {
    return {page:"practice",grade:Number(id),mode:"quick"};
  }
  if (page === "grade" && worlds.some(w => String(w.grade) === id)) {
    if (option !== undefined) return {page, grade:Number(id), fallback:"grade/"+id};
    return {page, grade:Number(id)};
  }
  return storyRoute(page,id,option,extra,worlds,home);
}

function storyRoute(page,id,option,extra,worlds,home){
  const world = worlds.find(w => w.id === id);
  if (!world || !["story","read","setup"].includes(page)) return home;
  const recover = {page:"story", world, fallback:"story/"+world.id};
  if (extra.length) return recover;
  if (page === "story" && option === undefined) return {page, world};
  if (page === "setup" && ["quick","full"].includes(option)) return {page, world, mode:option};
  if (page === "read" && /^[1-8]$/.test(option)) return {page, world, chapter:Number(option)-1};
  return recover;
}
