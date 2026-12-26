import type { LocalMeta, LocalOperation, LocalRecord, LocalConflict } from "./types";
import { createOperationId } from "./operations";
import { withAccountDataWriteLock } from "@/lib/offline/accountWriteBarrier";

const DB_NAME = "shadecode-local-first";
const DB_VERSION = 4;
const STORES = { records: "records", operations: "operations", meta: "meta", conflicts: "conflicts" } as const;
const LAMPORT_KEY = "lamport";
const DEVICE_ID_KEY = "deviceId";
const SEQUENCE_PREFIX = "sequence:";
export function matchesLocalEntityIdentity(
  record: Pick<LocalRecord, "id" | "entity" | "entityId" | "payload">,
  entity: LocalRecord["entity"],
  entityId: string,
): boolean {
  if (record.entity !== entity) return false;
  if ((record.entityId ?? record.id) === entityId) return true;
  if (entity === "progress" && record.payload && typeof record.payload === "object") {
    return (record.payload as { lessonId?: unknown }).lessonId === entityId;
  }
  return false;
}


class LocalFirstDB {
  private db: IDBDatabase | null = null;

  async init(): Promise<void> {
    if (this.db) return;
    if (typeof indexedDB === "undefined") throw new Error("IndexedDB is unavailable in this environment");
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onerror = () => reject(request.error);
      request.onsuccess = () => { this.db = request.result; this.db.onversionchange = () => { this.db?.close(); this.db = null; }; resolve(); };
      request.onupgradeneeded = (event) => {
        const db = request.result;
        const oldVersion = event.oldVersion;
        if (!db.objectStoreNames.contains(STORES.records)) {
          const store = db.createObjectStore(STORES.records, { keyPath: "id" });
          store.createIndex("userId", "userId", { unique: false }); store.createIndex("entity", "entity", { unique: false }); store.createIndex("updatedAt", "updatedAt", { unique: false });
        }
        if (!db.objectStoreNames.contains(STORES.operations)) {
          const store = db.createObjectStore(STORES.operations, { keyPath: "id" });
          store.createIndex("userId", "userId", { unique: false }); store.createIndex("lamport", "lamport", { unique: false }); store.createIndex("timestamp", "timestamp", { unique: false }); store.createIndex("deviceId", "deviceId", { unique: false }); store.createIndex("sequence", "sequence", { unique: false });
        } else if (oldVersion < 2) {
          const store = request.transaction!.objectStore(STORES.operations);
          if (!store.indexNames.contains("deviceId")) store.createIndex("deviceId", "deviceId", { unique: false });
          if (!store.indexNames.contains("sequence")) store.createIndex("sequence", "sequence", { unique: false });
          const perDevice = new Map<string, number>(); const cursorRequest = store.openCursor();
          cursorRequest.onsuccess = () => {
            const cursor = cursorRequest.result; if (!cursor) return;
            const old = cursor.value as Record<string, unknown>;
            if (old.kind === undefined && typeof old.type === "string") {
              const deviceId = typeof old.deviceId === "string" ? old.deviceId : "legacy"; const sequence = (perDevice.get(deviceId) ?? 0) + 1; perDevice.set(deviceId, sequence);
              cursor.delete(); store.put({ id: createOperationId(deviceId, sequence), deviceId, userId: String(old.userId ?? ""), entity: String(old.entity ?? "study_state"), entityId: String(old.recordId ?? ""), recordId: String(old.recordId ?? ""), kind: old.type === "delete" ? "delete" : "update", payload: old.payload, timestamp: new Date(Number(old.timestamp ?? Date.now())).toISOString(), sequence, lamport: Number(old.lamport ?? sequence) });
            }
            cursor.continue();
          };
        }
        if (!db.objectStoreNames.contains(STORES.meta)) db.createObjectStore(STORES.meta, { keyPath: "key" });
        if (!db.objectStoreNames.contains(STORES.conflicts)) { const store = db.createObjectStore(STORES.conflicts, { keyPath: "id" }); store.createIndex("userId", "userId", { unique: false }); store.createIndex("entity", "entity", { unique: false }); store.createIndex("createdAt", "createdAt", { unique: false }); }
      };
    });
  }

  private async transaction<T>(storeName: string, mode: IDBTransactionMode, run: (store: IDBObjectStore, resolve: (value: T) => void, reject: (reason?: unknown) => void) => void): Promise<T> {
    await this.init();
    return new Promise<T>((resolve, reject) => {
      const transaction = this.db!.transaction(storeName, mode);
      const store = transaction.objectStore(storeName);
      let result: T;
      let hasResult = false;
      let settled = false;
      const setResult = (value: T) => { result = value; hasResult = true; };
      const fail = (reason?: unknown) => { if (!settled) { settled = true; reject(reason ?? new Error("IndexedDB transaction failed")); } };
      run(store, setResult, fail);
      transaction.oncomplete = () => {
        if (settled) return;
        settled = true;
        if (hasResult) resolve(result!);
        else reject(new Error("IndexedDB transaction completed without a result"));
      };
      transaction.onerror = () => fail(transaction.error);
      transaction.onabort = () => fail(transaction.error ?? new Error("IndexedDB transaction aborted"));
    });
  }

  async getOrCreateDeviceId(createId: () => string): Promise<string> {
    await this.init();
    return new Promise<string>((resolve, reject) => {
      const transaction = this.db!.transaction(STORES.meta, "readwrite"); const store = transaction.objectStore(STORES.meta); const request = store.get(DEVICE_ID_KEY); let deviceId: string | null = null;
      request.onsuccess = () => { const value = request.result?.value; if (typeof value === "string" && value) { deviceId = value; return; } deviceId = createId(); store.put({ key: DEVICE_ID_KEY, value: deviceId }); };
      request.onerror = () => reject(request.error); transaction.oncomplete = () => resolve(deviceId!); transaction.onerror = () => reject(transaction.error); transaction.onabort = () => reject(transaction.error ?? new Error("Device identity transaction aborted"));
    });
  }

  async putRecord(record: LocalRecord): Promise<void> { return withAccountDataWriteLock(record.userId, async () => { await this.transaction<void>(STORES.records, "readwrite", (store, resolve, reject) => { const request = store.put(record); request.onsuccess = () => resolve(); request.onerror = () => reject(request.error); }); }); }

  async mutateRecord<T>(input: { id: string; entity: LocalRecord["entity"]; entityId?: string; userId: string; payload: T; mergePayload?: (existingPayload: T | null) => T; deviceId: string; deletedAt?: number }): Promise<LocalRecord<T>> {
    if (!input.userId) throw new Error("Local mutation requires an authenticated user");
    return withAccountDataWriteLock(input.userId, async () => {
    await this.init();
    return new Promise<LocalRecord<T>>((resolve, reject) => {
      const transaction = this.db!.transaction([STORES.records, STORES.operations, STORES.meta], "readwrite"); const records = transaction.objectStore(STORES.records); const operations = transaction.objectStore(STORES.operations); const meta = transaction.objectStore(STORES.meta);
      const existingRequest = records.get(input.id); const sequenceKey = `${SEQUENCE_PREFIX}${input.deviceId}`; let existing: LocalRecord | undefined; let sequence = 0; let lamport = 0; let result: LocalRecord<T> | undefined; let settled = false;
      const fail = (error: unknown) => { if (!settled) { settled = true; reject(error); } try { transaction.abort(); } catch {} };
      existingRequest.onsuccess = () => {
        existing = existingRequest.result as LocalRecord | undefined;
        if (existing && existing.userId !== input.userId) return fail(new Error("Refusing to mutate a record owned by another user"));
        const lamportRequest = meta.get(LAMPORT_KEY); const sequenceRequest = meta.get(sequenceKey); let ready = 0;
        const finishClock = () => {
          ready += 1; if (ready !== 2) return; lamport += 1; sequence += 1; const now = Date.now();
          const baseVersion = existing?.syncVersion ?? 0;
          const payload = input.mergePayload ? input.mergePayload((existing?.payload as T | undefined) ?? null) : input.payload;
          result = { id: input.id, entity: input.entity, entityId: input.entityId ?? input.id, userId: input.userId, payload, updatedAt: now, deviceId: input.deviceId, version: lamport, syncVersion: baseVersion, ...(input.deletedAt === undefined ? {} : { deletedAt: input.deletedAt }) };
          const operation: LocalOperation<T> = { id: createOperationId(input.deviceId, sequence), recordId: input.id, entity: input.entity, entityId: input.entityId ?? input.id, userId: input.userId, deviceId: input.deviceId, kind: input.deletedAt === undefined ? (existing && !existing.deletedAt ? "update" : "create") : "delete", ...(input.deletedAt === undefined ? { payload } : {}), timestamp: new Date(now).toISOString(), sequence, lamport, baseVersion };
          records.put(result); operations.put(operation); meta.put({ key: LAMPORT_KEY, value: lamport }); meta.put({ key: sequenceKey, value: sequence });
        };
        lamportRequest.onsuccess = () => { lamport = typeof lamportRequest.result?.value === "number" ? lamportRequest.result.value : 0; finishClock(); };
        sequenceRequest.onsuccess = () => { sequence = typeof sequenceRequest.result?.value === "number" ? sequenceRequest.result.value : 0; finishClock(); };
        lamportRequest.onerror = () => fail(lamportRequest.error); sequenceRequest.onerror = () => fail(sequenceRequest.error);
      };
      existingRequest.onerror = () => fail(existingRequest.error);
      transaction.oncomplete = () => { if (!settled) { if (result) { settled = true; resolve(result); } else { settled = true; reject(new Error("Local mutation completed without a result")); } } };
      transaction.onerror = () => { if (!settled) { settled = true; reject(transaction.error ?? new Error("Local mutation failed")); } };
      transaction.onabort = () => { if (!settled) { settled = true; reject(transaction.error ?? new Error("Local mutation aborted")); } };
    });
    });
  }

  async putRecordAndOperation(record: LocalRecord, operation: LocalOperation): Promise<void> { if (!record.userId || operation.userId !== record.userId) throw new Error("Local record and operation owners must match"); return withAccountDataWriteLock(record.userId, async () => { await this.init(); await new Promise<void>((resolve, reject) => { const transaction = this.db!.transaction([STORES.records, STORES.operations], "readwrite"); transaction.objectStore(STORES.records).put(record); transaction.objectStore(STORES.operations).put(operation); transaction.oncomplete = () => resolve(); transaction.onerror = () => reject(transaction.error); transaction.onabort = () => reject(transaction.error ?? new Error("Local mutation aborted")); }); }); }
  async getRecord<T = unknown>(id: string): Promise<LocalRecord<T> | null> { return this.transaction<LocalRecord<T> | null>(STORES.records, "readonly", (store, resolve, reject) => { const request = store.get(id); request.onsuccess = () => resolve(request.result ?? null); request.onerror = () => reject(request.error); }); }
  async deleteRecordAndOperationsIfOwned(
    id: string,
    userId: string,
    entity: LocalRecord["entity"],
    entityId: string,
  ): Promise<boolean> {
    if (!id || !userId || !entity || !entityId) return false;
    return withAccountDataWriteLock(userId, async () => {
    await this.init();
    return new Promise<boolean>((resolve, reject) => {
      const transaction = this.db!.transaction([STORES.records, STORES.operations], "readwrite");
      const records = transaction.objectStore(STORES.records);
      const operations = transaction.objectStore(STORES.operations);
      const recordRequest = records.get(id);
      const operationsRequest = operations.index("userId").getAll(userId);
      let recordReady = false;
      let operationsReady = false;
      let deleted = false;
      const finish = () => {
        if (!recordReady || !operationsReady) return;
        const record = recordRequest.result as LocalRecord | undefined;
        if (record && record.userId !== userId) return;
        if (record?.entity === entity) {
          records.delete(id);
          deleted = true;
        }
        for (const operation of operationsRequest.result as LocalOperation[]) {
          if (operation.entity === entity && operation.entityId === entityId) {
            operations.delete(operation.id);
          }
        }
      };
      recordRequest.onsuccess = () => { recordReady = true; finish(); };
      operationsRequest.onsuccess = () => { operationsReady = true; finish(); };
      recordRequest.onerror = () => reject(recordRequest.error);
      operationsRequest.onerror = () => reject(operationsRequest.error);
      transaction.oncomplete = () => resolve(deleted);
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error ?? new Error("Local record deletion aborted"));
    });
    });
  }

  async getRecords(userId: string): Promise<LocalRecord[]> { return this.transaction<LocalRecord[]>(STORES.records, "readonly", (store, resolve, reject) => { const request = store.index("userId").getAll(userId); request.onsuccess = () => resolve(request.result ?? []); request.onerror = () => reject(request.error); }); }
  async putOperation(operation: LocalOperation): Promise<void> { return withAccountDataWriteLock(operation.userId, async () => { await this.transaction<void>(STORES.operations, "readwrite", (store, resolve, reject) => { const request = store.put(operation); request.onsuccess = () => resolve(); request.onerror = () => reject(request.error); }); }); }
  async getOperations(userId: string): Promise<LocalOperation[]> { return this.transaction<LocalOperation[]>(STORES.operations, "readonly", (store, resolve, reject) => { const request = store.index("userId").getAll(userId); request.onsuccess = () => resolve((request.result ?? []).filter((operation) => operation?.kind)); request.onerror = () => reject(request.error); }); }
  async getPendingOperations(userId: string): Promise<LocalOperation[]> { return (await this.getOperations(userId)).filter((operation) => !operation.syncedAt); }
  async markOperationSynced(id: string, userId: string, syncedAt = new Date().toISOString()): Promise<void> { if (!id || !userId) throw new Error("Acknowledging a local operation requires its exact owner ID"); return withAccountDataWriteLock(userId, async () => { await this.init(); await new Promise<void>((resolve, reject) => { const transaction = this.db!.transaction(STORES.operations, "readwrite"); const store = transaction.objectStore(STORES.operations); const request = store.get(id); request.onsuccess = () => { const operation = request.result as LocalOperation | undefined; if (operation?.userId === userId) store.put({ ...operation, syncedAt }); }; request.onerror = () => reject(request.error); transaction.oncomplete = () => resolve(); transaction.onerror = () => reject(transaction.error); transaction.onabort = () => reject(transaction.error ?? new Error("Operation acknowledgement aborted")); }); }); }
  async markRecordSynced(userId: string, entity: LocalRecord["entity"], entityId: string, syncVersion: number): Promise<void> { if (!userId || !Number.isSafeInteger(syncVersion) || syncVersion < 0) return; const records = await this.getRecords(userId); const record = records.find((candidate) => matchesLocalEntityIdentity(candidate, entity, entityId)); if (!record) return; await this.putRecord({ ...record, syncVersion }); }
  async putConflict(conflict: LocalConflict): Promise<void> { return withAccountDataWriteLock(conflict.userId, async () => { await this.transaction<void>(STORES.conflicts, "readwrite", (store, resolve, reject) => { const request = store.put(conflict); request.onsuccess = () => resolve(); request.onerror = () => reject(request.error); }); }); }
  async getConflicts(userId: string): Promise<LocalConflict[]> { return this.transaction<LocalConflict[]>(STORES.conflicts, "readonly", (store, resolve, reject) => { const request = store.index("userId").getAll(userId); request.onsuccess = () => resolve(request.result ?? []); request.onerror = () => reject(request.error); }); }
  async nextClock(deviceId: string, remoteLamport = 0): Promise<{ sequence: number; lamport: number }> { await this.init(); return new Promise((resolve, reject) => { const transaction = this.db!.transaction(STORES.meta, "readwrite"); const store = transaction.objectStore(STORES.meta); const lamportRequest = store.get(LAMPORT_KEY); const sequenceKey = `${SEQUENCE_PREFIX}${deviceId}`; const sequenceRequest = store.get(sequenceKey); let lamport = 0; let sequence = 0; let ready = 0; const finish = () => { ready += 1; if (ready !== 2) return; lamport = Math.max(lamport, remoteLamport) + 1; sequence += 1; store.put({ key: LAMPORT_KEY, value: lamport }); store.put({ key: sequenceKey, value: sequence }); }; lamportRequest.onsuccess = () => { lamport = typeof lamportRequest.result?.value === "number" ? lamportRequest.result.value : 0; finish(); }; sequenceRequest.onsuccess = () => { sequence = typeof sequenceRequest.result?.value === "number" ? sequenceRequest.result.value : 0; finish(); }; lamportRequest.onerror = () => reject(lamportRequest.error); sequenceRequest.onerror = () => reject(sequenceRequest.error); transaction.oncomplete = () => resolve({ sequence, lamport }); transaction.onerror = () => reject(transaction.error); transaction.onabort = () => reject(transaction.error ?? new Error("Clock transaction aborted")); }); }
  async putMeta(meta: LocalMeta): Promise<void> { await this.transaction<void>(STORES.meta, "readwrite", (store, resolve, reject) => { const request = store.put(meta); request.onsuccess = () => resolve(); request.onerror = () => reject(request.error); }); }
  async getMeta(key: string): Promise<LocalMeta | null> { return this.transaction<LocalMeta | null>(STORES.meta, "readonly", (store, resolve, reject) => { const request = store.get(key); request.onsuccess = () => resolve(request.result ?? null); request.onerror = () => reject(request.error); }); }
  /** Atomically erase records, queued operations, and conflicts owned by this exact user. */
  async clearUser(userId: string): Promise<{ records: number; operations: number; conflicts: number }> {
    if (!userId) throw new Error("Clearing local-first data requires an exact user ID");
    await this.init();
    return new Promise<{ records: number; operations: number; conflicts: number }>((resolve, reject) => {
      const transaction = this.db!.transaction([STORES.records, STORES.operations, STORES.conflicts], "readwrite");
      const targets = [STORES.records, STORES.operations, STORES.conflicts];
      const counts = { records: 0, operations: 0, conflicts: 0 };
      for (const name of targets) {
        const request = transaction.objectStore(name).index("userId").openCursor(userId);
        request.onsuccess = () => {
          const cursor = request.result;
          if (!cursor) return;
          cursor.delete();
          counts[name === STORES.records ? "records" : name === STORES.operations ? "operations" : "conflicts"] += 1;
          cursor.continue();
        };
        request.onerror = () => { try { transaction.abort(); } catch {} reject(request.error ?? new Error("Local-first owner cleanup failed")); };
      }
      transaction.oncomplete = () => resolve(counts);
      transaction.onerror = () => reject(transaction.error ?? new Error("Local-first cleanup transaction failed"));
      transaction.onabort = () => reject(transaction.error ?? new Error("Local-first cleanup transaction aborted"));
    });
  }
}

export const localFirstDB = new LocalFirstDB();
