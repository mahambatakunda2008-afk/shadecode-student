import { withAccountDataWriteLock } from "./accountWriteBarrier";

export type OfflineMutationOperation = "create" | "update" | "delete";
export interface OfflineMutation<T = unknown> { id: string; ownerId: string; operation: OfflineMutationOperation; store: string; payload: T; createdAt: string; attempts: number; clientVersion?: number; baseVersion?: number; deviceId?: string; lastAttemptAt?: string; lastError?: string; }
const DB_NAME = "shadecode-offline-mutations";
const DB_VERSION = 3;
const STORE = "mutations";
const MAX_ATTEMPTS = 8;
const BASE_RETRY_MS = 5_000;
const MAX_RETRY_MS = 15 * 60_000;
export const USER_SCOPED_MUTATION_STORES = new Set(["tasks", "subjects", "learn_lessons", "projects", "project_evidence", "project_milestones"]);
function createMutationId(): string { if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID(); return `${Date.now()}-${Math.random().toString(36).slice(2)}`; }
export function retryDelayMs(attempts: number): number { if (attempts <= 0) return 0; return Math.min(BASE_RETRY_MS * 2 ** (attempts - 1), MAX_RETRY_MS); }
export function isMutationReady(mutation: OfflineMutation, now = Date.now()): boolean { if (mutation.attempts >= MAX_ATTEMPTS) return false; if (!mutation.lastAttemptAt) return true; const lastAttempt = Date.parse(mutation.lastAttemptAt); if (!Number.isFinite(lastAttempt)) return true; return now - lastAttempt >= retryDelayMs(mutation.attempts); }
export function isSameMutationIntent(existing: OfflineMutation, incoming: Omit<OfflineMutation, "id" | "createdAt" | "attempts">): boolean {
  return existing.ownerId === incoming.ownerId
    && existing.operation === incoming.operation
    && existing.store === incoming.store
    && existing.clientVersion === incoming.clientVersion
    && existing.baseVersion === incoming.baseVersion
    && existing.deviceId === incoming.deviceId
    && JSON.stringify(existing.payload) === JSON.stringify(incoming.payload);
}
function payloadEntityId(payload: unknown): string | null { if (!payload || typeof payload !== "object") return null; const value = payload as Record<string, unknown>; const id = value.id ?? value.projectId ?? value.project_id; return typeof id === "string" && id ? id : null; }
export function assertMutationOwner(ownerId: string, payload: unknown): void { if (!ownerId) throw new Error("Offline mutation requires an authenticated owner"); if (payload && typeof payload === "object" && "user_id" in payload && (payload as { user_id?: unknown }).user_id !== undefined && (payload as { user_id?: unknown }).user_id !== ownerId) throw new Error("Offline mutation payload owner does not match its queue owner"); }
export function waitForMutationTransaction(transaction: IDBTransaction): Promise<void> { return new Promise((resolve, reject) => { transaction.addEventListener("complete", () => resolve(), { once: true }); transaction.addEventListener("error", () => reject(transaction.error ?? new Error("Offline mutation transaction failed")), { once: true }); transaction.addEventListener("abort", () => reject(transaction.error ?? new Error("Offline mutation transaction aborted")), { once: true }); }); }
class MutationQueue {
  private db: IDBDatabase | null = null;
  private pausedOwners = new Set<string>();

  /** Pause enqueue operations for this owner in the current page before local erasure. */
  pauseOwner(ownerId: string): void {
    if (!ownerId) throw new Error("Pausing offline mutations requires an exact owner ID");
    this.pausedOwners.add(ownerId);
  }

