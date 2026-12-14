import { describe, expect, it } from "vitest";
import {
  isOfflineContentOwnedBy,
  isOfflineLessonOwnedBy,
  offlineContentKey,
  offlineLessonKey,
  summarizeOfflineMigrationInventory,
} from "./storage";

describe("offline data ownership boundaries", () => {
  it("only exposes a lesson to its exact local owner", () => {
    const lesson = { ownerUserId: "account-a" };
    expect(isOfflineLessonOwnedBy(lesson, "account-a")).toBe(true);
    expect(isOfflineLessonOwnedBy(lesson, "account-b")).toBe(false);
    expect(isOfflineLessonOwnedBy(lesson, null)).toBe(false);
  });

  it("does not expose ownerless legacy lessons", () => {
    expect(isOfflineLessonOwnedBy({}, "account-a")).toBe(false);
    expect(isOfflineLessonOwnedBy(null, "account-a")).toBe(false);
  });

  it("scopes notes, quizzes and other offline content to the exact owner", () => {
    const content = { userId: "device:learner-a" };
    expect(isOfflineContentOwnedBy(content, "device:learner-a")).toBe(true);
    expect(isOfflineContentOwnedBy(content, "device:learner-b")).toBe(false);
    expect(isOfflineContentOwnedBy(content, undefined)).toBe(false);
  });

  it("summarizes only owner-scoped migration inventory without exposing payloads", () => {
    const inventory = summarizeOfflineMigrationInventory({
      lessons: [{ id: "lesson-1" }],
      notes: [{ lessonId: "lesson-1", content: "private note" }],
      quizzes: [{ lessonId: "lesson-1", questions: [] }],
      offlineProgress: [],
      tasks: [{ id: "task-1" }],
      subjects: [{ id: "subject-1" }],
      records: [{ entity: "progress" }, { entity: "study_state" }, { entity: "progress" }],
      operations: [{ id: "op-1" }, { id: "op-2" }],
      pendingOperations: [{ id: "op-2" }],
      conflicts: [],
    });
    expect(inventory.counts).toMatchObject({
      lessons: 1,
      notes: 1,
      quizzes: 1,
      offlineProgress: 0,
      tasks: 1,
      subjects: 1,
      localFirstRecords: 3,
      localFirstOperations: 2,
      pendingOperations: 1,
      conflicts: 0,
    });
    expect(inventory.localFirstEntities).toEqual({ progress: 2, study_state: 1 });
    expect(JSON.stringify(inventory)).not.toContain("private note");
  });

  it("uses distinct storage keys for different owners of the same lesson", () => {
    expect(offlineLessonKey("account-a", "lesson-1")).not.toBe(offlineLessonKey("account-b", "lesson-1"));
    expect(offlineContentKey("account-a", "lesson-1")).not.toBe(offlineContentKey("account-b", "lesson-1"));
  });
});
