import { afterEach, describe, expect, it, vi } from "vitest";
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


describe("offline content erasure barrier", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("rejects lesson and task writes while the exact owner is being erased", async () => {
    vi.stubGlobal("localStorage", { getItem: (key: string) => key === "shadecode:account-erasure-pending:account-a" ? "pending" : null });
    vi.stubGlobal("indexedDB", undefined);
    await expect(offlineStorage.saveLesson({ ownerUserId: "account-a", id: "lesson-1" } as never)).rejects.toThrow("Account erasure is pending");
    await expect(offlineStorage.saveTask({ userId: "account-a", id: "task-1" } as never)).rejects.toThrow("Account erasure is pending");
  });

  it("rejects owner-scoped offline content deletion while erasure is pending", async () => {
    vi.stubGlobal("localStorage", { getItem: (key: string) => key === "shadecode:account-erasure-pending:account-a" ? "pending" : null });
    vi.stubGlobal("indexedDB", undefined);
    await expect(offlineStorage.deleteTask("task-1", "account-a")).rejects.toThrow("Account erasure is pending");
  });
});
