import { describe, expect, it } from "vitest";
import { mergeDeviceAndCloudLessons, mergeLessonProgress } from "./mergeDeviceAndCloudLessons";
import type { OfflineLesson } from "@/lib/offline/storage";

const deviceLesson = (overrides: Partial<OfflineLesson> = {}): OfflineLesson => ({
  id: "lesson-device", title: "Local lesson", subject: "Physics", description: "Saved locally",
  difficulty: "medium", progress: 35, completed: false, blocks: [{ type: "concept", content: "Cached content" }],
  downloadedAt: "2026-11-22T10:00:00.000Z", lastSyncedAt: "2026-11-22T10:00:00.000Z", size: 120,
  ...overrides,
});

describe("mergeDeviceAndCloudLessons", () => {
  it("preserves device-only lessons when the cloud list refreshes", () => {
    const result = mergeDeviceAndCloudLessons([], [deviceLesson()]);
    expect(result).toHaveLength(1);
    expect(result[0].id).toBe("lesson-device");
    expect(result[0].blocks?.[0].content).toBe("Cached content");
  });

  it("lets cloud metadata win without discarding downloaded lesson blocks or newer local progress", () => {
    const result = mergeDeviceAndCloudLessons([{
      id: "lesson-device", title: "Cloud title", subject: "Physics", subjectId: "subject-1",
      description: "Cloud description", difficulty: "hard", progress: 10, completed: false,
    }], [deviceLesson()]);
    expect(result).toHaveLength(1);
    expect(result[0].title).toBe("Cloud title");
    expect(result[0].progress).toBe(35);
    expect(result[0].blocks?.[0].content).toBe("Cached content");
  });

  it("keeps the higher cloud progress when the server is ahead", () => {
    const result = mergeDeviceAndCloudLessons([{
      id: "lesson-device", title: "Cloud title", subject: "Physics", subjectId: "subject-1",
      description: "Cloud description", difficulty: "hard", progress: 80, completed: false,
    }], [deviceLesson()]);
    expect(result[0].progress).toBe(80);
  });

  it("never loses a locally completed lesson to a stale cloud snapshot", () => {
    const result = mergeDeviceAndCloudLessons([{
      id: "lesson-device", title: "Cloud title", subject: "Physics", subjectId: "subject-1",
      description: "Cloud description", difficulty: "hard", progress: 10, completed: false,
    }], [deviceLesson({ progress: 100, completed: true })]);
    expect(result[0].progress).toBe(100);
    expect(result[0].completed).toBe(true);
  });

  it("includes distinct cloud and device lessons exactly once", () => {
    const result = mergeDeviceAndCloudLessons([{
      id: "cloud-lesson", title: "Cloud lesson", subject: "Maths", subjectId: "s1",
      description: "", difficulty: "easy", progress: 0, completed: false,
    }], [deviceLesson()]);
    expect(result.map(lesson => lesson.id).sort()).toEqual(["cloud-lesson", "lesson-device"]);
  });
});

describe("mergeLessonProgress", () => {
  it("keeps locally recorded progress when cloud data is stale", () => {
    expect(mergeLessonProgress({ progress: 10, completed: false }, { progress: 65, completed: false }))
      .toEqual({ progress: 65, completed: false });
  });

  it("accepts newer cloud progress without regressing it", () => {
    expect(mergeLessonProgress({ progress: 85, completed: false }, { progress: 65, completed: false }))
      .toEqual({ progress: 85, completed: false });
  });

  it("preserves completion recorded on either side", () => {
    expect(mergeLessonProgress({ progress: 10, completed: false }, { progress: 100, completed: true }))
      .toEqual({ progress: 100, completed: true });
  });
});
