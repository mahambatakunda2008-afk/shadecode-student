/**
 * Cortex Marking Engine
 *
 * AI-powered exam marking with bounded execution, partial credit,
 * step-by-step evaluation, feedback, and weak-area identification.
 */

import { executeCortexText } from "@/lib/cortex/runtime/execution";
import type { ExamQuestion } from "./examGenerator";

export interface MarkingResult {
  questionId: string;
  score: number;
  maxMarks: number;
  feedback: string;
  strengths: string[];
  improvements: string[];
  confidence: number;
  provisional?: boolean;
}

export interface ExamMarkingReport {
  results: MarkingResult[];
  totalScore: number;
  totalMaxMarks: number;
  percentage: number;
  overallFeedback: string;
  weakTopics: string[];
  strongTopics: string[];
  recommendedActions: string[];
  provisional: boolean;
}

const MARKING_SYSTEM_PROMPT = `You are an experienced examiner for Shadecode Student.
Mark the given student answer against the model answer. Be fair and consistent.
Award partial credit for partially correct answers.

Return ONLY valid JSON:
{
  "score": 3,
  "maxMarks": 5,
  "feedback": "Detailed feedback on the answer",
  "strengths": ["Good use of terminology"],
  "improvements": ["Could elaborate on the mechanism"],
  "confidence": 0.85
}

Rules:
- Score must be between 0 and maxMarks
- Be generous with partial credit
- Provide actionable feedback
- Identify specific strengths and improvements
- Confidence 0-1 based on how clear the answer is`;

const EXAM_MARKING_BUDGET_MS = 30_000;
const ANSWER_MARKING_BUDGET_MS = 7_000;
const CONCURRENCY = 4;

function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return fallback;
  return Math.min(max, Math.max(min, numeric));
}

function normalizeResult(question: ExamQuestion, value: unknown): MarkingResult | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  const maxMarks = Math.max(0, Number(question.marks) || 0);

  return {
    questionId: question.id,
    score: clampNumber(raw.score, 0, maxMarks, 0),
    maxMarks,
    feedback: typeof raw.feedback === "string" && raw.feedback.trim()
      ? raw.feedback.trim().slice(0, 1500)
      : "Answer evaluated against the available marking criteria.",
    strengths: Array.isArray(raw.strengths)
      ? raw.strengths.filter((x): x is string => typeof x === "string").slice(0, 8)
      : [],
    improvements: Array.isArray(raw.improvements)
      ? raw.improvements.filter((x): x is string => typeof x === "string").slice(0, 8)
      : [],
    confidence: clampNumber(raw.confidence, 0, 1, 0.5),
  };
}

function fallbackMark(questionId: string, maxMarks: number, answer: string): MarkingResult {
  const safeMax = Math.max(0, Number(maxMarks) || 0);
  const hasContent = answer.trim().length > 10;
  return {
    questionId,
    score: 0,
    maxMarks: safeMax,
    feedback: hasContent
      ? "AI marking is temporarily unavailable. No mark was invented for this answer. Retry marking when the service is available or review this answer manually."
      : "No substantial answer provided.",
    strengths: hasContent ? ["Answer provided"] : [],
    improvements: hasContent ? ["Retry AI marking or review the answer manually"] : ["Provide a complete answer"],
    confidence: 0,
    provisional: true,
  };
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number, fallback: T): Promise<T> {
  return new Promise(resolve => {
    const timer = setTimeout(() => resolve(fallback), timeoutMs);
    promise.then(value => {
      clearTimeout(timer);
      resolve(value);
    }).catch(() => {
      clearTimeout(timer);
      resolve(fallback);
    });
  });
}

export function markMultipleChoiceAnswer(question: ExamQuestion, studentAnswer: string): MarkingResult | null {
  if (question.type !== "multiple_choice" || !Array.isArray(question.options) || question.options.length < 2) return null;
  const normalize = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().replace(/\s+/g, " ");
  const normalizedOptions = question.options.map(normalize);
  if (normalizedOptions.some(option => !option) || new Set(normalizedOptions).size !== normalizedOptions.length) return null;
  const modelAnswer = question.modelAnswer?.trim() ?? "";
  const label = modelAnswer.match(/^(?:option\s*)?([A-D])(?:[).:\s-]|$)/i)?.[1]?.toUpperCase();
  const matches = normalizedOptions.map((option, index) => option === normalize(modelAnswer) ? index : -1).filter(index => index >= 0);
  const answerIndex = typeof question.correctOptionIndex === "number"
    ? question.correctOptionIndex
    : label ? label.charCodeAt(0) - 65 : matches.length === 1 ? matches[0] : -1;
  if (!Number.isInteger(answerIndex) || answerIndex < 0 || answerIndex >= question.options.length) return null;

  const submitted = studentAnswer.trim();
  const selectedLabel = submitted.match(/^(?:option\s*)?([A-D])(?:[).:\s-]|$)/i)?.[1]?.toUpperCase();
  const selectedMatches = question.options.map((option, index) => normalize(option) === normalize(submitted) ? index : -1).filter(index => index >= 0);
  const selectedIndex = selectedLabel ? selectedLabel.charCodeAt(0) - 65 : selectedMatches.length === 1 ? selectedMatches[0] : -1;
  const correct = selectedIndex === answerIndex;
  return {
    questionId: question.id,
    score: correct ? question.marks : 0,
    maxMarks: question.marks,
    feedback: correct ? "Correct. You selected the keyed answer." : `Incorrect. The correct option is ${String.fromCharCode(65 + answerIndex)}: ${question.options[answerIndex]}.`,
    strengths: correct ? ["Selected the correct option"] : [],
    improvements: correct ? [] : ["Review the concept tested and compare the distractors."],
    confidence: 1,
  };
}

