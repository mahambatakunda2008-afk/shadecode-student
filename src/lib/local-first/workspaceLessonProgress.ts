import { localWorkspaceStore } from "./workspaceStore";
import type { WorkspaceJson } from "../storage/sqliteWorkspace";

export interface WorkspaceLessonProgress {
  lessonId: string;
  progress: number;
  completed: boolean;
  lastUpdated: string;
  quizScore?: number;
}

type ProgressStore = {
  get(recordId: string): Promise<{ entity: string; payload: unknown } | null>;
  put(record: { id: string; entity: string; payload: WorkspaceJson }): Promise<void>;
};

export const lessonProgressRecordId = (lessonId: string) => `lesson-progress:${lessonId}`;

function isWorkspaceLessonProgress(value: unknown, lessonId: string): value is WorkspaceLessonProgress {
  if (!value || typeof value !== "object") return false;
  const progress = value as Record<string, unknown>;
  return progress.lessonId === lessonId
    && typeof progress.progress === "number"
    && Number.isFinite(progress.progress)
    && progress.progress >= 0
    && progress.progress <= 100
    && typeof progress.completed === "boolean"
    && typeof progress.lastUpdated === "string"
    && Number.isFinite(Date.parse(progress.lastUpdated))
    && (progress.quizScore === undefined
      || (typeof progress.quizScore === "number" && Number.isFinite(progress.quizScore)
        && progress.quizScore >= 0 && progress.quizScore <= 100));
}

/** Reads progress from the active local workspace, without requiring account sign-in. */
export async function readWorkspaceLessonProgress(
  lessonId: string,
  store: ProgressStore = localWorkspaceStore,
): Promise<WorkspaceLessonProgress | null> {
  if (!lessonId.trim()) return null;
  try {
    const record = await store.get(lessonProgressRecordId(lessonId));
    if (!record || record.entity !== "lesson-progress" || !isWorkspaceLessonProgress(record.payload, lessonId)) return null;
    return record.payload;
  } catch {
    return null;
  }
}

/** Writes progress only to the active local workspace. */
export async function saveWorkspaceLessonProgress(
  progress: WorkspaceLessonProgress,
  store: ProgressStore = localWorkspaceStore,
): Promise<boolean> {
  if (!isWorkspaceLessonProgress(progress, progress.lessonId)) return false;
  try {
    await store.put({
      id: lessonProgressRecordId(progress.lessonId),
      entity: "lesson-progress",
      payload: {
        lessonId: progress.lessonId,
        progress: progress.progress,
        completed: progress.completed,
        lastUpdated: progress.lastUpdated,
        ...(progress.quizScore === undefined ? {} : { quizScore: progress.quizScore }),
      },
    });
    return true;
  } catch {
    return false;
  }
}
