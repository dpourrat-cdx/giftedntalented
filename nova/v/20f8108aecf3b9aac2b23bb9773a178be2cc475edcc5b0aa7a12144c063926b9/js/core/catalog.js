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

export const questionCount = Object.freeze({ quick: 8, full: 64, reader: 0 });
export { gradeByWorld, prerequisites, forGrades } from "./shelves.js";

export const cell = ({ grade, skill, challenge }) => [grade, skill, challenge].join("/");
