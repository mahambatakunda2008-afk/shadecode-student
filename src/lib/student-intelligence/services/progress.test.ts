import { describe, expect, it, vi } from "vitest";
import { ProgressService, aggregateLessonMetrics } from "./progress";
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

describe("ProgressService persisted lesson metrics", () => {
  it("sums reading-time events into minutes and ignores section-view events", () => {
    const metrics = aggregateLessonMetrics(
      ["lesson-a", "lesson-b"],
      [
        { lesson_id: "lesson-a", event_type: "reading_time", duration_seconds: 90 },
        { lesson_id: "lesson-a", event_type: "section_view", duration_seconds: null },
        { lesson_id: "lesson-a", event_type: "reading_time", duration_seconds: 30 },
        { lesson_id: "lesson-b", event_type: "reading_time", duration_seconds: 20 },
      ],
      [],
    );
    expect(metrics.get("lesson-a")?.timeSpent).toBe(2);
    expect(metrics.get("lesson-b")?.timeSpent).toBe(0.3);
  });

  it("counts completed quiz attempts by lesson without reading answer payloads", () => {
    const metrics = aggregateLessonMetrics(
      ["lesson-a", "lesson-b"],
      [],
      [{ lesson_id: "lesson-a" }, { lesson_id: "lesson-a" }, { lesson_id: "lesson-b" }],
    );
    expect(metrics.get("lesson-a")?.attempts).toBe(2);
    expect(metrics.get("lesson-b")?.attempts).toBe(1);
  });

  it("returns measured zeros when no persisted activity or completed attempts exist", () => {
    const metrics = aggregateLessonMetrics(["lesson-a"], [], []);
    expect(metrics.get("lesson-a")).toEqual({ timeSpent: 0, attempts: 0 });
  });

  it("ignores malformed or non-positive reading-time values", () => {
    const metrics = aggregateLessonMetrics(
      ["lesson-a"],
      [
        { lesson_id: "lesson-a", event_type: "reading_time", duration_seconds: 0 },
        { lesson_id: "lesson-a", event_type: "reading_time", duration_seconds: -10 },
        { lesson_id: "lesson-a", event_type: "section_view", duration_seconds: 50 },
      ],
      [],
    );
    expect(metrics.get("lesson-a")?.timeSpent).toBe(0);
  });
});

describe("ProgressService database read reuse", () => {
  it("reuses one lesson snapshot for curriculum and subject summaries", async () => {
    const instance = new ProgressService();
    const rows = [lesson(50)];
    const lessons = vi.spyOn(instance, "getLessonProgress").mockResolvedValue(rows);
    const curriculum = vi.spyOn(instance, "getCurriculumProgress").mockResolvedValue({
      totalLessons: 1,
      completedLessons: 0,
      inProgressLessons: 1,
      lockedLessons: 0,
      completionPercentage: 50,
      weightedCompletion: 50,
      currentLesson: null,
      recommendedNextLesson: null,
    });
    vi.spyOn(instance, "getSubjectProgress").mockResolvedValue([]);

    const result = await instance.getProgress("test-user");

    expect(result.success).toBe(true);
    expect(lessons).toHaveBeenCalledTimes(1);
    expect(curriculum).toHaveBeenCalledWith("test-user", rows);
  });
});
