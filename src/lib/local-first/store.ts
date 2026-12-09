import { localFirstDB } from "./db";
import type { LocalConflict, LocalEntity, LocalOperation, LocalRecord, SyncBundle, SyncResult } from "./types";

export interface LocalProgress {
  lessonId: string;
  userId: string;
  completed: boolean;
  progress: number;
  quizScore?: number;
  lastUpdated: string;
}

function createId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}
function progressRecordId(userId: string, lessonId: string): string { return `progress:${userId}:${lessonId}`; }
async function getDeviceId(): Promise<string> { return localFirstDB.getOrCreateDeviceId(createId); }
function compareRecords(a: LocalRecord, b: LocalRecord): number { if (a.version !== b.version) return a.version - b.version; if (a.updatedAt !== b.updatedAt) return a.updatedAt - b.updatedAt; return a.deviceId.localeCompare(b.deviceId); }

export class LocalFirstStore {
  async deviceId(): Promise<string> { return getDeviceId(); }
  async get<T>(id: string): Promise<LocalRecord<T> | null> { return localFirstDB.getRecord<T>(id); }
  async list<T = unknown>(userId: string): Promise<LocalRecord<T>[]>;
  async list<T = unknown>(entity: LocalEntity, userId: string): Promise<LocalRecord<T>[]>;
  async list<T = unknown>(first: string, second?: string): Promise<LocalRecord<T>[]> {
    const entity = second ? first as LocalEntity : undefined;
    const userId = second ?? first;
    const records = await localFirstDB.getRecords(userId);
    return (entity ? records.filter((record) => record.entity === entity) : records) as LocalRecord<T>[];
  }
  async listOperations(userId: string): Promise<LocalOperation[]> { return localFirstDB.getOperations(userId); }
  async listPendingOperations(userId: string): Promise<LocalOperation[]> { return localFirstDB.getPendingOperations(userId); }
  async listConflicts(userId: string): Promise<LocalConflict[]> { return localFirstDB.getConflicts(userId); }
  /**
   * Copies a device-owned local-first workspace into a verified account
   * namespace. Original device rows remain untouched. Account collisions are
   * preserved by assigning imported records a deterministic device-import ID.
   */
  async copyDeviceWorkspaceToAccount(deviceUserId: string, accountUserId: string): Promise<{ copiedRecords: number; copiedOperations: number; copiedConflicts: number; skipped: number }> {
    if (!deviceUserId.startsWith("device:") || !accountUserId || accountUserId.startsWith("device:")) {
      throw new Error("Local-first handoff requires a device workspace and a verified account ID");
    }
    const [sourceRecords, sourceOperations, sourceConflicts, targetOperations] = await Promise.all([
      localFirstDB.getRecords(deviceUserId),
      localFirstDB.getOperations(deviceUserId),
      localFirstDB.getConflicts(deviceUserId),
      localFirstDB.getOperations(accountUserId),
    ]);
    const knownOperationIds = new Set(targetOperations.map((operation) => operation.id));
    const recordIdMap = new Map<string, string>();
    const mergedProgress = new Map<string, { record: LocalRecord; sourceOperations: LocalOperation[] }>();
    let copiedRecords = 0;
    let copiedOperations = 0;
    let copiedConflicts = 0;
    let skipped = 0;

    for (const record of sourceRecords) {
      const payloadObject = record.payload && typeof record.payload === "object" && !Array.isArray(record.payload)
        ? record.payload as Record<string, unknown>
        : null;
      const lessonId = record.entity === "progress" && typeof payloadObject?.lessonId === "string"
        ? payloadObject.lessonId
        : null;
      const canonicalId = lessonId ? progressRecordId(accountUserId, lessonId) : record.id;
      const existing = await localFirstDB.getRecord(canonicalId);

      if (lessonId && existing?.userId === accountUserId && existing.entity === "progress") {
        const current = existing.payload && typeof existing.payload === "object" && !Array.isArray(existing.payload)
          ? existing.payload as Record<string, unknown>
          : {};
        const incoming = payloadObject ?? {};
        const currentTime = Date.parse(String(current.lastUpdated ?? "")) || existing.updatedAt;
        const incomingTime = Date.parse(String(incoming.lastUpdated ?? "")) || record.updatedAt;
        const newest = incomingTime > currentTime ? incoming : current;
        const mergedPayload = {
          ...current,
          ...incoming,
          ...newest,
          lessonId,
          userId: accountUserId,
          completed: current.completed === true || incoming.completed === true,
          progress: Math.max(
            typeof current.progress === "number" ? current.progress : 0,
            typeof incoming.progress === "number" ? incoming.progress : 0,
          ),
          ...(typeof newest.quizScore === "number" ? { quizScore: newest.quizScore } : {}),
          lastUpdated: new Date(Math.max(currentTime, incomingTime)).toISOString(),
        };
        const mergedRecord: LocalRecord = {
          ...existing,
          payload: mergedPayload,
          updatedAt: Math.max(existing.updatedAt, record.updatedAt),
          version: Math.max(existing.version, record.version) + 1,
        };
        await localFirstDB.putRecord(mergedRecord);
        recordIdMap.set(record.id, canonicalId);
        mergedProgress.set(lessonId, {
          record: mergedRecord,
          sourceOperations: sourceOperations.filter((operation) =>
            operation.entity === "progress" && operation.entityId === lessonId && !operation.syncedAt
          ),
        });
        copiedRecords += 1;
        continue;
      }

      const targetId = existing
        ? `${canonicalId}:device-import:${encodeURIComponent(deviceUserId)}`
        : canonicalId;
      const targetCollision = await localFirstDB.getRecord(targetId);
      if (targetCollision) {
        recordIdMap.set(record.id, targetCollision.userId === accountUserId ? targetId : "");
        skipped += 1;
        continue;
      }
      recordIdMap.set(record.id, targetId);
      const payload = payloadObject
        ? { ...payloadObject, ...(Object.prototype.hasOwnProperty.call(payloadObject, "userId") ? { userId: accountUserId } : {}) }
        : record.payload;
      await localFirstDB.putRecord({ ...record, id: targetId, userId: accountUserId, payload });
      copiedRecords += 1;
    }

    const mergedProgressOperationIds = new Set<string>();
    for (const [lessonId, merge] of mergedProgress) {
      const latestPending = [...merge.sourceOperations].sort((a, b) =>
        b.lamport - a.lamport || b.timestamp.localeCompare(a.timestamp)
      )[0];
      if (!latestPending) continue;
      const id = `${latestPending.id}:handoff:${encodeURIComponent(accountUserId)}`;
      mergedProgressOperationIds.add(id);
      if (knownOperationIds.has(id)) {
        skipped += 1;
        continue;
      }
      await localFirstDB.putOperation({
        ...latestPending,
        id,
        userId: accountUserId,
        entityId: lessonId,
        recordId: merge.record.id,
        kind: "update",
        payload: merge.record.payload,
        baseVersion: merge.record.syncVersion ?? latestPending.baseVersion ?? 0,
        lamport: Math.max(latestPending.lamport, merge.record.version) + 1,
      });
      knownOperationIds.add(id);
      copiedOperations += 1;
    }

    for (const operation of sourceOperations) {
      if (operation.entity === "progress" && mergedProgress.has(operation.entityId)) {
        skipped += 1;
        continue;
      }
      if (knownOperationIds.has(operation.id)) {
        skipped += 1;
        continue;
      }
      const mappedRecordId = operation.recordId ? recordIdMap.get(operation.recordId) : undefined;
      if (operation.recordId && !mappedRecordId) {
        skipped += 1;
        continue;
      }
      const payload = operation.payload && typeof operation.payload === "object" && !Array.isArray(operation.payload)
        ? { ...(operation.payload as Record<string, unknown>), ...(Object.prototype.hasOwnProperty.call(operation.payload, "userId") ? { userId: accountUserId } : {}) }
        : operation.payload;
      await localFirstDB.putOperation({ ...operation, userId: accountUserId, ...(mappedRecordId ? { recordId: mappedRecordId } : {}), ...(payload === undefined ? {} : { payload }) });
      knownOperationIds.add(operation.id);
      copiedOperations += 1;
    }

    for (const conflict of sourceConflicts) {
      const id = `${conflict.id}:device-import:${encodeURIComponent(deviceUserId)}`;
      const winner = { ...conflict.winner, userId: accountUserId, ...(conflict.winner.recordId && recordIdMap.get(conflict.winner.recordId) ? { recordId: recordIdMap.get(conflict.winner.recordId)! } : {}) };
      const loser = { ...conflict.loser, userId: accountUserId, ...(conflict.loser.recordId && recordIdMap.get(conflict.loser.recordId) ? { recordId: recordIdMap.get(conflict.loser.recordId)! } : {}) };
      if (await localFirstDB.getConflict(id)) {
        skipped += 1;
        continue;
      }
      await localFirstDB.putConflict({ ...conflict, id, userId: accountUserId, winner, loser });
      copiedConflicts += 1;
    }

    return { copiedRecords, copiedOperations, copiedConflicts, skipped };
  }
  async recordConflict(conflict: LocalConflict): Promise<void> { if (!conflict.userId) throw new Error("Conflict requires an authenticated user"); if (conflict.winner.userId !== conflict.userId || conflict.loser.userId !== conflict.userId) throw new Error("Conflict operations must belong to the authenticated user"); await localFirstDB.putConflict(conflict); }
  async acknowledgeOperation(id: string): Promise<void> { await localFirstDB.markOperationSynced(id); }
  async acknowledgeEntityOperations(userId: string, entity: LocalEntity, entityId: string, throughLamport?: number): Promise<void> { const pending = await localFirstDB.getPendingOperations(userId); for (const operation of pending) { if (operation.entity !== entity || operation.entityId !== entityId) continue; if (throughLamport !== undefined && operation.lamport > throughLamport) continue; await localFirstDB.markOperationSynced(operation.id); } }
  async markRecordSynced(userId: string, entity: LocalEntity, entityId: string, syncVersion: number): Promise<void> { await localFirstDB.markRecordSynced(userId, entity, entityId, syncVersion); }
  async hydrate<T>(record: LocalRecord<T>): Promise<void> { if (!record.userId) throw new Error("Local hydration requires an authenticated user"); const existing = await localFirstDB.getRecord<T>(record.id); if (existing && existing.userId !== record.userId) throw new Error("Refusing to hydrate a record owned by another user"); if (!existing || compareRecords(record, existing) > 0) await localFirstDB.putRecord(record); }
  async upsert<T>(input: { id?: string; entity: LocalEntity; entityId?: string; userId: string; payload: T }): Promise<LocalRecord<T>> { if (!input.userId) throw new Error("Local mutation requires an authenticated user"); const id = input.id ?? createId(); return localFirstDB.mutateRecord({ id, entity: input.entity, entityId: input.entityId, userId: input.userId, payload: input.payload, deviceId: await getDeviceId() }); }
  async saveProgress(progress: LocalProgress): Promise<LocalRecord<LocalProgress>> { if (!progress.userId || !progress.lessonId) throw new Error("Progress requires an authenticated user and lesson"); const id = progressRecordId(progress.userId, progress.lessonId); const payload = { ...progress, lastUpdated: progress.lastUpdated || new Date().toISOString() }; return localFirstDB.mutateRecord({ id, entity: "progress", entityId: progress.lessonId, userId: progress.userId, payload, deviceId: await getDeviceId() }); }
  async hydrateProgress(progress: LocalProgress, updatedAt?: number): Promise<void> { if (!progress.userId || !progress.lessonId) throw new Error("Progress hydration requires an authenticated user and lesson"); await this.hydrate({ id: progressRecordId(progress.userId, progress.lessonId), entity: "progress", entityId: progress.lessonId, userId: progress.userId, payload: progress, updatedAt: updatedAt ?? (Date.parse(progress.lastUpdated) || Date.now()), deviceId: "server", version: 0, syncVersion: 0 }); }
  async getProgress(lessonId: string, userId: string): Promise<LocalProgress | null> { if (!lessonId || !userId) return null; const record = await localFirstDB.getRecord<LocalProgress>(progressRecordId(userId, lessonId)); if (!record || record.userId !== userId || record.deletedAt) return null; return record.payload; }
  async listPendingProgress(userId: string): Promise<LocalProgress[]> { if (!userId) return []; const operations = await localFirstDB.getPendingOperations(userId); const progressIds = new Set(operations.filter((op) => op.entity === "progress" && op.kind !== "delete").map((op) => op.entityId)); const result: LocalProgress[] = []; for (const lessonId of progressIds) { const progress = await this.getProgress(lessonId, userId); if (progress) result.push(progress); } return result; }
  async acknowledgeProgress(userId: string, lessonId: string): Promise<void> { await this.acknowledgeEntityOperations(userId, "progress", lessonId); }
  async remove(input: { id: string; entity: LocalEntity; userId: string }): Promise<void> { if (!input.userId) throw new Error("Local mutation requires an authenticated user"); await localFirstDB.mutateRecord({ id: input.id, entity: input.entity, userId: input.userId, payload: null, deviceId: await getDeviceId(), deletedAt: Date.now() }); }
  async exportBundle(userId: string): Promise<SyncBundle> { if (!userId) throw new Error("Cannot export a bundle without an authenticated user"); const [records, operations, deviceId, lamportMeta] = await Promise.all([localFirstDB.getRecords(userId), localFirstDB.getOperations(userId), getDeviceId(), localFirstDB.getMeta("lamport")]); const sequenceMeta = await localFirstDB.getMeta(`sequence:${deviceId}`); return { version: 2, exportedAt: Date.now(), userId, deviceId, lamport: typeof lamportMeta?.value === "number" ? lamportMeta.value : 0, sequence: typeof sequenceMeta?.value === "number" ? sequenceMeta.value : 0, records, operations }; }
  async importBundle(bundle: SyncBundle, expectedUserId?: string): Promise<SyncResult> { if (bundle.version !== 2) throw new Error("Unsupported Shadecode sync bundle version"); if (expectedUserId && bundle.userId !== expectedUserId) throw new Error("This sync bundle belongs to a different account"); if (!bundle.userId) throw new Error("Sync bundle has no owner"); let imported = 0, skipped = 0, conflicts = 0; const localOperations = await localFirstDB.getOperations(bundle.userId); const knownOperationIds = new Set(localOperations.map((operation) => operation.id)); for (const operation of bundle.operations) { if (operation.userId !== bundle.userId) throw new Error("Sync bundle contains an operation owned by another user"); if (!knownOperationIds.has(operation.id)) await localFirstDB.putOperation({ ...operation, syncedAt: operation.syncedAt ?? new Date().toISOString() }); } for (const remote of bundle.records) { if (remote.userId !== bundle.userId) throw new Error("Sync bundle contains a record owned by another user"); const local = await localFirstDB.getRecord(remote.id); if (local && local.userId !== bundle.userId) throw new Error("Sync bundle attempts to overwrite another user's local record"); if (!local) { await localFirstDB.putRecord(remote); imported += 1; continue; } const comparison = compareRecords(remote, local); if (comparison > 0) { await localFirstDB.putRecord(remote); imported += 1; if (local.deviceId !== remote.deviceId) conflicts += 1; } else skipped += 1; } const localLamport = await localFirstDB.getMeta("lamport"); if (bundle.lamport > (typeof localLamport?.value === "number" ? localLamport.value : 0)) await localFirstDB.putMeta({ key: "lamport", value: bundle.lamport }); return { imported, skipped, conflicts }; }
  async clearUser(userId: string): Promise<void> { if (userId) await localFirstDB.clearUser(userId); }
}
export const localFirstStore = new LocalFirstStore();
