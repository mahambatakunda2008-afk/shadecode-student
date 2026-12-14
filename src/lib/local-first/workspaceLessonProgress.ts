import { localWorkspaceStore } from "./workspaceStore";
import { getActiveWorkspaceId } from "./workspaceIdentity";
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
  let databaseProgress: WorkspaceLessonProgress | null = null;
  try {
    const record = await store.get(lessonProgressRecordId(lessonId));
    if (record?.entity === "lesson-progress" && isWorkspaceLessonProgress(record.payload, lessonId)) {
      databaseProgress = record.payload;
    }
  } catch {
    // The workspace database may be unavailable or temporarily locked.
  }
  const fallbackProgress = readFallbackProgress(lessonId);
  if (!databaseProgress) return fallbackProgress;
  if (!fallbackProgress) return databaseProgress;
  return {
    ...databaseProgress,
    progress: Math.max(databaseProgress.progress, fallbackProgress.progress),
    completed: databaseProgress.completed || fallbackProgress.completed,
    lastUpdated: Date.parse(databaseProgress.lastUpdated) >= Date.parse(fallbackProgress.lastUpdated)
      ? databaseProgress.lastUpdated : fallbackProgress.lastUpdated,
    ...(Date.parse(databaseProgress.lastUpdated) >= Date.parse(fallbackProgress.lastUpdated)
      ? (databaseProgress.quizScore === undefined ? {} : { quizScore: databaseProgress.quizScore })
      : (fallbackProgress.quizScore === undefined ? {} : { quizScore: fallbackProgress.quizScore })),
  };
}

/** Writes progress only to the active local workspace. */
export async function saveWorkspaceLessonProgress(
  progress: WorkspaceLessonProgress,
  store: ProgressStore = localWorkspaceStore,
): Promise<boolean> {
  if (!isWorkspaceLessonProgress(progress, progress.lessonId)) return false;
  const payload = {
    lessonId: progress.lessonId,
    progress: progress.progress,
    completed: progress.completed,
    lastUpdated: progress.lastUpdated,
    ...(progress.quizScore === undefined ? {} : { quizScore: progress.quizScore }),
  };
  let databaseSaved = false;
  try {
    await store.put({
      id: lessonProgressRecordId(progress.lessonId),
      entity: "lesson-progress",
      payload,
    });
    databaseSaved = true;
  } catch {
    // Continue to the workspace-scoped localStorage recovery lane.
  }
  const fallbackSaved = writeFallbackProgress(progress);
  return databaseSaved || fallbackSaved;
}

function fallbackKey(lessonId: string): string | null {
  try {
    const workspaceId = getActiveWorkspaceId();
    return workspaceId ? `shadecode:workspace:lesson-progress:${workspaceId}:${lessonId}` : null;
  } catch {
    return null;
  }
}

function readFallbackProgress(lessonId: string): WorkspaceLessonProgress | null {
  if (typeof window === "undefined") return null;
  const key = fallbackKey(lessonId);
  if (!key) return null;
  try {
    const value: unknown = JSON.parse(window.localStorage.getItem(key) ?? "null");
    return isWorkspaceLessonProgress(value, lessonId) ? value : null;
  } catch {
    return null;
  }
}

function writeFallbackProgress(progress: WorkspaceLessonProgress): boolean {
  if (typeof window === "undefined") return false;
  const key = fallbackKey(progress.lessonId);
  if (!key) return false;
  try {
    window.localStorage.setItem(key, JSON.stringify(progress));
    return true;
  } catch {
    return false;
  }
}
