import { describe, expect, it } from "vitest";
import { ProgressService } from "./progress";
import type { LessonProgress } from "../types";

const service = new ProgressService();
const calculateWeightedCompletion = (
  service as unknown as { calculateWeightedCompletion: (lessons: LessonProgress[]) => number }
).calculateWeightedCompletion.bind(service);

function lesson(progress: number): LessonProgress {
  return {
    lessonId: `lesson-${progress}`,
    lessonTitle: "Test lesson",
    subject: "Computer Science",
    progress,
    completed: progress >= 100,
    lastAttempted: "2026-11-29T00:00:00.000Z",
    timeSpent: 0,
    attempts: 0,
  };
}

describe("ProgressService completion aggregation", () => {
  it("returns zero when there are no lessons", () => {
    expect(calculateWeightedCompletion([])).toBe(0);
  });

  it("returns zero when every lesson is untouched", () => {
    expect(calculateWeightedCompletion([lesson(0), lesson(0)])).toBe(0);
  });

  it("includes untouched lessons instead of weighting them out", () => {
    expect(calculateWeightedCompletion([lesson(0), lesson(100)])).toBe(50);
  });

  it("uses the mean progress across all lessons", () => {
    expect(calculateWeightedCompletion([lesson(20), lesson(40), lesson(90)])).toBe(50);
  });
});
