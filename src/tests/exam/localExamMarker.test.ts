import { describe, expect, it } from "vitest";
import { markExamOffline } from "@/lib/local-first/exam-marker";
import type { ExamQuestion } from "@/lib/exam/types";

const questions: ExamQuestion[] = [
  { id: 1, type: "multiple_choice", question: "Which quantity is force divided by area?", options: ["Stress", "Strain", "Extension", "Length"], correctOptionIndex: 0, marks: 1, topic: "Deformation", modelAnswer: "A. Stress" },
  { id: 2, type: "short_answer", question: "Define Young modulus.", marks: 3, topic: "Deformation" },
];

it("marks a stored MCQ deterministically", () => {
  const result = markExamOffline(questions, [
    { questionId: 1, answer: "Stress", timeSpent: 10 },
    { questionId: 2, answer: "Young modulus is stress divided by strain.", timeSpent: 20 },
  ], 30);
  expect(result.totalScore).toBe(1);
  expect(result.maxScore).toBe(4);
  expect(result.results[0].correct).toBe(true);
  expect(result.results[1].feedback).toContain("Saved for marking");
  expect(result.source).toBe("local-deterministic");
});

it("does not guess written-answer partial credit", () => {
  const result = markExamOffline(questions, [
    { questionId: 1, answer: "Strain", timeSpent: 10 },
    { questionId: 2, answer: "something plausible", timeSpent: 20 },
  ], 30);
  expect(result.results[0].score).toBe(0);
  expect(result.results[1].score).toBe(0);
  expect(result.weakAreas).toContain("Deformation");
});


it("marks generated MCQs by their stored zero-based answer key", () => {
  const question: ExamQuestion = { id: 3, type: "multiple_choice", question: "Which protocol is connectionless?", options: ["TCP", "UDP", "HTTP", "FTP"], correctOptionIndex: 1, marks: 2, topic: "Networks", modelAnswer: "B. UDP" };
  const correct = markExamOffline([question], [{ questionId: 3, answer: "UDP", timeSpent: 5 }], 5);
  const wrong = markExamOffline([question], [{ questionId: 3, answer: "TCP", timeSpent: 5 }], 5);
  expect(correct.totalScore).toBe(2);
  expect(correct.results[0].correct).toBe(true);
  expect(wrong.totalScore).toBe(0);
  expect(wrong.results[0].feedback).toContain("B: UDP");
});

it("supports legacy answer keys that label the correct option", () => {
  const legacy: ExamQuestion = { id: 4, type: "multiple_choice", question: "Which protocol is connectionless?", options: ["TCP", "UDP", "HTTP", "FTP"], marks: 1, topic: "Networks", modelAnswer: "B. UDP" };
  expect(markExamOffline([legacy], [{ questionId: 4, answer: "UDP", timeSpent: 2 }], 2).totalScore).toBe(1);
});
