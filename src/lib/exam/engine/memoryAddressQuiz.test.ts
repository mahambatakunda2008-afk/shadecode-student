import { describe, expect, it } from "vitest";
import { buildArrayMemoryAddressQuiz, isArrayMemoryAddressLesson } from "./memoryAddressQuiz";

describe("array memory-address lesson quiz", () => {
  it("recognises only lessons that teach array address arithmetic", () => {
    expect(isArrayMemoryAddressLesson(
      "Computer Science",
      "One-dimensional arrays and memory addresses",
      "Use Address = Base address + (Index × Element size) to calculate the byte offset.",
    )).toBe(true);

    expect(isArrayMemoryAddressLesson("Computer Science", "Stacks and queues", "A stack uses LIFO.")).toBe(false);
    expect(isArrayMemoryAddressLesson("Physics", "Arrays and memory addresses", "Base address and element size.")).toBe(false);
  });

  it("returns five complete questions with four unique options and a valid answer key", () => {
    const questions = buildArrayMemoryAddressQuiz(5, 12345);
    expect(questions).toHaveLength(5);
    for (const question of questions) {
      expect(question.options).toHaveLength(4);
      expect(new Set(question.options).size).toBe(4);
      expect(question.correctIndex).toBeGreaterThanOrEqual(0);
      expect(question.correctIndex).toBeLessThan(4);
      expect(question.options[question.correctIndex]).toBeTruthy();
      expect(question.explanation.length).toBeGreaterThan(20);
    }
  });

  it("correctly calculates the double-array example that previously had a wrong answer key", () => {
    const question = buildArrayMemoryAddressQuiz(5, 12345)[1];
    expect(question.question).toContain("0x2000");
    expect(question.question).toContain("index 3");
    expect(question.options[question.correctIndex]).toContain("0x2018");
    expect(question.options[question.correctIndex]).not.toContain("0x2024");
    expect(question.explanation).toContain("3 × 8 = 24");
    expect(question.explanation).toContain("0x2018");
  });

  it("uses zero-based indexing and byte-sized offsets for each element type", () => {
    const questions = buildArrayMemoryAddressQuiz(5, 9876);
    expect(questions[0].options[questions[0].correctIndex]).toContain("0x3014");
    expect(questions[2].options[questions[2].correctIndex]).toContain("0x5007");
    expect(questions[3].options[questions[3].correctIndex]).toContain("12");
  });

  it("is reproducible for the same seed", () => {
    expect(buildArrayMemoryAddressQuiz(5, 42)).toEqual(buildArrayMemoryAddressQuiz(5, 42));
  });
});
