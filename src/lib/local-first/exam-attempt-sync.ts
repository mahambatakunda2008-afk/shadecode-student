import {
  type ExamAttemptCloudSnapshot,
  type LocalExamAttempt,
  type ExamAttemptSyncState,
} from "./exam-attempt";
import { getExamAttempt } from "./exam-attempt";
import { localFirstStore } from "./store";

type CloudRow = {
  attempt_id: string;
  server_revision: number | string;
  last_device_id: string;
  status: "active" | "submitted";
  payload: ExamAttemptCloudSnapshot;
  updated_at: string;
};

const CLOUD_RESTORE_TTL_MS = 5 * 60_000;
const lastCloudRestoreAtByUser = new Map<string, number>();

type SyncResponse =
  | { status: "accepted" | "already-applied"; serverRevision: number }
  | { status: "conflict"; serverRevision: number; cloudSnapshot: { attemptId: string; deviceId: string; status: "active" | "submitted"; payload: ExamAttemptCloudSnapshot; updatedAt: string } | null };

function newOperationId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (character) => {
    const value = Math.floor(Math.random() * 16);
    return (character === "x" ? value : (value & 3) | 8).toString(16);
  });
}

function isCloudAttempt(value: unknown, userId: string, attemptId: string): value is ExamAttemptCloudSnapshot {
  if (!value || typeof value !== "object") return false;
  const attempt = value as Partial<ExamAttemptCloudSnapshot>;
  return attempt.userId === userId && attempt.attemptId === attemptId &&
    (attempt.status === "active" || attempt.status === "submitted") &&
    Array.isArray(attempt.questions) && attempt.questions.length > 0 &&
    Array.isArray(attempt.answers) && Number.isFinite(attempt.startedAt);
}

function cloudPayload(attempt: LocalExamAttempt): ExamAttemptCloudSnapshot {
  if (!attempt.userId) throw new Error("Exam attempt is missing its authenticated owner.");
  const { sync: _localSync, ...payload } = attempt;
  return { ...payload, userId: attempt.userId };
}

async function requestJson<T>(url: string, token: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      ...init?.headers,
    },
  });
  if (!response.ok) throw new Error(`Exam attempt sync failed (${response.status})`);
  return response.json() as Promise<T>;
}

async function restoreMissingCloudAttempts(userId: string, token: string): Promise<CloudRow[]> {
  const response = await requestJson<{ attempts: CloudRow[] }>("/api/exam-attempt-sync", token);
  if (!Array.isArray(response.attempts)) return [];
  for (const row of response.attempts) {
    if (!row || typeof row.attempt_id !== "string" || !isCloudAttempt(row.payload, userId, row.attempt_id)) continue;
    const serverRevision = Number(row.server_revision);
    if (!Number.isSafeInteger(serverRevision) || serverRevision < 1) continue;
    const existing = await getExamAttempt(userId, row.attempt_id);
    if (existing) continue;
    const restored: LocalExamAttempt = {
      ...row.payload,
      sync: { serverRevision },
    };
    await localFirstStore.hydrate({
      id: `exam_attempt:${userId}:${row.attempt_id}`,
      entity: "exam_attempt",
      entityId: row.attempt_id,
      userId,
      payload: restored,
      updatedAt: Date.parse(row.updated_at) || Date.now(),
      deviceId: "server",
      version: 0,
      syncVersion: serverRevision,
    });
  }
  return response.attempts;
}

async function acknowledgeAttemptOperation(
  userId: string,
  attemptId: string,
  operationId: string,
  acceptedRevision: number,
): Promise<void> {
  const id = `exam_attempt:${userId}:${attemptId}`;
  const current = await getExamAttempt(userId, attemptId);
  if (!current) return;
  const currentPending = current.sync?.pendingOperation;
  const sync: ExamAttemptSyncState = {
    serverRevision: acceptedRevision,
    ...(currentPending && currentPending.operationId !== operationId
      ? { pendingOperation: { operationId: newOperationId(), baseServerRevision: acceptedRevision } }
      : {}),
    ...(current.sync?.conflict ? { conflict: current.sync.conflict } : {}),
  };
  await localFirstStore.upsert<LocalExamAttempt>({
    id,
    entity: "exam_attempt",
    entityId: attemptId,
    userId,
    payload: { ...current, sync },
    mergePayload: (latest) => {
      if (!latest || latest.userId !== userId || latest.attemptId !== attemptId) {
        throw new Error("Exam attempt changed ownership during sync acknowledgement");
      }
      const latestPending = latest.sync?.pendingOperation;
      if (latestPending?.operationId === operationId) return { ...latest, sync };
      if (!latestPending) return {
        ...latest,
        sync: { ...(latest.sync ?? { serverRevision: acceptedRevision }), serverRevision: acceptedRevision },
      };
      return {
        ...latest,
        sync: {
          ...(latest.sync ?? { serverRevision: acceptedRevision }),
          serverRevision: acceptedRevision,
          pendingOperation: {
            operationId: newOperationId(),
            baseServerRevision: acceptedRevision,
          },
        },
      };
    },
  });
}

