import type { StudyPlan, StudySession } from "@/lib/studyPlan/types";
import { localFirstStore } from "@/lib/local-first/store";

export interface LocalStudyPlanRecord {
  plan: StudyPlan;
  updatedAt: string;
}

export const studyPlanRecordId = (userId: string) => `study-plan:${userId}`;

export function isStudyPlanOwnedBy(plan: StudyPlan | null | undefined, userId: string): plan is StudyPlan {
  return Boolean(userId && plan && plan.userId === userId && plan.id && Array.isArray(plan.weeklySchedules));
}

export async function readLocalStudyPlan(userId: string): Promise<StudyPlan | null> {
  if (!userId) return null;
  const record = await localFirstStore.get<LocalStudyPlanRecord>(studyPlanRecordId(userId));
  if (!record || record.userId !== userId || record.entity !== "study_state" || record.deletedAt) return null;
  return isStudyPlanOwnedBy(record.payload?.plan, userId) ? record.payload.plan : null;
}

/** Cache a plan already returned by the authenticated server. This is a read-through cache, not a queued server mutation. */
export async function cacheStudyPlan(userId: string, plan: StudyPlan): Promise<void> {
  if (!userId || !isStudyPlanOwnedBy(plan, userId)) throw new Error("Study plan cache requires the authenticated owner");
  const id = studyPlanRecordId(userId);
  const existing = await localFirstStore.get<LocalStudyPlanRecord>(id);
  if (existing && existing.userId !== userId) throw new Error("Refusing to overwrite another user's study plan");
  await localFirstStore.hydrate({
    id,
    entity: "study_state",
    entityId: id,
    userId,
    payload: { plan, updatedAt: plan.updatedAt || new Date().toISOString() } satisfies LocalStudyPlanRecord,
    updatedAt: Date.parse(plan.updatedAt) || Date.now(),
    deviceId: existing?.deviceId ?? "server",
    version: (existing?.version ?? 0) + 1,
    syncVersion: existing?.syncVersion ?? 0,
  });
}

export async function clearLocalStudyPlan(userId: string): Promise<void> {
  if (!userId) return;
  const id = studyPlanRecordId(userId);
  const existing = await localFirstStore.get<LocalStudyPlanRecord>(id);
  if (!existing || existing.userId !== userId || existing.deletedAt) return;
  await localFirstStore.hydrate({
    ...existing,
    updatedAt: Date.now(),
    version: existing.version + 1,
    deletedAt: Date.now(),
  });
}


export interface StudyPlanProgressRecord {
  planId: string;
  completedSessionIds: string[];
  actualDurationMinutesBySession: Record<string, number>;
  completedAtBySession?: Record<string, string>;
  updatedAt: string;
}

export const studyPlanProgressRecordId = (userId: string, planId: string) =>
  `study-plan-progress:${userId}:${planId}`;

export function completedStudyPlanSessions(
  plan: StudyPlan,
  progress: StudyPlanProgressRecord | null,
): StudySession[] {
  if (!progress || progress.planId !== plan.id) return [];
  const completedIds = new Set(progress.completedSessionIds);
  const actualDurations = progress.actualDurationMinutesBySession ?? {};
  return plan.weeklySchedules.flatMap((week) => week.sessions)
    .filter((session) => completedIds.has(session.id))
    .map((session) => ({
      ...session,
      completed: true,
      ...(progress.completedAtBySession?.[session.id] ? { completedAt: progress.completedAtBySession[session.id] } : {}),
      ...(Number.isFinite(actualDurations[session.id]) && actualDurations[session.id] > 0
        ? { actualDurationMinutes: actualDurations[session.id] }
        : {}),
    }));
}

export async function readStudyPlanProgress(
  userId: string,
  planId: string,
): Promise<StudyPlanProgressRecord | null> {
  if (!userId || !planId) return null;
  const record = await localFirstStore.get<StudyPlanProgressRecord>(studyPlanProgressRecordId(userId, planId));
  if (!record || record.userId !== userId || record.entity !== "study_state" || record.deletedAt) return null;
  if (record.payload?.planId !== planId || !Array.isArray(record.payload.completedSessionIds)) return null;
  return record.payload;
}

