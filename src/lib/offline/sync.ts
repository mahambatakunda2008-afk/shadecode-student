/** Offline synchronization. The device is the primary data plane; the mutation queue is network transport. */
import { mutationQueue, type OfflineMutation } from "./mutationQueue";
import { runAccountSyncLocked } from "./accountWriteBarrier";
import { createClient } from "@/lib/supabase/client";
import { localFirstStore } from "@/lib/local-first/store";
import { localTasks } from "@/lib/local-first/tasks";
import { localSubjects } from "@/lib/local-first/subjects";
import type { LocalOperation } from "@/lib/local-first/operations";
import type { LocalEntity, LocalConflict } from "@/lib/local-first/types";
import { buildProgressSyncPayload } from "./progressSyncPayload";
import { syncProjectMutations } from "@/lib/projects/sync";
import { syncQueuedExamSubmissions } from "@/lib/local-first/exam-submission-queue";

const REMOTE_TABLES: Record<string, string> = { tasks: "tasks", subjects: "subjects", learn_lessons: "learn_lessons" };
const STORE_TO_ENTITY: Record<string, LocalEntity> = { tasks: "task", subjects: "subject", learn_lessons: "progress" };

/** Only these stores are handled by the authenticated revision-aware /api/sync relay. */
export function isServerRelayStore(store: string): boolean {
  return store === "tasks" || store === "subjects" || store === "learn_lessons";
}

/** Local study state, notes and quiz checkpoints stay device-local; only these
 * operation-log entities have a matching authenticated server relay contract. */
export function isServerRelayEntity(entity: LocalEntity): boolean {
  return entity === "task" || entity === "subject" || entity === "progress";
}

function progressRecordId(userId: string, lessonId: string): string { return `progress:${userId}:${lessonId}`; }


export class OfflineSync {
  private syncInProgress = false;
  private activeSyncPromise: Promise<void> | null = null;
  private pausedOwners = new Set<string>();

  private ownerErasureReleases = new Map<string, () => void>();
  private ownerErasureLockPromises = new Map<string, Promise<void>>();

  private ownerLockManager(): { request<T>(name: string, callback: () => Promise<T>): Promise<T> } | null {
    if (typeof navigator === "undefined") return null;
    const locks = (navigator as Navigator & { locks?: { request<T>(name: string, callback: () => Promise<T>): Promise<T> } }).locks;
    return locks ?? null;
  }

  private ownerLockName(ownerId: string): string {
    return `shadecode:offline-sync:${ownerId}`;
  }

  private ownerErasureMarkerKey(ownerId: string): string {
    return `shadecode:account-erasure-pending:${ownerId}`;
  }

  private isOwnerErasurePending(ownerId: string): boolean {
    if (!ownerId) return false;
    if (this.pausedOwners.has(ownerId)) return true;
    try {
      return typeof localStorage !== "undefined" && localStorage.getItem(this.ownerErasureMarkerKey(ownerId)) === "pending";
    } catch {
      // If the durable cross-tab marker cannot be read, fail closed.
      return true;
    }
  }

  /** Block new sync in every same-origin tab and hold the account lock through local cleanup. */
  async pauseForAccountErasure(ownerId: string): Promise<void> {
    if (!ownerId) throw new Error("Pausing offline sync requires an exact owner ID");
    if (this.ownerErasureLockPromises.has(ownerId)) return;
    const auth = await this.getCurrentUser();
    if (!auth || auth.user.id !== ownerId) {
      throw new Error("Account erasure owner does not match the active authenticated account");
    }
    try {
      if (typeof localStorage === "undefined") throw new Error("Persistent cross-tab erasure markers are unavailable");
      localStorage.setItem(this.ownerErasureMarkerKey(ownerId), "pending");
    } catch {
      throw new Error("Could not persist the cross-tab account erasure marker; cleanup is blocked");
    }
    const locks = this.ownerLockManager();
    if (!locks) {
      throw new Error("Cross-tab Web Locks are unavailable; account erasure is blocked to prevent concurrent tab writes");
    }

    let resolveAcquired!: () => void;
    let rejectAcquired!: (reason: unknown) => void;
    const acquired = new Promise<void>((resolve, reject) => {
      resolveAcquired = resolve;
      rejectAcquired = reject;
    });
    const held = locks.request(this.ownerLockName(ownerId), async () => {
      const current = await this.getCurrentUser();
      if (!current || current.user.id !== ownerId) {
        throw new Error("Authenticated account changed while waiting for the account erasure lock");
      }
      this.pausedOwners.add(ownerId);
      mutationQueue.pauseOwner(ownerId);
      resolveAcquired();
      await new Promise<void>((resolve) => this.ownerErasureReleases.set(ownerId, resolve));
    });
    this.ownerErasureLockPromises.set(ownerId, held);
    void held.catch(rejectAcquired).finally(() => {
      if (this.ownerErasureLockPromises.get(ownerId) === held) {
        this.ownerErasureLockPromises.delete(ownerId);
        this.ownerErasureReleases.delete(ownerId);
      }
    });
    await acquired;
    if (this.activeSyncPromise) await this.activeSyncPromise;
  }

