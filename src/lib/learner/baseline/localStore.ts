/**
 * Device-local, owner-scoped baseline checkpoints.
 *
 * The authenticated Supabase user ID is supplied by the caller. No cookie,
 * browser session hint, or local-storage identity is treated as authority.
 * A response and its replay operation are committed in one IndexedDB
 * transaction before the caller attempts network synchronization.
 */
import { withAccountDataWriteLock } from "@/lib/offline/accountWriteBarrier";

export interface BaselinePublicQuestion {
  id: string;
  question: string;
  options: string[];
  topic: string;
  knowledgeKey: string;
}

export interface BaselineResponse {
  selectedIndex: number;
  confidence?: number;
}

export interface LocalBaselineAttempt {
  id: string;
  ownerId: string;
  attemptId: string;
  subjectId: string;
  syllabusId: string;
  assessmentVersion: string;
  questions: BaselinePublicQuestion[];
  responses: Record<string, BaselineResponse>;
  status: "in_progress" | "completed" | "abandoned";
  result?: unknown;
  updatedAt: string;
}

export interface PendingBaselineResponse {
  operationId: string;
  ownerId: string;
  attemptId: string;
  itemId: string;
  response: BaselineResponse;
  createdAt: string;
}

export interface BaselineSyncResult {
  synced: number;
  remaining: number;
  blocked: boolean;
}

const DB_NAME = "shadecode-baseline-local";
const DB_VERSION = 1;
const ATTEMPTS = "attempts";
const RESPONSES = "responses";

function createOperationId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  throw new Error("Secure random IDs are unavailable in this browser");
}

function requireOwner(ownerId: string): void {
  if (!ownerId || typeof ownerId !== "string") {
    throw new Error("Baseline local storage requires an authenticated owner ID");
  }
}

function requestValue<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Baseline local storage request failed"));
  });
}

class BaselineLocalStore {
  private database?: Promise<IDBDatabase>;

