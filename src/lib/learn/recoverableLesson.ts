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
    generationJobId: lesson.id,
    generationPrompt: lesson.topic,
    generationGoal: lesson.description || "Understand and apply the topic.",
    downloadedAt: now,
    size: 0,
    syncStatus: "pending",
    syncRetryCount: 0,
  };
  record.size = JSON.stringify(record).length;
  return record;
}

