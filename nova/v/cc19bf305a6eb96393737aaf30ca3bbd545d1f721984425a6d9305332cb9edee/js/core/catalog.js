export const skills = Object.freeze([
  "Verbal", "Math", "Nonverbal", "Spatial", "Patterns", "Analogies", "Categories", "Logic",
]);

export const levels = Object.freeze({
  standard: "Standard",
  advanced: "Advanced",
  "gifted-challenge": "Gifted Challenge",
});

export const modes = Object.freeze({
  quick: "Quick Practice",
  full: "Full Adventure",
  reader: "Story Only",
});

export const chapterSize = 4;
// Mixed practice and adventures retain their original setup and save format.
export const focusFields = ({focus}) => focus === undefined ? {} : {focus};
export const validFocus = ({mode,focus}) => focus === undefined || (mode === "quick" && skills.includes(focus));
export const plannedSkills = ({focus}) => focus ? [focus] : skills;
export const questionCount = Object.freeze({ quick: skills.length, full: skills.length * chapterSize, reader: 0 });
export const starLevels=Object.freeze(Object.keys(levels));
export const badgeTarget=total=>Math.ceil(total*4/5);

export function passesAdventure({total,answered,correct}) {
  return total===savedTotal("full",total) && answered===total &&
    Number.isInteger(correct) && correct>=badgeTarget(total) && correct<=total;
}

// Ending indexes are zero-based. A timeout never earns a passing ending.
export function adventureEnding(challenge,scores) {
  if(passesAdventure(scores))return 2+starLevels.indexOf(challenge);
  return Math.round(100*scores.correct/scores.total)<60 ? 0 : 1;
}

// Previously saved scores, checkpoints and history had no denominator.
export function savedTotal(mode,total) {
  const legacy=mode==="full"?64:questionCount[mode];
  if(total===undefined)return legacy;
  return total===legacy || total===questionCount[mode] ? total : Number.NaN;
}
export { gradeByWorld, prerequisites, forGrades } from "./shelves.js";

export const cell = ({ grade, skill, challenge }) => [grade, skill, challenge].join("/");