async function ensurePendingAttemptOperation(userId: string, attemptId: string): Promise<void> {
  const id = `exam_attempt:${userId}:${attemptId}`;
  const current = await getExamAttempt(userId, attemptId);
  if (!current || current.sync?.pendingOperation || current.sync?.conflict) return;
  await localFirstStore.upsert<LocalExamAttempt>({
    id,
    entity: "exam_attempt",
    entityId: attemptId,
    userId,
    payload: current,
    mergePayload: (latest) => {
      if (!latest || latest.userId !== userId || latest.attemptId !== attemptId) {
        throw new Error("Exam attempt ownership changed while preparing cloud sync");
      }
      if (latest.sync?.pendingOperation || latest.sync?.conflict || (latest.sync?.serverRevision ?? 0) > 0) return latest;
      const baseServerRevision = Math.max(0, Math.floor(latest.sync?.serverRevision ?? 0));
      return {
        ...latest,
        sync: {
          serverRevision: baseServerRevision,
          pendingOperation: { operationId: newOperationId(), baseServerRevision },
        },
      };
    },
  });
}

async function recordAttemptConflict(
  userId: string,
  attemptId: string,
  response: Extract<SyncResponse, { status: "conflict" }>,
): Promise<void> {
  const cloud = response.cloudSnapshot;
  if (cloud && !isCloudAttempt(cloud.payload, userId, attemptId)) return;
  const id = `exam_attempt:${userId}:${attemptId}`;
  const current = await getExamAttempt(userId, attemptId);
  if (!current) return;
  await localFirstStore.upsert<LocalExamAttempt>({
    id,
    entity: "exam_attempt",
    entityId: attemptId,
    userId,
    payload: current,
    mergePayload: (latest) => {
      if (!latest || latest.userId !== userId || latest.attemptId !== attemptId) {
        throw new Error("Exam attempt changed ownership while recording a cloud conflict");
      }
      return {
        ...latest,
        sync: {
          ...(latest.sync ?? { serverRevision: 0 }),
          conflict: {
            serverRevision: response.serverRevision,
            cloudSnapshot: cloud?.payload ?? null,
            updatedAt: cloud?.updatedAt ?? new Date().toISOString(),
            deviceId: cloud?.deviceId ?? "server",
          },
        },
      };
    },
  });
}

/**
 * Cloud restore only fills empty local slots. Every upload is based on the
 * exact server revision stored with the local pending operation. A conflict
 * stores the cloud copy beside the local copy; it never replaces local work.
 */