export async function markAnswer(
  question: ExamQuestion,
  studentAnswer: string
): Promise<MarkingResult | null> {
  if (question.type === "multiple_choice") {
    const deterministic = markMultipleChoiceAnswer(question, studentAnswer);
    if (deterministic) return deterministic;
  }
  try {
    const prompt = `${MARKING_SYSTEM_PROMPT}

Question: ${question.question}
${question.options ? `Options: ${question.options.join(", ")}` : ""}
Model Answer: ${question.modelAnswer || "See marking criteria below"}
Marking Criteria: ${question.markingCriteria || "Award marks based on accuracy and completeness"}
Max Marks: ${question.marks}
Type: ${question.type}

Student Answer:
${studentAnswer}

Mark this answer:`;

    const response = await withTimeout(
      executeCortexText(prompt, 1000, { operation: "exam.mark",
        feature: "exam_sim",
        subfeature: "mark_answer",
        maxChainMs: 6000,
        perProviderMaxMs: 2500,
      }),
      ANSWER_MARKING_BUDGET_MS,
      null
    );

    if (!response) return fallbackMark(question.id, question.marks, studentAnswer);

    const jsonMatch = response.match(/\{[^]*\}/);
    if (!jsonMatch) return fallbackMark(question.id, question.marks, studentAnswer);

    let parsed: unknown;
    try {
      parsed = JSON.parse(jsonMatch[0]);
    } catch {
      return fallbackMark(question.id, question.marks, studentAnswer);
    }

    return normalizeResult(question, parsed) ?? fallbackMark(question.id, question.marks, studentAnswer);
  } catch (error) {
    console.error("[MarkingEngine] Failed:", error);
    return fallbackMark(question.id, question.marks, studentAnswer);
  }
}

function buildReport(subject: string, results: MarkingResult[]): ExamMarkingReport {
  const provisional = results.some(r => r.provisional);
  const totalScore = results.reduce((s, r) => s + clampNumber(r.score, 0, r.maxMarks, 0), 0);
  const totalMaxMarks = results.reduce((s, r) => s + Math.max(0, r.maxMarks), 0);
  const percentage = totalMaxMarks > 0 ? Math.round((totalScore / totalMaxMarks) * 100) : 0;

  const weakTopics = results.filter(r => !r.provisional && r.score < r.maxMarks * 0.5).flatMap(r => r.improvements);
  const strongTopics = results.filter(r => !r.provisional && r.score >= r.maxMarks * 0.8).flatMap(r => r.strengths);

  const recommendedActions: string[] = [];
  if (provisional) recommendedActions.push("Some answers could not be AI-marked. Retry marking before relying on the score.");
  if (percentage < 50) recommendedActions.push(`Review the fundamentals of ${subject}`);
  else if (percentage < 75) recommendedActions.push(`Practice more ${subject} problems`);
  else recommendedActions.push(`Challenge yourself with advanced ${subject} topics`);
  if (weakTopics.length > 0) recommendedActions.push(`Focus on: ${[...new Set(weakTopics)].slice(0, 3).join(", ")}`);

  let overallFeedback: string;
  if (provisional) overallFeedback = "Marking completed with some answers requiring review because the AI marker was unavailable.";
  else if (percentage >= 80) overallFeedback = "Excellent performance! You have a strong grasp of the material.";
  else if (percentage >= 60) overallFeedback = "Good effort! There are some areas to review.";
  else if (percentage >= 40) overallFeedback = "You're making progress. Focus on the fundamentals.";
  else overallFeedback = "Keep practicing. Review the core concepts and try again.";

  return {
    results,
    totalScore,
    totalMaxMarks,
    percentage,
    overallFeedback,
    weakTopics: [...new Set(weakTopics)],
    strongTopics: [...new Set(strongTopics)],
    recommendedActions,
    provisional,
  };
}

/** Mark a complete exam with bounded concurrency and a hard overall deadline. */
export async function generateExamFeedback(
  subject: string,
  questions: ExamQuestion[],
  answers: Record<string, string>
): Promise<ExamMarkingReport | null> {
  const results: MarkingResult[] = [];
  const startedAt = Date.now();

  for (let i = 0; i < questions.length; i += CONCURRENCY) {
    if (Date.now() - startedAt >= EXAM_MARKING_BUDGET_MS) break;

    const batch = questions.slice(i, i + CONCURRENCY);
    const batchResults = await Promise.all(
      batch.map(q => markAnswer(q, answers[q.id] || ""))
    );
    results.push(...batchResults.filter((r): r is MarkingResult => Boolean(r)));
  }

  if (results.length === 0 && questions.length > 0) {
    return buildReport(subject, questions.map(q => fallbackMark(q.id, q.marks, answers[q.id] || "")));
  }

  const report = buildReport(subject, results);
  if (results.length < questions.length) {
    report.provisional = true;
    report.overallFeedback = "Marking stopped safely at the time limit. Unmarked answers require retry or manual review.";
    report.recommendedActions.unshift("Retry marking to evaluate the remaining answers.");
  }
  return report;
}
