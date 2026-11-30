import { describe, expect, it } from "vitest";
import { normalizeExamMarkingResults } from "./markingNormalization";
import { calculateExamScore } from "./scoring";

describe("normalizeExamMarkingResults", () => {
  const questions = [
    { id: 1, marks: 2, topic: "Mechanics" },
    { id: 2, marks: 3, topic: "Waves" },
  ];

  it("returns exactly one result per question and ignores unknown or duplicate IDs", () => {
    const results = normalizeExamMarkingResults(questions, [
      { questionId: 1, score: 1, feedback: "First result" },
      { questionId: 1, score: 2, feedback: "Duplicate must not inflate marks" },
      { questionId: 999, score: 100, feedback: "Unknown question" },
    ]);
    expect(results).toHaveLength(2);
    expect(results[0].score).toBe(1);
    expect(results[1].score).toBe(0);
    expect(results[1].feedback).toContain("No marking result");
  });

  it("clamps scores and rejects non-finite values", () => {
    const results = normalizeExamMarkingResults(questions, [
      { questionId: 1, score: 99, correct: true },
      { questionId: 2, score: Number.NaN, correct: true },
    ]);
    expect(results.map((result) => result.score)).toEqual([2, 0]);
    expect(results.map((result) => result.maxScore)).toEqual([2, 3]);
    expect(results[0].correct).toBe(true);
    expect(results[1].correct).toBe(false);
  });

  it("does not trust a correct flag when the awarded score is partial", () => {
    const [result] = normalizeExamMarkingResults([questions[0]], [
      { questionId: 1, score: 1, correct: true },
    ]);
    expect(result.correct).toBe(false);
  });

  it("preserves the canonical question order", () => {
    const results = normalizeExamMarkingResults(questions, [
      { questionId: 2, score: 3 },
      { questionId: 1, score: 2 },
    ]);
    expect(results.map((result) => result.questionId)).toEqual([1, 2]);
  });

  it("prevents duplicate or invented rows from inflating the final percentage", () => {
    const results = normalizeExamMarkingResults(questions, [
      { questionId: 1, score: 2 },
      { questionId: 1, score: 2 },
      { questionId: 999, score: 1000 },
    ]);
    expect(calculateExamScore(questions, results)).toMatchObject({
      totalScore: 2,
      maxScore: 5,
      percentage: 40,
      grade: "E",
    });
  });
});
