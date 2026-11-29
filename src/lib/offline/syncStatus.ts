import { classifyFailure, type FailedChangeSummary } from "./failureSummary";
import type { OfflineLesson } from "./storage";

export type QueueSyncStatus = { pending: number; failed: number };
type PendingLesson = Pick<OfflineLesson, "id" | "title" | "syncStatus" | "syncError">;

/** Combines the legacy mutation queue with locally preserved generated lessons. */
export function combineOfflineSyncStatus(
  queue: QueueSyncStatus,
  lessons: ReadonlyArray<Pick<OfflineLesson, "syncStatus">>,
): QueueSyncStatus {
  const failedLessons = lessons.filter((lesson) => lesson.syncStatus === "retry-needed").length;
  return {
    // Retry-needed lessons are still unsynced and must remain visible as device-saved work.
    pending: queue.pending + lessons.filter((lesson) => lesson.syncStatus === "pending" || lesson.syncStatus === "retry-needed").length,
    failed: queue.failed + failedLessons,
  };
}

const LESSON_FAILURE_MESSAGES: Record<ReturnType<typeof classifyFailure>, string> = {
  "signed-out": "Sign in again to sync this lesson. Its device copy is safe.",
  "wrong-account": "Switch to the account that owns this lesson to sync it.",
  network: "The server could not be reached. This lesson is safe on this device.",
  conflict: "A cloud copy changed elsewhere. This lesson is safe on this device.",
  server: "The server had a problem. Retry to sync this lesson.",
  unknown: "This lesson is safe on this device. Retry cloud sync.",
};

export function summarizePendingLessonFailures(
  lessons: ReadonlyArray<PendingLesson>,
): FailedChangeSummary[] {
  return lessons
    .filter((lesson) => lesson.syncStatus === "retry-needed")
    .map((lesson) => {
      const reason = classifyFailure(lesson.syncError);
      return {
        key: "lesson-sync:" + lesson.id,
        store: "learn_lessons",
        label: "Lesson: " + (lesson.title.trim().slice(0, 72) || "Saved lesson"),
        count: 1,
        reason,
        message: LESSON_FAILURE_MESSAGES[reason],
      };
    });
}