  /** Release the Web Lock after local cleanup while retaining the durable write/sync barrier. */
  finishAccountErasure(ownerId: string): void {
    if (!ownerId) throw new Error("Finishing offline account erasure requires an exact owner ID");
    this.ownerErasureReleases.get(ownerId)?.();
  }

  /** Clear the barrier only when the caller has safely aborted the workflow. */
  resumeAfterAccountErasure(ownerId: string): void {
    if (!ownerId) throw new Error("Resuming offline sync requires an exact owner ID");
    this.pausedOwners.delete(ownerId);
    mutationQueue.resumeOwner(ownerId);
    try {
      if (typeof localStorage !== "undefined") localStorage.removeItem(this.ownerErasureMarkerKey(ownerId));
    } catch {
      throw new Error("Could not clear the persistent account erasure marker; sync remains blocked");
    }
    this.ownerErasureReleases.get(ownerId)?.();
  }
  private syncInterval: ReturnType<typeof setInterval> | null = null;
  private onlineHandler: (() => void) | null = null;
  startAutoSync(): void { if (this.syncInterval) return; if (typeof window !== "undefined") { this.onlineHandler = () => void this.syncAll(); window.addEventListener("online", this.onlineHandler); } this.syncInterval = setInterval(() => { if (typeof navigator !== "undefined" && navigator.onLine) void this.syncAll(); }, 30000); }
  stopAutoSync(): void { if (this.syncInterval) clearInterval(this.syncInterval); this.syncInterval = null; if (typeof window !== "undefined" && this.onlineHandler) window.removeEventListener("online", this.onlineHandler); this.onlineHandler = null; }
  async syncAll(options: { manual?: boolean } = {}): Promise<void> {
    if (this.syncInProgress || (typeof navigator !== "undefined" && !navigator.onLine)) return;
    const initialAuth = await this.getCurrentUser();
    if (!initialAuth || this.isOwnerErasurePending(initialAuth.user.id) || this.syncInProgress) return;
    this.syncInProgress = true;
    const activePass = (async () => {
      try {
        const run = async () => {
          const auth = await this.getCurrentUser();
          if (!auth || auth.user.id !== initialAuth.user.id || this.isOwnerErasurePending(initialAuth.user.id)) return;
          try {
            await this.bridgeLocalOperations();
          } catch (error) {
            console.error("[OfflineSync] Local operation bridge failed:", error);
          }
          try {
            await syncProjectMutations();
          } catch (error) {
            console.error("[OfflineSync] Project sync failed:", error);
          }
          await this.syncPendingGeneratedLessons(options);
          try {
            await this.syncMutations();
          } catch (error) {
            console.error("[OfflineSync] Mutation relay failed:", error);
          }
          try {
            await this.syncExamSubmissions();
          } catch (error) {
            console.error("[OfflineSync] Exam submission sync failed:", error);
          }
        };
        await runAccountSyncLocked(initialAuth.user.id, run);
      } catch (error) {
        console.error("[OfflineSync] Sync failed:", error);
      } finally {
        this.syncInProgress = false;
        this.activeSyncPromise = null;
      }
    })();
    this.activeSyncPromise = activePass;
    await activePass;
  }
  async queueMutation<T>(input: Omit<OfflineMutation<T>, "id" | "createdAt" | "attempts" | "ownerId">): Promise<OfflineMutation<T>> { const auth = await this.getCurrentUser(); if (!auth) throw new Error("Cannot queue offline mutation without an authenticated user"); return mutationQueue.enqueue({ ...input, ownerId: auth.user.id }); }
  private async getCurrentUser() { const supabase = createClient(); const { data: { session } } = await supabase.auth.getSession(); if (!session?.user) return null; return { supabase, user: session.user, session }; }
  private async syncExamSubmissions(): Promise<void> { const auth = await this.getCurrentUser(); if (!auth?.session?.access_token) return; const result = await syncQueuedExamSubmissions(auth.user.id, auth.session.access_token); if (result.pending > 0) console.warn("[OfflineSync] Exam submissions remain pending:", result.pending); }
  private async syncPendingGeneratedLessons(options: { manual?: boolean }): Promise<void> {
    try {
      const auth = await this.getCurrentUser();
      if (!auth) return;
      const { offlineStorage } = await import("./storage");
      const pending = await offlineStorage.getPendingLessonSync(auth.user.id);
      if (pending.length === 0) return;
      // Load the larger generation engine only when this learner actually has
      // device-preserved lessons waiting for cloud persistence.
      const { retryPendingGeneratedLessonSync } = await import("@/lib/cortex/lessonGenerationClient");
      const result = await retryPendingGeneratedLessonSync({ manual: options.manual === true });
      if (result.pending > 0) console.warn("[OfflineSync] Generated lessons remain pending:", result.pending);
    } catch (error) {
      // A lesson-sync failure must not block tasks, projects, progress or exam sync.
      console.error("[OfflineSync] Generated lesson sync failed:", error);
    }
  }
  private async bridgeLocalOperations(): Promise<void> { const auth = await this.getCurrentUser(); if (!auth) return; const operations = await localFirstStore.listPendingOperations(auth.user.id), deviceId = await localFirstStore.deviceId(); for (const operation of operations) { if (!isServerRelayEntity(operation.entity)) continue; try { await mutationQueue.enqueue({ ...this.operationToMutation(operation, deviceId), ownerId: auth.user.id }); } catch (error) { console.error("[OfflineSync] Failed to bridge local operation:", operation.id, error); } } }
  private operationToMutation(operation: LocalOperation, deviceId: string): Omit<OfflineMutation, "id" | "createdAt" | "attempts" | "ownerId"> { const store = operation.entity === "task" ? "tasks" : operation.entity === "subject" ? "subjects" : operation.entity === "progress" ? "learn_lessons" : null; if (!store) throw new Error(`Unsupported local sync entity: ${operation.entity}`); if (operation.entity === "progress") {
      if (operation.kind === "delete") throw new Error("Lesson progress cannot delete its parent lesson");
      return { operation: operation.kind, store, payload: buildProgressSyncPayload(operation.payload, operation.entityId, operation.userId), clientVersion: operation.lamport, baseVersion: operation.baseVersion ?? 0, deviceId };
    }
    const payload = operation.kind === "delete" ? { id: operation.entityId, user_id: operation.userId } : operation.payload; if (!payload || typeof payload !== "object") throw new Error(`Local ${operation.entity} operation has no payload`); return { operation: operation.kind, store, payload: { ...(payload as Record<string, unknown>), id: operation.entityId, user_id: operation.userId }, clientVersion: operation.lamport, baseVersion: operation.baseVersion ?? 0, deviceId }; }
  private async reconcileConflict(mutation: OfflineMutation, result: Record<string, unknown>, userId: string): Promise<void> { const entity = STORE_TO_ENTITY[mutation.store]; if (!entity) return; const payload = mutation.payload as Record<string, unknown>, entityId = typeof payload.id === "string" ? payload.id : null; if (!entityId) return; const localOps = await localFirstStore.listOperations(userId), loser = localOps.find((op) => op.entity === entity && op.entityId === entityId && !op.syncedAt && op.lamport === mutation.clientVersion); if (!loser) return; let winnerPayload: Record<string, unknown> | null = null; const table = REMOTE_TABLES[mutation.store], auth = await this.getCurrentUser(); if (table && auth) { const { data } = await auth.supabase.from(table).select("*").eq("id", entityId).eq("user_id", userId).maybeSingle(); if (data) winnerPayload = data as Record<string, unknown>; } const serverVersion = typeof result.currentVersion === "number" ? result.currentVersion : Math.max(mutation.baseVersion ?? 0, 0); const winner: LocalOperation = { id: `server:${mutation.store}:${entityId}:${serverVersion}`, recordId: entityId, entityId, entity, userId, deviceId: typeof result.currentDeviceId === "string" ? result.currentDeviceId : "server", kind: winnerPayload ? "update" : "delete", payload: winnerPayload ?? {}, timestamp: new Date().toISOString(), sequence: serverVersion, lamport: serverVersion, baseVersion: Math.max(serverVersion - 1, 0), syncedAt: new Date().toISOString() }; const conflict: LocalConflict = { id: `${loser.id}:conflict:${serverVersion}`, userId, entity, entityId, winner, loser, reason: "causal-order", createdAt: Date.now() }; await localFirstStore.recordConflict(conflict); if (winnerPayload) await localFirstStore.hydrate({ id: entityId, entity, entityId, userId, payload: winnerPayload, updatedAt: Date.now(), deviceId: winner.deviceId, version: loser.lamport, syncVersion: serverVersion }); await localFirstStore.acknowledgeOperation(loser.id, userId); await mutationQueue.remove(mutation.id, userId); }
  private async syncMutations(): Promise<void> { const auth = await this.getCurrentUser(); if (!auth) return; const { user } = auth; for (const mutation of (await mutationQueue.listReady(user.id)).filter((item) => isServerRelayStore(item.store))) { try { const payload = mutation.payload as Record<string, unknown>; if (payload.user_id !== undefined && payload.user_id !== user.id) throw new Error("Queued mutation user_id does not match authenticated user"); const response = await fetch("/api/sync", { method: "POST", headers: { "Content-Type": "application/json" }, credentials: "include", body: JSON.stringify({ operation: mutation.operation, store: mutation.store, payload, clientVersion: mutation.clientVersion ?? 0, baseVersion: mutation.baseVersion ?? 0, deviceId: mutation.deviceId ?? await localFirstStore.deviceId() }) }); let result: Record<string, unknown> | null = null; try { result = await response.json(); } catch {} if (response.status === 409 && result?.status === "conflict") { await this.reconcileConflict(mutation, result, user.id); continue; } if (!response.ok) throw new Error(typeof result?.error === "string" ? result.error : `Sync failed (${response.status})`); if (result?.status !== "accepted" && result?.status !== "already-applied") throw new Error("Sync endpoint returned an unknown result"); const entity = STORE_TO_ENTITY[mutation.store], entityId = typeof payload.id === "string" ? payload.id : null, acceptedVersion = typeof result.version === "number" ? result.version : null; if (entity && entityId) { await localFirstStore.acknowledgeEntityOperations(user.id, entity, entityId, mutation.clientVersion); if (acceptedVersion !== null) await localFirstStore.markRecordSynced(user.id, entity, entityId, acceptedVersion); } await mutationQueue.remove(mutation.id, user.id); } catch (error) { await mutationQueue.recordFailure(mutation.id, user.id, error); console.error("[OfflineSync] Failed queued mutation:", mutation.id, error); } } }
  async saveTaskLocally(taskId: string): Promise<void> { const auth = await this.getCurrentUser(); if (!auth) return; const { data: task, error } = await auth.supabase.from("tasks").select("*").eq("id", taskId).eq("user_id", auth.user.id).single(); if (error || !task) return; await localFirstStore.hydrate({ id: task.id, entity: "task", userId: auth.user.id, payload: { id: task.id, userId: auth.user.id, subject_id: task.subject_id, title: task.title, completed: task.completed, lastUpdated: new Date().toISOString(), synced: true }, updatedAt: Date.parse(task.updated_at ?? "") || Date.now(), deviceId: "server", version: 0, syncVersion: 0 }); }
  async saveProgressLocally(lessonId: string, userId: string): Promise<void> { const auth = await this.getCurrentUser(); if (!auth || auth.user.id !== userId) return; const { data: lesson, error } = await auth.supabase.from("learn_lessons").select("*").eq("id", lessonId).eq("user_id", auth.user.id).single(); if (error || !lesson) return; await localFirstStore.hydrateProgress({ lessonId: lesson.id, userId: auth.user.id, completed: lesson.progress === 100, progress: lesson.progress, lastUpdated: lesson.updated_at ?? new Date().toISOString() }, Date.parse(lesson.updated_at ?? "") || Date.now()); }
  async getTasks(userId: string) { const local = await localTasks.list(userId); if (local.length > 0) return local; const auth = await this.getCurrentUser(); if (!auth || auth.user.id !== userId) return []; const { data: tasks, error } = await auth.supabase.from("tasks").select("*").eq("user_id", auth.user.id); if (error) return []; for (const task of tasks || []) await this.saveTaskLocally(task.id); return localTasks.list(userId); }
  async getSubjects(userId: string) { const local = await localSubjects.list(userId); if (local.length > 0) return local; const auth = await this.getCurrentUser(); if (!auth || auth.user.id !== userId) return []; const { data: subjects, error } = await auth.supabase.from("subjects").select("*").eq("user_id", auth.user.id); if (error) return []; for (const subject of subjects || []) await localFirstStore.hydrate({ id: subject.id, entity: "subject", userId: auth.user.id, payload: { id: subject.id, userId: auth.user.id, name: subject.name, lastUpdated: new Date().toISOString(), synced: true }, updatedAt: Date.parse(subject.updated_at ?? "") || Date.now(), deviceId: "server", version: 0, syncVersion: 0 }); return localSubjects.list(userId); }
  async getProgress(lessonId: string, userId: string) { const local = await localFirstStore.getProgress(lessonId, userId); if (local?.userId === userId) return local; await this.saveProgressLocally(lessonId, userId); return localFirstStore.getProgress(lessonId, userId); }
}
export const offlineSync = new OfflineSync();