export async function syncExamAttempts(
  userId: string,
  accessToken: string,
  shouldContinue: () => boolean | Promise<boolean> = () => true,
): Promise<{ synced: number; pending: number; conflicts: number }> {
  if (!userId || !accessToken) return { synced: 0, pending: 0, conflicts: 0 };
  const mayContinue = async () => {
    try { return await shouldContinue(); } catch { return false; }
  };
  if (!(await mayContinue())) return { synced: 0, pending: 0, conflicts: 0 };
  let cloudRows: CloudRow[] = [];
  const lastRestoreAt = lastCloudRestoreAtByUser.get(userId) ?? 0;
  if (Date.now() - lastRestoreAt >= CLOUD_RESTORE_TTL_MS) {
    try {
      cloudRows = await restoreMissingCloudAttempts(userId, accessToken);
      lastCloudRestoreAtByUser.set(userId, Date.now());
    } catch { /* Retry cloud restore on the next reconnect/interval without blocking local uploads. */ }
  }
  const cloudByAttempt = new Map(cloudRows.map((row) => [row.attempt_id, row]));
  const records = await localFirstStore.list<LocalExamAttempt>("exam_attempt", userId);
  let synced = 0;
  let pending = 0;
  let conflicts = 0;
  for (const record of records) {
    if (!(await mayContinue())) break;
    if (record.userId !== userId || record.deletedAt || record.payload?.userId !== userId) continue;
    let attempt = record.payload;
    if (!attempt.sync?.pendingOperation && !attempt.sync?.conflict && (attempt.sync?.serverRevision ?? 0) === 0) {
      const cloud = cloudByAttempt.get(attempt.attemptId);
      const cloudRevision = Number(cloud?.server_revision);
      if (cloud && Number.isSafeInteger(cloudRevision) && cloudRevision >= 1 &&
          isCloudAttempt(cloud.payload, userId, attempt.attemptId)) {
        await recordAttemptConflict(userId, attempt.attemptId, {
          status: "conflict",
          serverRevision: cloudRevision,
          cloudSnapshot: {
            attemptId: cloud.attempt_id,
            deviceId: cloud.last_device_id,
            status: cloud.status,
            payload: cloud.payload,
            updatedAt: cloud.updated_at,
          },
        });
        conflicts += 1;
        continue;
      }
      await ensurePendingAttemptOperation(userId, attempt.attemptId);
      attempt = (await getExamAttempt(userId, attempt.attemptId)) ?? attempt;
    }
    const operation = attempt.sync?.pendingOperation;
    if (!operation || attempt.sync?.conflict) continue;
    if (operation.baseServerRevision !== (attempt.sync?.serverRevision ?? 0)) {
      pending += 1;
      continue;
    }
    try {
      const response = await requestJson<SyncResponse>("/api/exam-attempt-sync", accessToken, {
        method: "POST",
        body: JSON.stringify({
          attemptId: attempt.attemptId,
          baseServerRevision: operation.baseServerRevision,
          operationId: operation.operationId,
          deviceId: record.deviceId,
          status: attempt.status,
          payload: cloudPayload(attempt),
        }),
      });
      if (!(await mayContinue())) { pending += 1; break; }
      if (response.status === "conflict") {
        await recordAttemptConflict(userId, attempt.attemptId, response);
        conflicts += 1;
        continue;
      }
      if (!Number.isSafeInteger(response.serverRevision) || response.serverRevision < 1) {
        throw new Error("Server returned an invalid exam attempt revision");
      }
      await acknowledgeAttemptOperation(userId, attempt.attemptId, operation.operationId, response.serverRevision);
      synced += 1;
    } catch {
      pending += 1;
    }
  }
  return { synced, pending, conflicts };
}

export async function resolveExamAttemptConflict(
  userId: string,
  attemptId: string,
  choice: "keep-local" | "use-cloud",
): Promise<void> {
  const current = await getExamAttempt(userId, attemptId);
  const conflict = current?.sync?.conflict;
  if (!current || !conflict) throw new Error("No exam attempt conflict is available to resolve.");
  const id = `exam_attempt:${userId}:${attemptId}`;
  if (choice === "keep-local") {
    if (conflict.cloudSnapshot?.status === "submitted") {
      throw new Error("A submitted cloud attempt is final. Restore it instead of overwriting it.");
    }
    await localFirstStore.upsert<LocalExamAttempt>({
      id,
      entity: "exam_attempt",
      entityId: attemptId,
      userId,
      payload: current,
      mergePayload: (latest) => {
        if (!latest || latest.userId !== userId || latest.attemptId !== attemptId) {
          throw new Error("Exam attempt ownership changed during conflict resolution");
        }
        return {
          ...latest,
          sync: {
            serverRevision: conflict.serverRevision,
            pendingOperation: {
              operationId: newOperationId(),
              baseServerRevision: conflict.cloudSnapshot ? conflict.serverRevision : 0,
            },
          },
        };
      },
    });
    return;
  }
  const cloud = conflict.cloudSnapshot;
  if (!cloud) throw new Error("There is no cloud snapshot to restore for this conflict.");
  if (current.status === "submitted" && cloud.status === "active") {
    throw new Error("This device has already submitted the attempt. Keep the submitted local version.");
  }
  await localFirstStore.upsert<LocalExamAttempt>({
    id,
    entity: "exam_attempt",
    entityId: attemptId,
    userId,
    payload: { ...cloud, sync: { serverRevision: conflict.serverRevision } },
    mergePayload: (latest) => {
      if (!latest || latest.userId !== userId || latest.attemptId !== attemptId) {
        throw new Error("Exam attempt ownership changed during cloud restore");
      }
      return { ...cloud, sync: { serverRevision: conflict.serverRevision } };
    },
  });
}
