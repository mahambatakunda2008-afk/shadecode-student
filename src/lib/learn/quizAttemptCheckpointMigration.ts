import { localFirstStore } from "@/lib/local-first/store";

const CHECKPOINT_PREFIX = "shadecode:learn:quiz-checkpoint:v1:";
const checkpointRecordId = (userId: string, lessonId: string) =>
  `quiz_attempt_checkpoint:${userId}:${lessonId}`;

interface CheckpointCopy {
  lessonId: string;
  attemptId: string;
  [key: string]: unknown;
}

/**
 * Copies quiz recovery data from a device workspace into a verified account
 * namespace. The source is deliberately retained. Existing account data wins
 * on collisions, making this safe to retry after an interrupted handoff.
 *
 * The device ID is used only to select local browser data. It is never sent to
 * a server or used as authentication evidence.
 */
export async function copyDeviceQuizCheckpointsToAccount(
  deviceUserId: string,
  accountUserId: string,
): Promise<{ copied: number; skipped: number }> {
  if (!deviceUserId.startsWith("device:") || !accountUserId || accountUserId.startsWith("device:")) {
    throw new Error("Quiz checkpoint handoff requires a device workspace and a verified account ID");
  }
  if (typeof window === "undefined") return { copied: 0, skipped: 0 };

  let copied = 0;
  let skipped = 0;
  const browserCopies: Array<{ lessonId: string; value: CheckpointCopy }> = [];
  const sourcePrefix = CHECKPOINT_PREFIX + encodeURIComponent(deviceUserId) + ":";

  for (let index = 0; index < window.localStorage.length; index += 1) {
    const key = window.localStorage.key(index);
    if (!key?.startsWith(sourcePrefix)) continue;
    const encodedLessonId = key.slice(sourcePrefix.length);
    let lessonId: string;
    try {
      lessonId = decodeURIComponent(encodedLessonId);
      const parsed = JSON.parse(window.localStorage.getItem(key) || "null") as CheckpointCopy | null;
      if (!parsed || parsed.lessonId !== lessonId || typeof parsed.attemptId !== "string" || !parsed.attemptId) {
        skipped += 1;
        continue;
      }
      browserCopies.push({ lessonId, value: parsed });
    } catch {
      skipped += 1;
    }
  }

  // Copy IndexedDB records first. A target record is never overwritten.
  const sourceRecords = await localFirstStore.list("study_state", deviceUserId);
  for (const record of sourceRecords) {
    if (!record.id.startsWith(`quiz_attempt_checkpoint:${deviceUserId}:`)) continue;
    const payload = record.payload as CheckpointCopy | null;
    if (!payload || typeof payload.lessonId !== "string" || !payload.attemptId) {
      skipped += 1;
      continue;
    }
    const targetId = checkpointRecordId(accountUserId, payload.lessonId);
    const existing = await localFirstStore.get(targetId);
    if (existing) {
      skipped += 1;
      continue;
    }
    await localFirstStore.upsert({
      id: targetId,
      entity: "study_state",
      entityId: targetId,
      userId: accountUserId,
      payload: { ...payload },
    });
    copied += 1;
  }

  // Copy the browser recovery lane too. Keep the source key untouched.
  for (const { lessonId, value } of browserCopies) {
    const targetKey = CHECKPOINT_PREFIX + encodeURIComponent(accountUserId) + ":" + encodeURIComponent(lessonId);
    if (window.localStorage.getItem(targetKey) !== null) {
      skipped += 1;
      continue;
    }
    window.localStorage.setItem(targetKey, JSON.stringify(value));
    copied += 1;
  }

  return { copied, skipped };
}
