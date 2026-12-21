import { describe, expect, it } from "vitest";
import { offlineStorage } from "./storage";
import {
  isOfflineContentOwnedBy,
  isOfflineLessonOwnedBy,
  offlineContentKey,
  offlineLessonKey,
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

  it("uses distinct storage keys for different owners of the same lesson", () => {
    expect(offlineLessonKey("account-a", "lesson-1")).not.toBe(offlineLessonKey("account-b", "lesson-1"));
    expect(offlineContentKey("account-a", "lesson-1")).not.toBe(offlineContentKey("account-b", "lesson-1"));
  });
});


describe("offline storage erasure guard", () => {
  it("rejects cleanup without an exact owner before opening IndexedDB", async () => {
    await expect(offlineStorage.clearUser("")).rejects.toThrow("Clearing offline storage requires an exact user ID");
  });
});
