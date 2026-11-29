import type { OfflineLesson } from "@/lib/offline/storage";

export interface RecoverableGeneratedLesson {
  id: string;
  title: string;
  blocks: Array<Record<string, unknown>>;
  subject: string;
  subjectId: string;
  topic: string;
  description: string;
  difficulty: string;
  progress: number;
  completed: boolean;
}

export function buildOfflineRecoveryRecord(
  lesson: RecoverableGeneratedLesson,
  ownerUserId: string,
  now = new Date().toISOString(),
): OfflineLesson {
  if (!ownerUserId) throw new Error("Recovering a generated lesson requires an authenticated owner.");
  const record: OfflineLesson = {
    ...lesson,
    ownerUserId,
    downloadedAt: now,
    size: 0,
    syncStatus: "pending",
    syncRetryCount: 0,
  };
  record.size = JSON.stringify(record).length;
  return record;
}

export function buildGeneratedLessonSyncPayload(
  lesson: RecoverableGeneratedLesson,
  userId: string,
): Record<string, unknown> {
  if (!userId) throw new Error("Syncing a generated lesson requires an authenticated owner.");
  return {
    id: lesson.id,
    user_id: userId,
    subject_id: lesson.subjectId,
    topic: lesson.topic,
    title: lesson.title,
    description: lesson.description,
    difficulty: lesson.difficulty,
    blocks: lesson.blocks,
    progress: lesson.progress,
  };
}
