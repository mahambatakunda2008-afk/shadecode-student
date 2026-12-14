import { describe, expect, it, vi } from "vitest";
import { readWorkspaceLessonNote, saveWorkspaceLessonNote, type NoteStore, type WorkspaceLessonNote } from "./workspaceLessonNotes";
import type { WorkspaceJson, WorkspaceRecord } from "../storage/sqliteWorkspace";
import type { LocalWorkspaceRecord } from "./workspaceStore";

function memoryStore() {
  const records = new Map<string, { entity: string; payload: WorkspaceJson }>();
  const get = vi.fn(async <T extends WorkspaceJson>(id: string): Promise<WorkspaceRecord<T> | null> => {
    const record = records.get(id);
    return record ? {
      id,
      ownerId: "workspace:test",
      entity: record.entity,
      payload: record.payload as T,
      updatedAt: 1,
      schemaVersion: 1,
    } : null;
  });
  const put = vi.fn(async <T extends WorkspaceJson>(record: LocalWorkspaceRecord<T>): Promise<void> => {
    records.set(record.id, { entity: record.entity, payload: record.payload });
  });
  return { records, get, put } satisfies NoteStore & { records: typeof records };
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
    const unavailableStore = {
      get: vi.fn(async <T extends WorkspaceJson>(_id: string): Promise<WorkspaceRecord<T> | null> => {
        throw new Error("OPFS unavailable");
      }),
      put: vi.fn(async <T extends WorkspaceJson>(_record: LocalWorkspaceRecord<T>): Promise<void> => {
        throw new Error("OPFS unavailable");
      }),
    };
    expect(await readWorkspaceLessonNote("lesson-123", unavailableStore)).toBeNull();
    expect(await saveWorkspaceLessonNote({
      lessonId: "lesson-123", content: "keep this", savedAt: "2026-12-13T18:00:00.000Z",
    }, unavailableStore)).toBe(false);
  });

  it("rejects invalid timestamps", async () => {
    const store = memoryStore();
    expect(await saveWorkspaceLessonNote({ lessonId: "lesson-123", content: "x", savedAt: "not-a-date" }, store)).toBe(false);
    expect(store.records.size).toBe(0);
  });
});