  private open(): Promise<IDBDatabase> {
    if (typeof indexedDB === "undefined") {
      return Promise.reject(new Error("Baseline checkpoints require IndexedDB in this browser"));
    }
    if (this.database) return this.database;

    this.database = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(ATTEMPTS)) {
          const store = db.createObjectStore(ATTEMPTS, { keyPath: "id" });
          store.createIndex("ownerId", "ownerId", { unique: false });
          store.createIndex("attemptId", "attemptId", { unique: false });
        }
        if (!db.objectStoreNames.contains(RESPONSES)) {
          const store = db.createObjectStore(RESPONSES, { keyPath: "operationId" });
          store.createIndex("ownerId", "ownerId", { unique: false });
          store.createIndex("attemptId", "attemptId", { unique: false });
          store.createIndex("createdAt", "createdAt", { unique: false });
        }
      };
      request.onsuccess = () => {
        request.result.onversionchange = () => request.result.close();
        resolve(request.result);
      };
      request.onerror = () => reject(request.error ?? new Error("Could not open baseline local storage"));
    });

    return this.database;
  }

  async saveAttempt(input: Omit<LocalBaselineAttempt, "id" | "responses" | "updatedAt"> & {
    responses?: Record<string, BaselineResponse>;
  }): Promise<LocalBaselineAttempt> {
    requireOwner(input.ownerId);
    if (!input.attemptId || !Array.isArray(input.questions) || input.questions.length === 0) {
      throw new Error("A valid server-issued baseline attempt is required");
    }
    return withAccountDataWriteLock(input.ownerId, async () => {
    const attempt: LocalBaselineAttempt = {
      ...input,
      id: `${input.ownerId}:${input.attemptId}`,
      responses: input.responses ?? {},
      updatedAt: new Date().toISOString(),
    };
    const db = await this.open();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction([ATTEMPTS, RESPONSES], "readwrite");
      const attempts = transaction.objectStore(ATTEMPTS);
      const responseStore = transaction.objectStore(RESPONSES);
      const existingRequest = attempts.get(attempt.id);
      const pendingRequest = responseStore.index("attemptId").getAll(input.attemptId);
      let existing: LocalBaselineAttempt | undefined;
      let pending: PendingBaselineResponse[] = [];
      let existingReady = false;
      let pendingReady = false;
      let mergedAttempt: LocalBaselineAttempt | undefined;

      const commit = () => {
        if (!existingReady || !pendingReady || mergedAttempt) return;
        const pendingForOwner = pending.filter((row) => row.ownerId === input.ownerId);
        const mergedResponses = { ...(existing?.responses ?? {}), ...attempt.responses };
        for (const operation of pendingForOwner) mergedResponses[operation.itemId] = operation.response;
        mergedAttempt = { ...attempt, responses: mergedResponses };
        attempts.put(mergedAttempt);
      };

      existingRequest.onsuccess = () => {
        existing = existingRequest.result as LocalBaselineAttempt | undefined;
        existingReady = true;
        commit();
      };
      pendingRequest.onsuccess = () => {
        pending = (pendingRequest.result ?? []) as PendingBaselineResponse[];
        pendingReady = true;
        commit();
      };
      transaction.oncomplete = () => mergedAttempt ? resolve(mergedAttempt) : reject(new Error("Baseline attempt snapshot was not committed"));
      transaction.onerror = () => reject(transaction.error ?? new Error("Could not save baseline attempt locally"));
      transaction.onabort = () => reject(transaction.error ?? new Error("Baseline attempt save was aborted"));
    });
    });
  }

  async listAttempts(ownerId: string): Promise<LocalBaselineAttempt[]> {
    requireOwner(ownerId);
    const db = await this.open();
    const transaction = db.transaction(ATTEMPTS, "readonly");
    const rows = await requestValue(transaction.objectStore(ATTEMPTS).index("ownerId").getAll(ownerId)) as LocalBaselineAttempt[];
    return rows
      .filter((attempt) => attempt.ownerId === ownerId)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async getAttempt(ownerId: string, attemptId: string): Promise<LocalBaselineAttempt | null> {
    requireOwner(ownerId);
    const db = await this.open();
    const key = `${ownerId}:${attemptId}`;
    const transaction = db.transaction(ATTEMPTS, "readonly");
    const value = await requestValue(transaction.objectStore(ATTEMPTS).get(key));
    return value && value.ownerId === ownerId ? value as LocalBaselineAttempt : null;
  }

  async checkpointResponse(
    ownerId: string,
    attemptId: string,
    itemId: string,
    response: BaselineResponse,
  ): Promise<PendingBaselineResponse> {
    requireOwner(ownerId);
    if (!attemptId || !itemId || !Number.isInteger(response.selectedIndex) ||
        response.selectedIndex < 0 || response.selectedIndex > 3 ||
        (response.confidence !== undefined &&
          (!Number.isFinite(response.confidence) || response.confidence < 0 || response.confidence > 1))) {
      throw new Error("Invalid baseline answer checkpoint");
    }

    return withAccountDataWriteLock(ownerId, async () => {
    const operation: PendingBaselineResponse = {
      operationId: createOperationId(),
      ownerId,
      attemptId,
      itemId,
      response,
      createdAt: new Date().toISOString(),
    };
    const db = await this.open();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction([ATTEMPTS, RESPONSES], "readwrite");
      const attempts = transaction.objectStore(ATTEMPTS);
      const key = `${ownerId}:${attemptId}`;
      const request = attempts.get(key);
      let failure: Error | null = null;

      request.onsuccess = () => {
        const current = request.result as LocalBaselineAttempt | undefined;
        if (!current || current.ownerId !== ownerId || current.status !== "in_progress") {
          failure = new Error("Baseline attempt is not available for local editing");
          transaction.abort();
          return;
        }
        if (!current.questions.some((question) => question.id === itemId)) {
          failure = new Error("Question does not belong to this local baseline attempt");
          transaction.abort();
          return;
        }
        attempts.put({
          ...current,
          responses: { ...current.responses, [itemId]: response },
          updatedAt: operation.createdAt,
        });
        transaction.objectStore(RESPONSES).put(operation);
      };

      transaction.oncomplete = () => resolve(operation);
      transaction.onerror = () => reject(failure ?? transaction.error ?? new Error("Could not checkpoint baseline answer"));
      transaction.onabort = () => reject(failure ?? transaction.error ?? new Error("Baseline answer checkpoint was aborted"));
    });
    });
  }

  async listPending(ownerId: string, attemptId?: string): Promise<PendingBaselineResponse[]> {
    requireOwner(ownerId);
    const db = await this.open();
    const transaction = db.transaction(RESPONSES, "readonly");
    const rows = await requestValue(transaction.objectStore(RESPONSES).index("ownerId").getAll(ownerId)) as PendingBaselineResponse[];
    return rows
      .filter((row) => row.ownerId === ownerId && (!attemptId || row.attemptId === attemptId))
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }

  async markSynced(ownerId: string, operationId: string): Promise<void> {
    requireOwner(ownerId);
    return withAccountDataWriteLock(ownerId, async () => {
    const db = await this.open();
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction(RESPONSES, "readwrite");
      const store = transaction.objectStore(RESPONSES);
      const request = store.get(operationId);
      request.onsuccess = () => {
        const current = request.result as PendingBaselineResponse | undefined;
        if (current?.ownerId === ownerId) store.delete(operationId);
      };
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error ?? new Error("Could not acknowledge baseline response"));
      transaction.onabort = () => reject(transaction.error ?? new Error("Baseline response acknowledgement was aborted"));
    });
    });
  }

  async flushPending(
    ownerId: string,
    attemptId: string,
    accessToken: string,
    fetcher: typeof fetch = fetch,
  ): Promise<BaselineSyncResult> {
    requireOwner(ownerId);
    if (!accessToken) return { synced: 0, remaining: (await this.listPending(ownerId, attemptId)).length, blocked: true };

    let synced = 0;
    let blocked = false;
    const pending = await this.listPending(ownerId, attemptId);

    for (const operation of pending) {
      try {
        const response = await fetcher("/api/learner/baseline/response", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${accessToken}`,
          },
          body: JSON.stringify({
            attemptId: operation.attemptId,
            itemId: operation.itemId,
            operationId: operation.operationId,
            response: operation.response,
          }),
        });
        if (!response.ok) {
          blocked = true;
          break;
        }
        await this.markSynced(ownerId, operation.operationId);
        synced++;
      } catch {
        blocked = true;
        break;
      }
    }

    return {
      synced,
      remaining: (await this.listPending(ownerId, attemptId)).length,
      blocked,
    };
  }

  /**
   * Erases only records whose indexed ownerId exactly matches the supplied
   * authenticated account. Both stores are cleared in one IndexedDB
   * transaction so a partial owner cleanup cannot be reported as successful.
   */
  async clearOwner(ownerId: string): Promise<{ attempts: number; responses: number }> {
    requireOwner(ownerId);
    const db = await this.open();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction([ATTEMPTS, RESPONSES], "readwrite");
      const attempts = transaction.objectStore(ATTEMPTS);
      const responses = transaction.objectStore(RESPONSES);
      const attemptKeysRequest = attempts.index("ownerId").getAllKeys(ownerId);
      const responseKeysRequest = responses.index("ownerId").getAllKeys(ownerId);
      let attemptKeys: IDBValidKey[] = [];
      let responseKeys: IDBValidKey[] = [];
      let attemptsReady = false;
      let responsesReady = false;
      let deletionStarted = false;

      const deleteOwnedRows = () => {
        if (!attemptsReady || !responsesReady || deletionStarted) return;
        deletionStarted = true;
        for (const key of attemptKeys) attempts.delete(key);
        for (const key of responseKeys) responses.delete(key);
      };

      attemptKeysRequest.onsuccess = () => {
        attemptKeys = attemptKeysRequest.result;
        attemptsReady = true;
        deleteOwnedRows();
      };
      responseKeysRequest.onsuccess = () => {
        responseKeys = responseKeysRequest.result;
        responsesReady = true;
        deleteOwnedRows();
      };
      transaction.oncomplete = () => resolve({
        attempts: attemptKeys.length,
        responses: responseKeys.length,
      });
      transaction.onerror = () => reject(transaction.error ?? new Error("Could not erase baseline account data"));
      transaction.onabort = () => reject(transaction.error ?? new Error("Baseline account erasure was aborted"));
    });
  }
}

export const baselineLocalStore = new BaselineLocalStore();
