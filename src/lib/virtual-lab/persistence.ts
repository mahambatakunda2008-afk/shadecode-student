import { localFirstStore } from "@/lib/local-first/store";
import type { LocalRecord } from "@/lib/local-first/types";
import { isValidVirtualLabAnalysis, type VirtualLabAnalysis } from "./analysis";
import { isValidVirtualLabAttempt, type VirtualLabAttempt } from "./attempts";

/**
 * Virtual Lab uses the canonical Shadecode local-first store.
 * Attempts and Cortex reviews are separate records so analysis never overwrites
 * the learner's original evidence.
 */
export function virtualLabAttemptRecordId(userId: string, attemptId: string): string {
  if (!userId || !attemptId) throw new Error("A user and attempt id are required");
  return `virtual-lab-attempt:${userId}:${attemptId}`;
}

export function virtualLabAnalysisRecordId(attemptId: string, analysedAt: string): string {
  if (!attemptId || !analysedAt || !Number.isFinite(Date.parse(analysedAt))) {
    throw new Error("A valid attempt id and analysis timestamp are required");
  }
  return `virtual-lab-analysis:${attemptId}:${analysedAt}`;
}

export async function saveVirtualLabAttempt(
  userId: string,
  attempt: VirtualLabAttempt,
): Promise<LocalRecord<VirtualLabAttempt>> {
  if (!userId || attempt.ownerId !== userId) {
    throw new Error("Virtual Lab attempt owner does not match the authenticated user");
  }
  if (!isValidVirtualLabAttempt(attempt)) {
    throw new Error("Cannot save an invalid Virtual Lab attempt");
  }
  return localFirstStore.upsert({
    id: virtualLabAttemptRecordId(userId, attempt.id),
    entity: "virtual_lab_attempt",
    entityId: attempt.id,
    userId,
    payload: attempt,
  });
}

export async function getVirtualLabAttempt(
  userId: string,
  attemptId: string,
): Promise<VirtualLabAttempt | null> {
  if (!userId || !attemptId) return null;
  const record = await localFirstStore.get<VirtualLabAttempt>(
    virtualLabAttemptRecordId(userId, attemptId),
  );
  if (!record || record.userId !== userId || record.deletedAt) return null;
  if (record.entity !== "virtual_lab_attempt" || !isValidVirtualLabAttempt(record.payload)) return null;
  if (record.payload.ownerId !== userId || record.payload.id !== attemptId) return null;
  return record.payload;
}

export async function listVirtualLabAttempts(
  userId: string,
): Promise<VirtualLabAttempt[]> {
  if (!userId) return [];
  const records = await localFirstStore.list<VirtualLabAttempt>("virtual_lab_attempt", userId);
  return records
    .filter(record => !record.deletedAt && record.userId === userId)
    .map(record => record.payload)
    .filter(attempt => isValidVirtualLabAttempt(attempt) && attempt.ownerId === userId);
}

export async function saveVirtualLabAnalysis(
  userId: string,
  attempt: VirtualLabAttempt,
  analysis: VirtualLabAnalysis,
): Promise<LocalRecord<VirtualLabAnalysis>> {
  if (!userId || attempt.ownerId !== userId) {
    throw new Error("Virtual Lab attempt owner does not match the authenticated user");
  }
  if (!isValidVirtualLabAttempt(attempt) || !isValidVirtualLabAnalysis(analysis)) {
    throw new Error("Cannot save invalid Virtual Lab analysis or attempt");
  }
  if (analysis.attemptId !== attempt.id ||
      analysis.activityId !== attempt.activityId ||
      analysis.activityVersion !== attempt.activityVersion) {
    throw new Error("Analysis does not belong to this exact Virtual Lab attempt and activity version");
  }
  return localFirstStore.upsert({
    id: virtualLabAnalysisRecordId(attempt.id, analysis.analysedAt),
    entity: "virtual_lab_analysis",
    entityId: attempt.id,
    userId,
    payload: analysis,
  });
}

export async function listVirtualLabAnalyses(
  userId: string,
  attemptId: string,
): Promise<VirtualLabAnalysis[]> {
  if (!userId || !attemptId) return [];
  const records = await localFirstStore.list<VirtualLabAnalysis>("virtual_lab_analysis", userId);
  return records
    .filter(record => !record.deletedAt && record.userId === userId && record.entityId === attemptId)
    .map(record => record.payload)
    .filter(analysis => isValidVirtualLabAnalysis(analysis) && analysis.attemptId === attemptId);
}
