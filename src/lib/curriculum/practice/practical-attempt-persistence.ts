import { localFirstStore } from "@/lib/local-first/store";
import type { LocalRecord } from "@/lib/local-first/types";
import {
  restorePracticalAttempt,
  type PracticalAttempt,
  type PracticalPracticeSet,
} from "./biology-practical-attempt";

/** Stable per-account identity keeps one learner's practical work separate from another's. */
export function practicalAttemptRecordId(userId: string, practiceSetId: string): string {
  if (!userId || !practiceSetId) throw new Error("A user and practical set are required");
  return `practical-attempt:${userId}:${practiceSetId}`;
}

export async function savePracticalAttempt(
  userId: string,
  set: PracticalPracticeSet,
  attempt: PracticalAttempt,
): Promise<LocalRecord<PracticalAttempt>> {
  if (!userId || attempt.practiceSetId !== set.id) {
    throw new Error("Practical attempt does not belong to this account and practice set");
  }
  const safeAttempt = restorePracticalAttempt(set, attempt);
  return localFirstStore.upsert({
    id: practicalAttemptRecordId(userId, set.id),
    entity: "practical_attempt",
    entityId: set.id,
    userId,
    payload: safeAttempt,
  });
}

export async function getPracticalAttempt(
  userId: string,
  set: PracticalPracticeSet,
): Promise<PracticalAttempt | null> {
  if (!userId || !set.id) return null;
  const record = await localFirstStore.get<PracticalAttempt>(practicalAttemptRecordId(userId, set.id));
  if (!record || record.userId !== userId || record.entity !== "practical_attempt" || record.deletedAt) return null;
  if (record.payload?.practiceSetId !== set.id) return null;
  return restorePracticalAttempt(set, record.payload);
}
