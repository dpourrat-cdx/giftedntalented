import { asset } from "./views/dom.js";

let audio;
let cue;
let enabled = false;
let voices = new Set();
const timbres = {
  marimba:  {shape:"sine",     peak:.095, attack:.003, fade:.29, bend:.98,   glide:.07},
  drum:     {shape:"sine",     peak:.115, attack:.002, fade:.14, bend:.34,   glide:.07},
  harp:     {shape:"triangle", peak:.052, attack:.014, fade:.46, bend:1.012, glide:.24},
  concertina:{shape:"square",  peak:.022, attack:.026, fade:.21, bend:1.055, glide:.05},
  sine:     {shape:"sine",     peak:.07,  attack:.012},
  triangle: {shape:"triangle", peak:.09,  attack:.003, fade:.1,  bend:.77,   glide:.055},
  silk:     {shape:"triangle", peak:.066, attack:.035,           bend:1.025, glide:.18},
  spring:   {shape:"sine",     peak:.065, attack:.004, fade:.17, bend:1.5,   glide:.1},
  tick:     {shape:"square",   peak:.024, attack:.002, fade:.07, bend:.6,    glide:.038},
  pulse:    {shape:"sawtooth", peak:.032, attack:.008, fade:.24, bend:.5,    glide:.14},
};
export function toggleSound() {
  if (!enabled) {
    try {
      audio ??= new AudioContext();
      audio.resume().catch(()=>stopSound());
    } catch { return false; }
  } else stopSound();
  enabled=!enabled;
  return enabled;
}

export function stopSound() {
  cue?.abort();
  cue=null;
  for (const node of voices) node.stop();
  voices.clear();
}

// Don't download a sample until the player opts in. A late decode must not
// restart audio on a different page, after pausing or after muting.
export async function playCue(world, chapter) {
  if((!world.route && !world.motif) || !enabled || !audio || document.hidden)return;
  stopSound();
  const pending=new AbortController();
  cue=pending;
  const name=chapter===8?"motif":"cue-"+(chapter+1);
  try {
    const response=await fetch(asset("worlds/"+world.id+"/sound/"+name+".wav"),{signal:pending.signal});
    if(!response.ok)throw new Error("Unavailable cue");
    const buffer=await audio.decodeAudioData(await response.arrayBuffer());
    if(pending.signal.aborted || document.hidden)return;
    const player=audio.createBufferSource();
    player.buffer=buffer;
    player.connect(audio.destination);
    voices.add(player);
    player.onended=()=>voices.delete(player);
    player.start();
  } catch {
    if(!pending.signal.aborted)play(chapter===8?world.melody:[world.melody[chapter]],.12,world.wave);
  } finally {
    if(cue===pending)cue=null;
  }
}

export function play(notes, step=0.13, wave="sine") {
  if (!enabled || !audio || document.hidden) return;
  stopSound();
  const sound=timbres[wave];
  notes.forEach((note,i)=>{
    const player=audio.createOscillator();
    const gain=audio.createGain();
    const t=audio.currentTime+step*i;
    player.type=sound.shape;
    player.frequency.value=note;
    if(sound.bend){
      player.frequency.setValueAtTime(note,t);
      player.frequency.exponentialRampToValueAtTime(note*sound.bend,t+sound.glide);
    }
    gain.gain.setValueAtTime(0,t);
    gain.gain.linearRampToValueAtTime(sound.peak,t+sound.attack);
    gain.gain.exponentialRampToValueAtTime(.0001,t+(sound.fade??step*2.2));
    player.connect(gain).connect(audio.destination);
    player.onended=()=>voices.delete(player);
    voices.add(player);
    player.start(t);
    player.stop(t+Math.max(step*2.3,(sound.fade??0)+.01));
  });
}
