export const sample = {
  itemId: "nq-test-one", author: "fixture", revision: 1, schemaVersion: 1,
  grade: 3, skill: "Math", challenge: "standard", language: "en-US", familyId:"test-sum",
  status: "draft", objective: "Add within ten", worldScope:"neutral",
  prompt: "What is 2 + 2?", stimulus: null, media: [],
  choices: ["3","4","5","6"].map((text,i)=>({id:"c0"+(i+1),text})),
  answerId: "c02", explanation: "Two and two make four.",
  verification: {kind:"sum",values:[2,2]},
  distractorReasons: {c01:"One too low.",c03:"One too high.",c04:"Two too high."},
};