  resumeOwner(ownerId: string): void {
    if (ownerId) this.pausedOwners.delete(ownerId);
  }
  private async init(): Promise<void> { if (this.db) return; if (typeof indexedDB === "undefined") throw new Error("Offline mutation queue requires IndexedDB"); await new Promise<void>((resolve, reject) => { const request = indexedDB.open(DB_NAME, DB_VERSION); request.onerror = () => reject(request.error); request.onsuccess = () => { this.db = request.result; this.db.onversionchange = () => this.db?.close(); resolve(); }; request.onupgradeneeded = (event) => { const db = request.result; const transaction = (event.target as IDBOpenDBRequest).transaction; const store = db.objectStoreNames.contains(STORE) ? transaction?.objectStore(STORE) : db.createObjectStore(STORE, { keyPath: "id" }); if (store && !store.indexNames.contains("ownerId")) store.createIndex("ownerId", "ownerId", { unique: false }); if (store && !store.indexNames.contains("createdAt")) store.createIndex("createdAt", "createdAt", { unique: false }); }; }); }
  async enqueue<T>(input: Omit<OfflineMutation<T>, "id" | "createdAt" | "attempts">): Promise<OfflineMutation<T>> { assertMutationOwner(input.ownerId, input.payload); return withAccountDataWriteLock(input.ownerId, async () => { if (this.pausedOwners.has(input.ownerId)) throw new Error("Offline mutations are paused for account erasure"); if (!USER_SCOPED_MUTATION_STORES.has(input.store)) throw new Error(`Offline mutation store is not approved: ${input.store}`); await this.init(); const entityId = payloadEntityId(input.payload); if (entityId) { const existing = (await this.list(input.ownerId)).find((mutation) => mutation.store === input.store && payloadEntityId(mutation.payload) === entityId); if (existing) { if (isSameMutationIntent(existing, input)) return existing as OfflineMutation<T>; if (this.pausedOwners.has(input.ownerId)) throw new Error("Offline mutations are paused for account erasure"); const replacement: OfflineMutation<T> = { ...existing, ...input, id: existing.id, createdAt: existing.createdAt, attempts: 0, lastAttemptAt: undefined, lastError: undefined }; await this.put(replacement); return replacement; } } if (this.pausedOwners.has(input.ownerId)) throw new Error("Offline mutations are paused for account erasure"); const mutation: OfflineMutation<T> = { ...input, id: createMutationId(), createdAt: new Date().toISOString(), attempts: 0 }; await this.put(mutation); return mutation; }); }
  async list(ownerId: string): Promise<OfflineMutation[]> { if (!ownerId) return []; await this.init(); return new Promise((resolve, reject) => { const request = this.db!.transaction(STORE, "readonly").objectStore(STORE).index("ownerId").getAll(ownerId); request.onerror = () => reject(request.error); request.onsuccess = () => resolve(((request.result ?? []) as OfflineMutation[]).sort((a, b) => a.createdAt.localeCompare(b.createdAt))); }); }
  async listReady(ownerId: string, now = Date.now()): Promise<OfflineMutation[]> { if (this.pausedOwners.has(ownerId)) return []; return (await this.list(ownerId)).filter((mutation) => isMutationReady(mutation, now)); }
  async listFailed(ownerId: string): Promise<OfflineMutation[]> { return (await this.list(ownerId)).filter((mutation) => mutation.attempts >= MAX_ATTEMPTS); }
  async getStatus(ownerId: string): Promise<{ pending: number; failed: number }> { const rows = await this.list(ownerId); return { pending: rows.filter((m) => m.attempts < MAX_ATTEMPTS).length, failed: rows.filter((m) => m.attempts >= MAX_ATTEMPTS).length }; }
  async resetFailed(ownerId: string): Promise<void> { return withAccountDataWriteLock(ownerId, async () => { for (const mutation of await this.listFailed(ownerId)) await this.put({ ...mutation, attempts: 0, lastAttemptAt: undefined, lastError: undefined }); }); }
  /** Remove only rows indexed to this exact owner, in one IndexedDB transaction. */
  async clearOwner(ownerId: string): Promise<number> {
    if (!ownerId) throw new Error("Clearing offline mutations requires an exact owner ID");
    await this.init();
    return new Promise((resolve, reject) => {
      const transaction = this.db!.transaction(STORE, "readwrite");
      const request = transaction.objectStore(STORE).index("ownerId").openCursor(ownerId);
      let deleted = 0;
      request.onsuccess = () => {
        const cursor = request.result;
        if (!cursor) return;
        cursor.delete();
        deleted += 1;
        cursor.continue();
      };
      request.onerror = () => { try { transaction.abort(); } catch {} reject(request.error ?? new Error("Offline mutation owner cleanup failed")); };
      transaction.oncomplete = () => resolve(deleted);
      transaction.onerror = () => reject(transaction.error ?? new Error("Offline mutation owner cleanup transaction failed"));
      transaction.onabort = () => reject(transaction.error ?? new Error("Offline mutation owner cleanup transaction aborted"));
    });
  }
  async remove(id: string, ownerId: string): Promise<void> { if (!ownerId) return; return withAccountDataWriteLock(ownerId, async () => { await this.init(); const current = await this.get(id); if (!current || current.ownerId !== ownerId) return; const transaction = this.db!.transaction(STORE, "readwrite"); const committed = waitForMutationTransaction(transaction); transaction.objectStore(STORE).delete(id); await committed; }); }
  async recordFailure(id: string, ownerId: string, error: unknown): Promise<void> { if (!ownerId) return; return withAccountDataWriteLock(ownerId, async () => { await this.init(); const current = await this.get(id); if (!current || current.ownerId !== ownerId) return; await this.put({ ...current, attempts: Math.min(current.attempts + 1, MAX_ATTEMPTS), lastAttemptAt: new Date().toISOString(), lastError: error instanceof Error ? error.message : String(error) }); }); }
  private async get(id: string): Promise<OfflineMutation | null> { return new Promise((resolve, reject) => { const request = this.db!.transaction(STORE, "readonly").objectStore(STORE).get(id); request.onerror = () => reject(request.error); request.onsuccess = () => resolve(request.result ?? null); }); }
  private async put(value: OfflineMutation): Promise<void> { const transaction = this.db!.transaction(STORE, "readwrite"); const committed = waitForMutationTransaction(transaction); transaction.objectStore(STORE).put(value); await committed; }
}
export const mutationQueue = new MutationQueue();