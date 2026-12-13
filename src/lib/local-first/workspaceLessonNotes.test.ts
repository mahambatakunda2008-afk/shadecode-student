import { describe, expect, it, vi } from "vitest";
import { readWorkspaceLessonNote, saveWorkspaceLessonNote, type WorkspaceLessonNote } from "./workspaceLessonNotes";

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

describe("workspace lesson notes", () => {
  it("writes and restores a note from the workspace repository", async () => {
    const store = memoryStore();
    const note: WorkspaceLessonNote = {
      lessonId: "lesson-123",
      content: "My revision notes",
      savedAt: "2026-12-13T18:00:00.000Z",
    };
    expect(await saveWorkspaceLessonNote(note, store)).toBe(true);
    expect(await readWorkspaceLessonNote(note.lessonId, store)).toEqual(note);
  });

  it("does not return malformed records or records for another entity", async () => {
    const store = memoryStore();
    store.records.set("lesson-notes:lesson-123", {
      entity: "learn-draft",
      payload: { lessonId: "lesson-123", content: "wrong entity", savedAt: "2026-12-13T18:00:00.000Z" },
    });
    expect(await readWorkspaceLessonNote("lesson-123", store)).toBeNull();
    store.records.set("lesson-notes:lesson-123", {
      entity: "lesson-note",
      payload: { lessonId: "other-lesson", content: "wrong owner", savedAt: "2026-12-13T18:00:00.000Z" },
    });
    expect(await readWorkspaceLessonNote("lesson-123", store)).toBeNull();
  });

  it("returns false instead of throwing when the workspace database is unavailable", async () => {
    const store = { get: vi.fn(async () => { throw new Error("OPFS unavailable"); }), put: vi.fn(async () => { throw new Error("OPFS unavailable"); }) };
    expect(await readWorkspaceLessonNote("lesson-123", store)).toBeNull();
    expect(await saveWorkspaceLessonNote({
      lessonId: "lesson-123", content: "keep this", savedAt: "2026-12-13T18:00:00.000Z",
    }, store)).toBe(false);
  });

  it("rejects invalid timestamps", async () => {
    const store = memoryStore();
    expect(await saveWorkspaceLessonNote({ lessonId: "lesson-123", content: "x", savedAt: "not-a-date" }, store)).toBe(false);
    expect(store.records.size).toBe(0);
  });
});
