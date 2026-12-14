import { localWorkspaceStore } from "./workspaceStore";
import type { WorkspaceJson } from "../storage/sqliteWorkspace";

export interface WorkspaceLessonNote {
  lessonId: string;
  content: string;
  savedAt: string;
}

type NoteStore = {
  get(recordId: string): Promise<{ entity: string; payload: unknown } | null>;
  put(record: { id: string; entity: string; payload: WorkspaceJson }): Promise<void>;
};

export const lessonNoteRecordId = (lessonId: string) => `lesson-notes:${lessonId}`;

function isWorkspaceLessonNote(value: unknown, lessonId: string): value is WorkspaceLessonNote {
  if (!value || typeof value !== "object") return false;
  const note = value as Record<string, unknown>;
  return note.lessonId === lessonId
    && typeof note.content === "string"
    && typeof note.savedAt === "string"
    && Number.isFinite(Date.parse(note.savedAt));
}

/** Reads a note from the active local workspace, independent of account sign-in. */
export async function readWorkspaceLessonNote(
  lessonId: string,
  store: NoteStore = localWorkspaceStore,
): Promise<WorkspaceLessonNote | null> {
  if (!lessonId.trim()) return null;
  try {
    const record = await store.get(lessonNoteRecordId(lessonId));
    if (!record || record.entity !== "lesson-note" || !isWorkspaceLessonNote(record.payload, lessonId)) return null;
    return record.payload;
  } catch {
    // OPFS may be unavailable or busy. Existing local recovery stores remain intact.
    return null;
  }
}

/** Writes only to the currently selected workspace; never queues remote sync. */
export async function saveWorkspaceLessonNote(
  note: WorkspaceLessonNote,
  store: NoteStore = localWorkspaceStore,
): Promise<boolean> {
  if (!note.lessonId.trim() || typeof note.content !== "string" ||
      !Number.isFinite(Date.parse(note.savedAt))) return false;
  try {
    await store.put({
      id: lessonNoteRecordId(note.lessonId),
      entity: "lesson-note",
      payload: { lessonId: note.lessonId, content: note.content, savedAt: note.savedAt },
    });
    return true;
  } catch {
    return false;
  }
}
