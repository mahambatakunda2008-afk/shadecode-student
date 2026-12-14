import { describe, expect, it, vi } from "vitest";
import {
  readWorkspaceLessonProgress,
  saveWorkspaceLessonProgress,
  type WorkspaceLessonProgress,
} from "./workspaceLessonProgress";

function memoryStore() {
  const records = new Map<string, { entity: string; payload: unknown }>();
  return {
    records,
    get: vi.fn(async (id: string) => {
      const record = records.get(id);
      return record ? { id, ownerId: "workspace:test", ...record, updatedAt: 1, schemaVersion: 1 } : null;
    }),
    put: vi.fn(async (record: { id: string; entity: string; payload: unknown }) => {
      records.set(record.id, { entity: record.entity, payload: record.payload });
    }),
  };
}

const validProgress: WorkspaceLessonProgress = {
  lessonId: "lesson-123",
  progress: 65,
  completed: false,
  lastUpdated: "2026-12-14T08:00:00.000Z",
};

describe("workspace lesson progress", () => {
  it("writes and restores progress in the active workspace", async () => {
    const store = memoryStore();
    expect(await saveWorkspaceLessonProgress({ ...validProgress, quizScore: 80 }, store)).toBe(true);
    expect(await readWorkspaceLessonProgress(validProgress.lessonId, store)).toEqual({ ...validProgress, quizScore: 80 });
  });

  it("rejects records for another lesson or entity", async () => {
    const store = memoryStore();
    store.records.set("lesson-progress:lesson-123", {
      entity: "lesson-note",
      payload: { ...validProgress },
    });
    expect(await readWorkspaceLessonProgress("lesson-123", store)).toBeNull();
    store.records.set("lesson-progress:lesson-123", {
      entity: "lesson-progress",
      payload: { ...validProgress, lessonId: "other-lesson" },
    });
    expect(await readWorkspaceLessonProgress("lesson-123", store)).toBeNull();
  });

  it("rejects malformed progress values and timestamps", async () => {
    const store = memoryStore();
    expect(await saveWorkspaceLessonProgress({ ...validProgress, progress: 101 }, store)).toBe(false);
    expect(await saveWorkspaceLessonProgress({ ...validProgress, quizScore: -1 }, store)).toBe(false);
    expect(await saveWorkspaceLessonProgress({ ...validProgress, lastUpdated: "invalid" }, store)).toBe(false);
    expect(store.records.size).toBe(0);
  });

  it("returns safe fallbacks when workspace storage is unavailable", async () => {
    const store = {
      get: vi.fn(async () => { throw new Error("OPFS unavailable"); }),
      put: vi.fn(async () => { throw new Error("OPFS unavailable"); }),
    };
    expect(await readWorkspaceLessonProgress("lesson-123", store)).toBeNull();
    expect(await saveWorkspaceLessonProgress(validProgress, store)).toBe(false);
  });

  it("supports completed lessons and optional quiz scores", async () => {
    const store = memoryStore();
    const completed = { ...validProgress, progress: 100, completed: true, quizScore: 92 };
    expect(await saveWorkspaceLessonProgress(completed, store)).toBe(true);
    expect(await readWorkspaceLessonProgress("lesson-123", store)).toEqual(completed);
  });
});