export function mergeStudyPlanProgress(
  previous: StudyPlanProgressRecord | null,
  planId: string,
  sessionId: string,
  updatedAt: string,
  actualDurationMinutes?: number,
): StudyPlanProgressRecord {
  const existing = previous?.planId === planId ? previous : null;
  const completedSessionIds = Array.isArray(existing?.completedSessionIds)
    ? existing.completedSessionIds
    : [];
  const actualDurations = existing?.actualDurationMinutesBySession ?? {};
  const completedAt = existing?.completedAtBySession ?? {};
  return {
    planId,
    completedSessionIds: [...new Set([...completedSessionIds, sessionId])],
    actualDurationMinutesBySession: {
      ...actualDurations,
      ...(actualDurationMinutes === undefined ? {} : { [sessionId]: actualDurationMinutes }),
    },
    completedAtBySession: {
      ...completedAt,
      [sessionId]: completedAt[sessionId] ?? updatedAt,
    },
    updatedAt,
  };
}

export function mergeStudyPlanProgressSnapshots(
  local: StudyPlanProgressRecord | null,
  remote: StudyPlanProgressRecord | null,
  planId: string,
): StudyPlanProgressRecord {
  const localRecord = local?.planId === planId ? local : null;
  const remoteRecord = remote?.planId === planId ? remote : null;
  const ids = [...new Set([
    ...(localRecord?.completedSessionIds ?? []),
    ...(remoteRecord?.completedSessionIds ?? []),
  ])];
  const durations = {
    ...(remoteRecord?.actualDurationMinutesBySession ?? {}),
    ...(localRecord?.actualDurationMinutesBySession ?? {}),
  };
  const timestamps = {
    ...(remoteRecord?.completedAtBySession ?? {}),
    ...(localRecord?.completedAtBySession ?? {}),
  };
  return {
    planId,
    completedSessionIds: ids,
    actualDurationMinutesBySession: durations,
    completedAtBySession: timestamps,
    updatedAt: [localRecord?.updatedAt, remoteRecord?.updatedAt].filter(Boolean).sort().at(-1) ?? new Date().toISOString(),
  };
}

export async function mergeRemoteStudyPlanProgress(
  userId: string,
  planId: string,
  remote: StudyPlanProgressRecord,
): Promise<StudyPlanProgressRecord> {
  if (!userId || !planId || remote.planId !== planId) throw new Error("Remote study progress identity mismatch");
  const id = studyPlanProgressRecordId(userId, planId);
  const saved = await localFirstStore.upsert<StudyPlanProgressRecord>({
    id,
    entity: "study_state",
    entityId: id,
    userId,
    payload: remote,
    mergePayload: (previous) => mergeStudyPlanProgressSnapshots(previous, remote, planId),
  });
  return saved.payload;
}

export async function completeStudyPlanSession(
  userId: string,
  plan: StudyPlan,
  sessionId: string,
  actualDurationMinutes?: number,
): Promise<StudyPlanProgressRecord> {
  if (!userId || !isStudyPlanOwnedBy(plan, userId)) throw new Error("Study session completion requires the authenticated plan owner");
  const exists = plan.weeklySchedules.some((week) => week.sessions.some((session) => session.id === sessionId));
  if (!exists) throw new Error("Study session does not belong to this plan");
  if (actualDurationMinutes !== undefined && (!Number.isFinite(actualDurationMinutes) || actualDurationMinutes <= 0 || actualDurationMinutes > 1440)) {
    throw new Error("Actual study duration must be between 1 and 1440 minutes");
  }

  const id = studyPlanProgressRecordId(userId, plan.id);
  const updatedAt = new Date().toISOString();
  const saved = await localFirstStore.upsert<StudyPlanProgressRecord>({
    id,
    entity: "study_state",
    entityId: id,
    userId,
    payload: {
      planId: plan.id,
      completedSessionIds: [sessionId],
      actualDurationMinutesBySession: actualDurationMinutes === undefined ? {} : { [sessionId]: actualDurationMinutes },
      completedAtBySession: { [sessionId]: updatedAt },
      updatedAt,
    },
    // IndexedDB performs this merge inside the same read-write transaction as
    // the record and operation writes, so simultaneous completions cannot
    // overwrite one another with stale read-modify-write snapshots.
    mergePayload: (previous) => mergeStudyPlanProgress(
      previous,
      plan.id,
      sessionId,
      updatedAt,
      actualDurationMinutes,
    ),
  });
  return saved.payload;
}
