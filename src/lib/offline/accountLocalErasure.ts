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
import { clearAll as clearCortexVerifyAttempts } from "./cortex-queue";
import { clearDashboardCache } from "./dashboardCache";
import { clearOwnedProjects } from "@/lib/projects/localProjectRepository";
import { clearLocalProjects } from "./projectStore";
import { clearProjectRecovery } from "@/lib/projects/recovery";
import { clearProjectStudioCache } from "@/lib/projects/store";
import { clearLocalRecordsByOwner } from "./indexedDb";
import { baselineLocalStore } from "@/lib/learner/baseline/localStore";
import { clearExamPaperBlobs } from "@/lib/local-first/exam-paper-blob";
import { clearVerifyArtifacts } from "@/lib/cortex/verify/artifact-store";
import { clearImportedMarkingResources } from "@/lib/cortex/verify/marking-resource-import-store";
import { clearMarkingResourceReviewDrafts } from "@/lib/cortex/verify/marking-resource-review-store";
import { clearCachedVerifyResults } from "@/lib/cortex/verify/result-cache";
import { clearVerifyLearnerModel } from "@/lib/cortex/verify/learner-model-store";
import { clearStudySpaceOwner } from "@/lib/studyspace/store";
import { shadeNetStore } from "@/lib/shadenet/store";
import { clearCortexRuntimeCacheForOwner } from "@/lib/cortex/runtime/cache";
import { clearLearningEventLocalDataForOwner } from "@/lib/intelligence/emitLearningEvent";
import { clearLessonActivityQueuesForOwner } from "@/lib/learn/lessonActivityLocalQueue";
import { clearVerifyLearningEventOutboxForOwner } from "@/lib/cortex/verify/learning-event-outbox";
import { clearCortexEventQueueForOwner } from "@/lib/cortex/events/queue";

export interface LocalAccountErasureReport {
  accountId: string;
  complete: boolean;
  ownedDataCleared: boolean;
  localFirst: { records: number; operations: number; conflicts: number } | null;
  queuedMutations: number | null;
  cortexVerifyAttempts: number | null;
  cortexRuntimeCacheEntries: number | null;
  learningEventLocal: { learningEvents: number; discoveryProgress: number; discoveryActivityCaches: number; discoveryHomeCacheCleared: boolean; crossProductEvidence: boolean } | null;
  lessonActivityQueues: number | null;
  verifyLearningOutboxEvents: number | null;
  cortexEventQueueEvents: number | null;
  dashboardCacheEntries: number | null;
  projectRecords: number | null;
  offlineProjectRecords: number | null;
  projectRecoverySnapshots: number | null;
  projectStudioCacheCleared: boolean;
  genericProjectRecords: number | null;
  baselineLocal: { attempts: number; responses: number } | null;
  verifyArtifacts: number | null;
  importedMarkingResources: number | null;
  markingResourceReviewDrafts: number | null;
  cachedVerifyResults: number | null;
  verifyLearnerModelCleared: boolean;
  cortexLearnerMemoryV2Cleared: boolean;
  examWorkspaceCacheCleared: boolean;
  examPaperBlobs: number | null;
  studySpace: { work: number; sessions: number } | null;
  shadeNetResearchRecords: number | null;
  offlineStorage: { lessons: number; notes: number; quizzes: number; progress: number; tasks: number; subjects: number } | null;
  serviceWorkerCachesCleared: boolean;
  failures: string[];
  unresolvedStores: string[];
}

function clearCortexLearnerMemoryV2(userId: string): boolean {
  if (typeof window === "undefined") return false;
  const key = `shadecode:cortex:learner-memory:v2:${userId}`;
  try {
    window.localStorage.removeItem(key);
    return window.localStorage.getItem(key) === null;
  } catch {
    return false;
  }
}

function clearExamWorkspaceCache(userId: string): boolean {
  if (typeof window === "undefined") return false;
  const key = `shadecode-exam-workspace:${userId}`;
  try {
    window.localStorage.removeItem(key);
    return window.localStorage.getItem(key) === null;
  } catch {
    return false;
  }
}

function errorMessage(value: unknown): string {
  return value instanceof Error ? value.message : String(value);
}

