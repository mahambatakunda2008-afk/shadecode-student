import { describe, expect, it } from "vitest";
import { isQuizStructurallySound, type QuizQuestionLike } from "./quizQuality";

const question = (overrides: Partial<QuizQuestionLike> = {}): QuizQuestionLike => ({
  question: "Which statement correctly describes the process?",
  options: ["A) First choice", "B) Second choice", "C) Third choice", "D) Fourth choice"],
  correctIndex: 1,
  explanation: "The second choice is correct because it follows the stated principle.",
  ...overrides,
});

describe("generated quiz structural quality", () => {
  it("accepts five complete questions with distinct options and explanations", () => {
    const questions = Array.from({ length: 5 }, (_, index) =>
      question({ question: `Question number ${index + 1}: which statement is correct?` }),
    );
    expect(isQuizStructurallySound(questions)).toBe(true);
  });

  it("rejects duplicate options even when their letter labels differ", () => {
    const questions = Array.from({ length: 5 }, (_, index) =>
      question({
        question: `Question number ${index + 1}: which statement is correct?`,
        options: ["A) 12 bytes", "B) 12 bytes", "C) 16 bytes", "D) 24 bytes"],
      }),
    );
    expect(isQuizStructurallySound(questions)).toBe(false);
  });

  it("rejects duplicate question stems", () => {
    const questions = Array.from({ length: 5 }, (_, index) =>
      question({ question: index < 2 ? "Which statement correctly describes the process?" : `Question number ${index}: what happens next?` }),
    );
    expect(isQuizStructurallySound(questions)).toBe(false);
  });

  it("rejects incomplete explanations and invalid answer indices", () => {
    expect(isQuizStructurallySound(Array.from({ length: 5 }, (_, index) =>
      question({ question: `Question number ${index + 1}: which statement is correct?`, explanation: "Because yes." }),
    ))).toBe(false);

    expect(isQuizStructurallySound(Array.from({ length: 5 }, (_, index) =>
      question({ question: `Question number ${index + 1}: which statement is correct?`, correctIndex: 4 }),
    ))).toBe(false);
  });

  it("requires exactly five questions", () => {
    expect(isQuizStructurallySound([question()])).toBe(false);
  });
});
