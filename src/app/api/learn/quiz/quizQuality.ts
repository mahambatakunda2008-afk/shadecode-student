export type QuizQuestionLike = {
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
};

function normalizeChoice(value: string): string {
  return value.trim().replace(/^[A-D][).:]\s*/i, "").replace(/\s+/g, " ").toLocaleLowerCase();
}

function normalizeQuestion(value: string): string {
  return value.trim().replace(/\s+/g, " ").replace(/[?.!]+$/, "").toLocaleLowerCase();
}

/**
 * Structural quality gate for model-generated quizzes.
 *
 * This catches malformed or ambiguous marking data before an attempt is stored.
 * It cannot prove subject-matter truth; deterministic subject generators remain
 * the preferred path wherever the engine supports the requested topic.
 */
export function isQuizStructurallySound(questions: readonly QuizQuestionLike[], expectedCount = 5): boolean {
  if (questions.length !== expectedCount) return false;

  const questionStems = new Set<string>();
  for (const question of questions) {
    if (typeof question.question !== "string" || question.question.trim().length < 12) return false;
    if (typeof question.explanation !== "string" || question.explanation.trim().length < 24) return false;
    if (!Array.isArray(question.options) || question.options.length !== 4) return false;
    if (!Number.isInteger(question.correctIndex) || question.correctIndex < 0 || question.correctIndex > 3) return false;
    if (!question.options.every(option => typeof option === "string" && normalizeChoice(option).length > 0)) return false;

    const choices = question.options.map(normalizeChoice);
    if (new Set(choices).size !== 4) return false;

    const stem = normalizeQuestion(question.question);
    if (questionStems.has(stem)) return false;
    questionStems.add(stem);
  }

  return true;
}
