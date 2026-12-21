/**
 * Owner-scoped Web local erasure coordinator.
 *
 * This is deliberately separate from sign-out and request intake. It pauses
 * authenticated sync first, clears only stores with verifiable owner indexes,
 * and reports caches or legacy stores that could not be confirmed clean.
 */
import { localFirstDB } from "@/lib/local-first/db";
import { offlineSync } from "./sync";
import { mutationQueue } from "./mutationQueue";
import { offlineStorage } from "./storage";
import { clearAccountServiceWorkerData } from "./accountServiceWorkerErasure";

export interface LocalAccountErasureReport {
  accountId: string;
  complete: boolean;
  ownedDataCleared: boolean;
  localFirst: { records: number; operations: number; conflicts: number } | null;
  queuedMutations: number | null;
  offlineStorage: { lessons: number; notes: number; quizzes: number; progress: number; tasks: number; subjects: number } | null;
  serviceWorkerCachesCleared: boolean;
  failures: string[];
  unresolvedStores: string[];
}

function errorMessage(value: unknown): string {
  return value instanceof Error ? value.message : String(value);
}

export async function eraseAccountLocalData(userId: string): Promise<LocalAccountErasureReport> {
  if (!userId) throw new Error("Local account erasure requires an exact account ID");

  // This blocks future sync passes and waits for the current authenticated pass
  // to finish before any owner-scoped data is removed.
  await offlineSync.pauseForAccountErasure(userId);

  const [localFirstResult, mutationResult, offlineResult, workerResult] = await Promise.allSettled([
    localFirstDB.clearUser(userId),
    mutationQueue.clearOwner(userId),
    offlineStorage.clearUser(userId),
    clearAccountServiceWorkerData(),
  ]);
  // Release the exclusive lock, but keep the durable marker and in-page pause.
  // Any later tab/write obtains the lock and is still rejected by the marker.
  offlineSync.finishAccountErasure(userId);

  const localFirst = localFirstResult.status === "fulfilled" ? localFirstResult.value : null;
  const queuedMutations = mutationResult.status === "fulfilled" ? mutationResult.value : null;
  const offline = offlineResult.status === "fulfilled" ? offlineResult.value : null;
  const serviceWorkerCachesCleared = workerResult.status === "fulfilled" && workerResult.value;
  const failures: string[] = [];
  if (localFirstResult.status === "rejected") failures.push(`Local-first store cleanup: ${errorMessage(localFirstResult.reason)}`);
  if (mutationResult.status === "rejected") failures.push(`Mutation queue cleanup: ${errorMessage(mutationResult.reason)}`);
  if (offlineResult.status === "rejected") failures.push(`Offline storage cleanup: ${errorMessage(offlineResult.reason)}`);
  if (workerResult.status === "rejected") failures.push(`Service-worker cache cleanup: ${errorMessage(workerResult.reason)}`);
  if (!serviceWorkerCachesCleared) failures.push("Service-worker private caches were not confirmed cleared");

  const unresolvedStores = [
    "Legacy unowned offline stores are preserved because their records cannot be attributed safely to this account.",
    "Local Project Studio records have no verified owner field or owner index and are preserved pending a schema-safe ownership migration.",
    "Legacy project recovery snapshots do not carry a verified owner field and are preserved.",
    "The legacy unscoped Cortex learner-memory key is preserved because its owner cannot be established.",
    "Generic legacy IndexedDB records without an owner field are preserved.",
    "Browser-managed backups and copies outside this origin are not covered by this operation.",
  ];

  return {
    accountId: userId,
    complete: failures.length === 0 && unresolvedStores.length === 0,
    ownedDataCleared: failures.length === 0,
    localFirst,
    queuedMutations,
    offlineStorage: offline,
    serviceWorkerCachesCleared,
    failures,
    unresolvedStores,
  };
}