export async function eraseAccountLocalData(userId: string): Promise<LocalAccountErasureReport> {
  if (!userId) throw new Error("Local account erasure requires an exact account ID");

  // This blocks future sync passes and waits for the current authenticated pass
  // to finish before any owner-scoped data is removed.
  await offlineSync.pauseForAccountErasure(userId);

  const [localFirstResult, mutationResult, offlineResult, cortexResult, cortexRuntimeCacheResult, learningEventLocalResult, lessonActivityResult, verifyLearningOutboxResult, cortexEventQueueResult, dashboardResult, projectResult, offlineProjectResult, recoveryResult, projectCacheResult, genericProjectResult, baselineResult, verifyArtifactsResult, importedResourcesResult, reviewDraftsResult, cachedResultsResult, learnerModelResult, cortexLearnerMemoryV2Result, examWorkspaceResult, examPaperBlobsResult, studySpaceResult, shadeNetResearchResult, workerResult] = await Promise.allSettled([
    localFirstDB.clearUser(userId),
    mutationQueue.clearOwner(userId),
    offlineStorage.clearUser(userId),
    clearCortexVerifyAttempts(userId),
    Promise.resolve().then(() => clearCortexRuntimeCacheForOwner(userId)),
    Promise.resolve().then(() => clearLearningEventLocalDataForOwner(userId)),
    Promise.resolve().then(() => clearLessonActivityQueuesForOwner(userId)),
    Promise.resolve().then(() => clearVerifyLearningEventOutboxForOwner(userId)),
    Promise.resolve().then(() => clearCortexEventQueueForOwner(userId)),
    Promise.resolve().then(() => clearDashboardCache(userId)),
    clearOwnedProjects(userId),
    clearLocalProjects(userId),
    clearProjectRecovery(userId),
    Promise.resolve().then(() => clearProjectStudioCache(userId)),
    clearLocalRecordsByOwner(userId, "student-project"),
    baselineLocalStore.clearOwner(userId),
    clearVerifyArtifacts(userId),
    clearImportedMarkingResources(userId),
    clearMarkingResourceReviewDrafts(userId),
    clearCachedVerifyResults(userId),
    Promise.resolve().then(() => clearVerifyLearnerModel(userId)),
    Promise.resolve().then(() => clearCortexLearnerMemoryV2(userId)),
    Promise.resolve().then(() => clearExamWorkspaceCache(userId)),
    clearExamPaperBlobs(userId),
    clearStudySpaceOwner(userId),
    shadeNetStore.clearResearchOwner(userId),
    clearAccountServiceWorkerData(),
  ]);
  // Release the exclusive lock, but keep the durable marker and in-page pause.
  // Any later tab/write obtains the lock and is still rejected by the marker.
  offlineSync.finishAccountErasure(userId);

  const localFirst = localFirstResult.status === "fulfilled" ? localFirstResult.value : null;
  const queuedMutations = mutationResult.status === "fulfilled" ? mutationResult.value : null;
  const offline = offlineResult.status === "fulfilled" ? offlineResult.value : null;
  const cortexVerifyAttempts = cortexResult.status === "fulfilled" ? cortexResult.value : null;
  const cortexRuntimeCacheEntries = cortexRuntimeCacheResult.status === "fulfilled" ? cortexRuntimeCacheResult.value : null;
  const learningEventLocal = learningEventLocalResult.status === "fulfilled" ? learningEventLocalResult.value : null;
  const lessonActivityQueues = lessonActivityResult.status === "fulfilled" ? lessonActivityResult.value : null;
  const verifyLearningOutboxEvents = verifyLearningOutboxResult.status === "fulfilled" ? verifyLearningOutboxResult.value : null;
  const cortexEventQueueEvents = cortexEventQueueResult.status === "fulfilled" ? cortexEventQueueResult.value : null;
  const dashboardCacheEntries = dashboardResult.status === "fulfilled" ? dashboardResult.value : null;
  const projectRecords = projectResult.status === "fulfilled" ? projectResult.value : null;
  const offlineProjectRecords = offlineProjectResult.status === "fulfilled" ? offlineProjectResult.value : null;
  const projectRecoverySnapshots = recoveryResult.status === "fulfilled" ? recoveryResult.value : null;
  const projectStudioCacheCleared = projectCacheResult.status === "fulfilled" && projectCacheResult.value;
  const genericProjectRecords = genericProjectResult.status === "fulfilled" ? genericProjectResult.value : null;
  const baselineLocal = baselineResult.status === "fulfilled" ? baselineResult.value : null;
  const verifyArtifacts = verifyArtifactsResult.status === "fulfilled" ? verifyArtifactsResult.value : null;
  const importedMarkingResources = importedResourcesResult.status === "fulfilled" ? importedResourcesResult.value : null;
  const markingResourceReviewDrafts = reviewDraftsResult.status === "fulfilled" ? reviewDraftsResult.value : null;
  const cachedVerifyResults = cachedResultsResult.status === "fulfilled" ? cachedResultsResult.value : null;
  const verifyLearnerModelCleared = learnerModelResult.status === "fulfilled" && learnerModelResult.value;
  const cortexLearnerMemoryV2Cleared = cortexLearnerMemoryV2Result.status === "fulfilled" && cortexLearnerMemoryV2Result.value;
  const examWorkspaceCacheCleared = examWorkspaceResult.status === "fulfilled" && examWorkspaceResult.value;
  const examPaperBlobs = examPaperBlobsResult.status === "fulfilled" ? examPaperBlobsResult.value : null;
  const studySpace = studySpaceResult.status === "fulfilled" ? studySpaceResult.value : null;
  const shadeNetResearchRecords = shadeNetResearchResult.status === "fulfilled" ? shadeNetResearchResult.value : null;
  const serviceWorkerCachesCleared = workerResult.status === "fulfilled" && workerResult.value;
  const failures: string[] = [];
  if (localFirstResult.status === "rejected") failures.push(`Local-first store cleanup: ${errorMessage(localFirstResult.reason)}`);
  if (mutationResult.status === "rejected") failures.push(`Mutation queue cleanup: ${errorMessage(mutationResult.reason)}`);
  if (offlineResult.status === "rejected") failures.push(`Offline storage cleanup: ${errorMessage(offlineResult.reason)}`);
  if (cortexResult.status === "rejected") failures.push(`Cortex Verify queue cleanup: ${errorMessage(cortexResult.reason)}`);
  if (cortexRuntimeCacheResult.status === "rejected") failures.push(`Cortex runtime cache cleanup: ${errorMessage(cortexRuntimeCacheResult.reason)}`);
  if (learningEventLocalResult.status === "rejected") failures.push(`Learning-event local cleanup: ${errorMessage(learningEventLocalResult.reason)}`);
  if (lessonActivityResult.status === "rejected") failures.push(`Lesson activity queue cleanup: ${errorMessage(lessonActivityResult.reason)}`);
  if (verifyLearningOutboxResult.status === "rejected") failures.push(`Verify learning outbox cleanup: ${errorMessage(verifyLearningOutboxResult.reason)}`);
  if (cortexEventQueueResult.status === "rejected") failures.push(`Cortex event queue cleanup: ${errorMessage(cortexEventQueueResult.reason)}`);
  if (dashboardResult.status === "rejected") failures.push(`Dashboard cache cleanup: ${errorMessage(dashboardResult.reason)}`);
  if (projectResult.status === "rejected") failures.push(`Project Studio record cleanup: ${errorMessage(projectResult.reason)}`);
  if (offlineProjectResult.status === "rejected") failures.push(`Offline project record cleanup: ${errorMessage(offlineProjectResult.reason)}`);
  if (recoveryResult.status === "rejected") failures.push(`Project recovery cleanup: ${errorMessage(recoveryResult.reason)}`);
  if (projectCacheResult.status === "rejected" || !projectStudioCacheCleared) failures.push("Project Studio account cache was not confirmed cleared");
  if (genericProjectResult.status === "rejected") failures.push(`Generic project record cleanup: ${errorMessage(genericProjectResult.reason)}`);
  if (baselineResult.status === "rejected") failures.push(`Baseline checkpoint cleanup: ${errorMessage(baselineResult.reason)}`);
  if (verifyArtifactsResult.status === "rejected") failures.push(`Verify artifact cleanup: ${errorMessage(verifyArtifactsResult.reason)}`);
  if (importedResourcesResult.status === "rejected") failures.push(`Imported marking resource cleanup: ${errorMessage(importedResourcesResult.reason)}`);
  if (reviewDraftsResult.status === "rejected") failures.push(`Marking resource review cleanup: ${errorMessage(reviewDraftsResult.reason)}`);
  if (cachedResultsResult.status === "rejected") failures.push(`Verify result cache cleanup: ${errorMessage(cachedResultsResult.reason)}`);
  if (learnerModelResult.status === "rejected" || !verifyLearnerModelCleared) failures.push("Verify learner model cache was not confirmed cleared");
  if (cortexLearnerMemoryV2Result.status === "rejected" || !cortexLearnerMemoryV2Cleared) failures.push("Cortex learner memory v2 was not confirmed cleared");
  if (examWorkspaceResult.status === "rejected" || !examWorkspaceCacheCleared) failures.push("Account-scoped exam workspace cache was not confirmed cleared");
  if (examPaperBlobsResult.status === "rejected") failures.push(`Original exam paper cleanup: ${errorMessage(examPaperBlobsResult.reason)}`);
  if (studySpaceResult.status === "rejected") failures.push(`StudySpace cleanup: ${errorMessage(studySpaceResult.reason)}`);
  if (shadeNetResearchResult.status === "rejected") failures.push(`ShadeNet research cleanup: ${errorMessage(shadeNetResearchResult.reason)}`);
  if (workerResult.status === "rejected") failures.push(`Service-worker cache cleanup: ${errorMessage(workerResult.reason)}`);
  if (!serviceWorkerCachesCleared) failures.push("Service-worker private caches were not confirmed cleared");

  const unresolvedStores = [
    "Legacy unowned offline stores are preserved because their records cannot be attributed safely to this account.",
    "The legacy localStorage mutation queue has no verified owner field and is preserved rather than assigned to the active account.",
    "Legacy ownerless Project Studio records in the old databases and generic local-first collection are preserved; new owner-indexed records are cleaned.",
    "Legacy recovery snapshots without an owner field are preserved; new owner-indexed snapshots are cleaned.",
    "Legacy Cortex Verify attempts in the v1 unowned store are preserved because their owner cannot be established.",
    "The legacy unscoped Cortex learner-memory key is preserved because its owner cannot be established.",
    "Legacy ownerless StudySpace work and session records are preserved; new owner-indexed records are cleaned.",
    "Legacy ownerless ShadeNet research records are preserved; new owner-indexed research records are cleaned. Shared public resource-cache entries are retained.",
    "Records outside this browser origin remain out of scope.",
    "Server-process Cortex runtime cache is owner-keyed but is outside this browser-local erasure operation; it is ephemeral process memory, not a persistent browser record.",
    "The old unscoped Project Studio localStorage key is preserved because its projects cannot be attributed safely to an account.",
    "Generic legacy IndexedDB records without an owner field are preserved.",
    "Browser-managed backups and copies outside this origin are not covered by this operation.",
    "Encrypted cloud sync backups in Supabase Storage (`shadecode-backups/<userId>/latest.scsync`) are outside this browser-local coordinator and require separate server-side object-erasure verification.",
  ];

  return {
    accountId: userId,
    complete: failures.length === 0 && unresolvedStores.length === 0,
    ownedDataCleared: failures.length === 0,
    localFirst,
    queuedMutations,
    cortexVerifyAttempts,
    cortexRuntimeCacheEntries,
    learningEventLocal,
    lessonActivityQueues,
    verifyLearningOutboxEvents,
    cortexEventQueueEvents,
    dashboardCacheEntries,
    projectRecords,
    offlineProjectRecords,
    projectRecoverySnapshots,
    projectStudioCacheCleared,
    genericProjectRecords,
    baselineLocal,
    verifyArtifacts,
    importedMarkingResources,
    markingResourceReviewDrafts,
    cachedVerifyResults,
    verifyLearnerModelCleared,
    cortexLearnerMemoryV2Cleared,
    examWorkspaceCacheCleared,
    examPaperBlobs,
    studySpace,
    shadeNetResearchRecords,
    offlineStorage: offline,
    serviceWorkerCachesCleared,
    failures,
    unresolvedStores,
  };
}
