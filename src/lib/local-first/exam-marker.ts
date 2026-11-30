import type { ExamQuestion, ExamAnswer, ExamResult } from "@/lib/exam/types";
import { markNumeric } from "@/lib/exam/engine/numeric";
import { markWithCuratedRubric } from "@/lib/exam/curated-rubric-marker";

type MarkableQuestion = ExamQuestion;

export interface LocalExamResults {
  totalScore: number;
  maxScore: number;
  percentage: number;
  grade: string;
  weakAreas: string[];
  strongAreas: string[];
  cortexInsight: string;
  results: ExamResult[];
  timeTaken: number;
  source: "local-deterministic";
}

function grade(p: number) {
  return p >= 90 ? "A*" : p >= 80 ? "A" : p >= 70 ? "B" : p >= 60 ? "C" : p >= 50 ? "D" : p >= 40 ? "E" : "U";
}

function normalize(value: string) {
  return value.trim().toLocaleLowerCase().replace(/\s+/g, " ");
}

function findAnswer(answers: ExamAnswer[], id: number) {
  return answers.find((answer) => answer.questionId === id)?.answer ?? "";
}

/** Marks only answers for which a deterministic decision is defensible. */
export function markExamOffline(questions: MarkableQuestion[], answers: ExamAnswer[], timeTaken: number): LocalExamResults {
  let totalScore = 0;
  let maxScore = 0;
  const results: ExamResult[] = [];
  const pendingTopics = new Set<string>();

  for (const question of questions) {
    const answer = findAnswer(answers, question.id);
    const maxScoreForQuestion = Math.max(1, Math.round(Number(question.marks) || 1));
    maxScore += maxScoreForQuestion;

    if (!answer.trim()) {
      results.push({ questionId: question.id, score: 0, maxScore: maxScoreForQuestion, correct: false, feedback: "No answer submitted.", modelAnswer: question.modelAnswer ?? "", topic: question.topic });
      continue;
    }

    if (question.offlineMarking) {
      const marked = markWithCuratedRubric(answer, question.offlineMarking, maxScoreForQuestion);
      if (marked.valid) {
        totalScore += marked.score;
        results.push({
          questionId: question.id,
          score: marked.score,
          maxScore: maxScoreForQuestion,
          correct: marked.score >= maxScoreForQuestion,
          feedback: marked.feedback,
          modelAnswer: question.modelAnswer ?? "",
          topic: question.topic || "General",
        });
        if (marked.score < maxScoreForQuestion) pendingTopics.add(question.topic || "General");
        continue;
      }
    }

    if (question.numeric) {
      const { correct, mistake } = markNumeric(answer, question.numeric);
      const score = correct ? maxScoreForQuestion : 0;
      totalScore += score;
      results.push({ questionId: question.id, score, maxScore: maxScoreForQuestion, correct, feedback: correct ? "Correct." : mistake ? `Not quite. ${mistake.hint}` : "Not quite. Check your working against the model answer.", modelAnswer: question.modelAnswer ?? "", topic: question.topic || "General", ...(mistake ? { mistakeId: mistake.id } : {}) });
      continue;
    }

    if (question.type === "multiple_choice") {
      const options = Array.isArray(question.options) ? question.options : [];
      const modelAnswer = question.modelAnswer?.trim() ?? "";
      const labelledKey = modelAnswer.match(/^(?:option\s*)?([A-D])(?:[).:\s-]|$)/i)?.[1]?.toUpperCase();
      const textMatches = options.map((option, index) => normalize(option) === normalize(modelAnswer) ? index : -1).filter(index => index >= 0);
      const answerIndex = Number.isInteger(question.correctOptionIndex)
        ? question.correctOptionIndex!
        : labelledKey ? labelledKey.charCodeAt(0) - 65 : textMatches.length === 1 ? textMatches[0] : -1;
      const selectedLabel = answer.trim().match(/^(?:option\s*)?([A-D])(?:[).:\s-]|$)/i)?.[1]?.toUpperCase();
      const selectedMatches = options.map((option, index) => normalize(option) === normalize(answer) ? index : -1).filter(index => index >= 0);
      const selectedIndex = selectedLabel ? selectedLabel.charCodeAt(0) - 65 : selectedMatches.length === 1 ? selectedMatches[0] : -1;
      const normalizedOptions = options.map(normalize);
      const keyIsValid = options.length >= 2 && normalizedOptions.every(Boolean) && new Set(normalizedOptions).size === options.length && Number.isInteger(answerIndex) && answerIndex >= 0 && answerIndex < options.length;
      if (keyIsValid) {
        const correct = selectedIndex === answerIndex;
        const score = correct ? maxScoreForQuestion : 0;
        totalScore += score;
        results.push({ questionId: question.id, score, maxScore: maxScoreForQuestion, correct, feedback: correct ? "Correct." : `Incorrect. The correct option is ${String.fromCharCode(65 + answerIndex)}: ${options[answerIndex]}.`, modelAnswer: question.modelAnswer ?? options[answerIndex], topic: question.topic });
        continue;
      }
    }

    pendingTopics.add(question.topic || "General");
    results.push({ questionId: question.id, score: 0, maxScore: maxScoreForQuestion, correct: false, feedback: "Saved for marking. This answer needs examiner/Cortex evaluation for reliable partial credit.", modelAnswer: question.modelAnswer ?? "", topic: question.topic });
  }

  const percentage = maxScore ? Math.round((totalScore / maxScore) * 100) : 0;
  const topicScores = new Map<string, { score: number; max: number }>();
  for (const result of results) {
    const key = result.topic || "General";
    const current = topicScores.get(key) ?? { score: 0, max: 0 };
    current.score += result.score;
    current.max += result.maxScore;
    topicScores.set(key, current);
  }
  const ranked = [...topicScores.entries()].map(([topic, value]) => ({ topic, percentage: value.max ? Math.round((value.score / value.max) * 100) : 0 })).sort((a, b) => b.percentage - a.percentage);

  return {
    totalScore,
    maxScore,
    percentage,
    grade: grade(percentage),
    weakAreas: [...pendingTopics, ...ranked.filter((item) => item.percentage < 50).map((item) => item.topic)].filter((item, index, all) => all.indexOf(item) === index).slice(0, 5),
    strongAreas: ranked.filter((item) => item.percentage >= 75).map((item) => item.topic).slice(0, 5),
    cortexInsight: pendingTopics.size ? "Your objective answers were marked locally. Written answers remain queued for deeper examiner/Cortex marking when available." : "Your objective answers were marked locally and are ready for review.",
    results,
    timeTaken: Math.max(0, Math.floor(timeTaken)),
    source: "local-deterministic",
  };
}

export const markExamLocally = markExamOffline;
