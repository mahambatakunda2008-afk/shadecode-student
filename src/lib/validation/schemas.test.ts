import { describe, expect, it } from "vitest";
import { examMarkSchema } from "./schemas";

describe("exam mark request schema", () => {
  it("accepts an exam submitted with every question unanswered", () => {
    const parsed = examMarkSchema.safeParse({
      subject: "Mathematics",
      difficulty: "A-Level standard",
      questions: [{ id: 1, type: "multiple_choice", question: "2 + 2?", marks: 1, topic: "Arithmetic" }],
      answers: [],
      timeTaken: 300,
      attemptId: "attempt-empty-1",
    });
    expect(parsed.success).toBe(true);
  });

  it("still requires a non-empty question set", () => {
    const parsed = examMarkSchema.safeParse({
      subject: "Mathematics",
      questions: [],
      answers: [],
    });
    expect(parsed.success).toBe(false);
  });
});
