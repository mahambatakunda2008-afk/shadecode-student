export interface MarkingQuestion {
  id: string | number;
  marks: number;
  topic?: string;
}

export interface NormalizedMarkingResult {
  questionId: string | number;
  score: number;
  maxScore: number;
  correct: boolean;
  feedback: string;
  modelAnswer: string;
  topic?: string;
}

/**
 * Produces exactly one bounded result per requested question. Unknown and
 * duplicate model-generated rows are ignored; omitted questions receive zero.
 */
export function normalizeExamMarkingResults(
  questions: MarkingQuestion[],
  rawResults: unknown[],
): NormalizedMarkingResult[] {
  const byId = new Map(questions.map((question) => [String(question.id), question]));
  const seen = new Set<string>();
  const accepted = new Map<string, NormalizedMarkingResult>();

  for (const raw of rawResults) {
    if (!raw || typeof raw !== "object") continue;
    const row = raw as Record<string, unknown>;
    const id = String(row.questionId ?? "");
    const question = byId.get(id);
    if (!question || seen.has(id)) continue;
    seen.add(id);

    const maxScore = Math.max(0, Number(question.marks) || 0);
    const rawScore = Number(row.score);
    const score = Number.isFinite(rawScore)
      ? Math.min(maxScore, Math.max(0, rawScore))
      : 0;

    accepted.set(id, {
      questionId: question.id,
      score,
      maxScore,
      correct: Boolean(row.correct) && score >= maxScore,
      feedback: typeof row.feedback === "string" ? row.feedback.slice(0, 1000) : "No feedback provided.",
      modelAnswer: typeof row.modelAnswer === "string" ? row.modelAnswer.slice(0, 2000) : "",
      topic: typeof row.topic === "string" && row.topic.trim() ? row.topic.trim() : question.topic,
    });
  }

  return questions.map((question) => accepted.get(String(question.id)) ?? {
    questionId: question.id,
    score: 0,
    maxScore: Math.max(0, Number(question.marks) || 0),
    correct: false,
    feedback: "No marking result was returned. Saved for review.",
    modelAnswer: "",
    topic: question.topic,
  });
}
