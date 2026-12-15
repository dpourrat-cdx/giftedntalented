export function evaluateChoice(question, choiceId) {
  const chosen = question.choices.find(c => c.id === choiceId);
  const correct = question.choices.find(c => c.id === question.answerId);
  if (!chosen || !correct) throw new Error("Unknown choice");
  return { choiceId, correct: chosen.id === correct.id, chosen: chosen.text, solution: correct.text,
    explanation: question.explanation };
}

export function totals(questions, answers) {
  const bySkill = {};
  let correct = 0;
  let answered = 0;
  questions.forEach(({ skill }, slot) => {
    const group = bySkill[skill] ??= { total: 0, answered: 0, correct: 0 };
    group.total++;
    const result = answers[slot];
    if (!result) return;
    answered++;
    group.answered++;
    if (result.correct) {
      correct++;
      group.correct++;
    }
  });
  return { total: questions.length, correct, answered, unanswered: questions.length - answered, bySkill };
}
