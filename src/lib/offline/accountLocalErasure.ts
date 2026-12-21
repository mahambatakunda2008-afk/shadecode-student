/**
 * Explicit local-device erasure primitives for a future account-deletion flow.
 * This is not called by ordinary sign-out. It removes only rows with a verified
 * owner key and reports legacy stores whose ownership cannot be established.
 */
import { localFirstDB } from "@/lib/local-first/db";
import { offlineSync } from "./sync";
import { mutationQueue } from "./mutationQueue";
import { offlineStorage } from "./storage";
import { clearLocalLearnerMemory } from "@/lib/cortex/localLearnerMemory";
import { clearLocalProjectsForUser } from "@/lib/projects/localProjectRepository";
import { clearProjectSnapshotsForUser } from "@/lib/projects/recovery";
import { clearLocalRecordsForUser } from "./indexedDb";
import { clearLocalProjectsForUser as clearLegacyLocalProjectsForUser } from "./projectStore";
import { clearAccountServiceWorkerData } from "./accountServiceWorkerErasure";

export interface LocalAccountErasureReport {
  localFirstRecords: number;
  localFirstOperations: number;
  localFirstConflicts: number;
  queuedMutations: number;
  offlineStorageRecords: number;
  localProjectRecords: number;
  legacyLocalProjectRecords: number;
  projectRecoverySnapshots: number;
  localGenericRecords: number;
  serviceWorkerCachesCleared: boolean;
  unresolvedStores: string[];
}

export async function eraseAccountLocalData(userId: string): Promise<LocalAccountErasureReport> {
  if (!userId) throw new Error("Local account erasure requires an exact account ID");

  // Run independent owner-indexed stores in parallel. Each store performs its
  // deletes in a single IndexedDB read/write transaction.
  await offlineSync.pauseForAccountDeletion();
  mutationQueue.pauseOwner(userId);

  const [localFirst, queuedMutations, offline, localProjectRecords, legacyLocalProjectRecords, projectRecoverySnapshots, localGenericRecords] = await Promise.all([
    localFirstDB.clearUser(userId),
    mutationQueue.clearOwner(userId),
    offlineStorage.clearUser(userId),
    clearLocalProjectsForUser(userId),
    clearLegacyLocalProjectsForUser(userId),
    clearProjectSnapshotsForUser(userId),
    clearLocalRecordsForUser(userId),
  ]);

  clearLocalLearnerMemory(userId);
  try { localStorage.removeItem(`shadecode:profile:${userId}`); } catch {}
  const serviceWorkerCachesCleared = await clearAccountServiceWorkerData();

  return {
    localFirstRecords: localFirst.records,
    localFirstOperations: localFirst.operations,
    localFirstConflicts: localFirst.conflicts,
    queuedMutations,
    offlineStorageRecords: offline.deleted,
    localProjectRecords,
    legacyLocalProjectRecords,
    projectRecoverySnapshots,
    localGenericRecords,
    serviceWorkerCachesCleared,
    unresolvedStores: [
      "Legacy Project Studio records without ownerUserId remain preserved and inaccessible pending a verified ownership review.",
      "shadecode-student-local legacy projects without ownerUserId remain preserved and inaccessible pending a verified ownership review.",
      "shadecode-project-recovery: legacy snapshots without ownerUserId remain preserved and inaccessible pending a verified ownership review.",
      "shadecode:cortex:learner-memory:v1: legacy unscoped memory is intentionally not copied or deleted because its owner is unknown.",
      "Writes initiated outside OfflineSync still require separate caller-level shutdown and verification.",
      ...(!serviceWorkerCachesCleared ? ["Service-worker/browser caches could not be confirmed cleared; retry while the registered service worker is available."] : []),
      "Device backups require separate verified cleanup.",
    ],
  };
}
