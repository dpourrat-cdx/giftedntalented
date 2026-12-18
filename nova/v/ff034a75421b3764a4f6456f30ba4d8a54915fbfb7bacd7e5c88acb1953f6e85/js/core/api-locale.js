// Language integration for guest API games (US12 #177, epic #165).
//
// One adapter turns the server's language maps (prompt, stimulus and choice
// labels keyed by stable choice IDs, explanations by locale) into the view
// rows the play, results and print views already use. A language is playable
// only when the interface offers it AND the pinned release enables it AND the
// current run carries it. Never mix languages and never fall back to another
// language for a single field: an unavailable language is not offered.
// Spanish notation helpers stay in locale.js and are not used here.

/** Languages a player may pick: interface-offered, in the order offered. */
export function playableLanguages(offered, releaseLocales, runLocales = null) {
  const release = Array.isArray(releaseLocales) ? releaseLocales : [];
  const run = Array.isArray(runLocales) ? runLocales : null;
  return offered.filter(code => release.includes(code) && (!run || run.includes(code)));
}

/**
 * The language to show for a guest API game. Keeps the player's choice when
 * playable; otherwise English when playable, else the first playable one.
 * Returns null when nothing is playable (the launch must not proceed).
 */
export function effectiveLanguage(preferred, playable) {
  if (playable.includes(preferred)) return preferred;
  if (playable.includes("en")) return "en";
  return playable[0] ?? null;
}

/** Throws unless every enabled locale of a question has a complete, distinct label set. */
export function assertComplete(row, locales) {
  for (const code of locales) {
    const copy = row.locales?.[code];
    if (!copy || !row.choiceIds.every(id => typeof copy.choices?.[id] === "string" && copy.choices[id]))
      throw new Error("Incomplete question language");
  }
  return row;
}

/**
 * Project a guest run into one language. Question order, item IDs, revisions
 * and the presented choice order never change; only the text does.
 */
export function localizeRun(run, language) {
  if (!run.locales.includes(language)) throw new Error("Unavailable question language");
  const questions = run.questions.map((row, i) => {
    const copy = assertComplete(row, [language]).locales[language];
    const accepted = run.answers[i] ?? run.unanswered?.[i - run.answers.length];
    const feedback = accepted ? { answerId: accepted.solutionId, explanation: accepted.explanations[language] } : {};
    return { itemId: row.itemId, revision: row.revision, skill: row.skill, language, ...feedback,
      prompt: copy.prompt, stimulus: copy.stimulus, choices: row.choiceIds.map(id => ({ id, text: copy.choices[id] })) };
  });
  const answers = run.answers.map((accepted, i) => {
    const copy = run.questions[i].locales[language];
    return { choiceId: accepted.choiceId, correct: accepted.correct, chosen: copy.choices[accepted.choiceId],
      solution: copy.choices[accepted.solutionId], explanation: accepted.explanations[language] };
  });
  return { ...run, questions, answers };
}
