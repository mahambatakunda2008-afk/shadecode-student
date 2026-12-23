import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const source = () => readFileSync(path.join(process.cwd(), "src/lib/offline/accountLocalErasure.ts"), "utf8");

describe("owner-scoped local account erasure coordinator", () => {
  it("requires an exact account ID before pausing or deleting local data", () => {
    const code = source();
    expect(code.indexOf('if (!userId) throw new Error("Local account erasure requires an exact account ID")')).toBeGreaterThanOrEqual(0);
    expect(code.indexOf("if (!userId)")).toBeLessThan(code.indexOf("await offlineSync.pauseForAccountErasure(userId)"));
  });

  it("quiesces authenticated sync before beginning owner-scoped cleanup", () => {
    const code = source();
    const pause = code.indexOf("await offlineSync.pauseForAccountErasure(userId)");
    const cleanup = code.indexOf("Promise.allSettled([");
    expect(pause).toBeGreaterThanOrEqual(0);
    expect(cleanup).toBeGreaterThan(pause);
  });

  it("only calls cleanup primitives that require the exact owner and awaits service-worker confirmation", () => {
    const code = source();
    expect(code).toContain("localFirstDB.clearUser(userId)");
    expect(code).toContain("mutationQueue.clearOwner(userId)");
    expect(code).toContain("offlineStorage.clearUser(userId)");
    expect(code).toContain("clearAccountServiceWorkerData()");
    expect(code).toContain("offlineSync.finishAccountErasure(userId)");
    expect(code).toContain("clearCortexVerifyAttempts(userId)");
    expect(code).toContain("clearCortexRuntimeCacheForOwner(userId)");
    expect(code).toContain("clearLearningEventLocalDataForOwner(userId)");
    expect(code).toContain("clearLessonActivityQueuesForOwner(userId)");
    expect(code).toContain("clearVerifyLearningEventOutboxForOwner(userId)");
    expect(code).toContain("clearCortexEventQueueForOwner(userId)");
    expect(code).toContain("cortexEventQueueEvents");
    expect(code).toContain("verifyLearningOutboxEvents");
    expect(code).toContain("lessonActivityQueues");
    expect(code).toContain("learningEventLocal");
    expect(code).toContain("discoveryHomeCacheCleared");
    expect(code).toContain("cortexRuntimeCacheEntries");
    expect(code).toContain("clearDashboardCache(userId)");
    expect(code).toContain("clearOwnedProjects(userId)");
    expect(code).toContain("clearLocalProjects(userId)");
    expect(code).toContain("clearProjectRecovery(userId)");
    expect(code).toContain("clearProjectStudioCache(userId)");
    expect(code).toContain('clearLocalRecordsByOwner(userId, "student-project")');
    expect(code).toContain("genericProjectRecords");
    expect(code).toContain("projectRecoverySnapshots");
    expect(code).toContain("offlineProjectRecords");
    expect(code).toContain("dashboardCacheEntries");
    expect(code).toContain("cortexVerifyAttempts");
    expect(code).toContain('workerResult.status === "fulfilled" && workerResult.value');
  });

  it("includes owner-indexed learner baseline attempts and pending responses in erasure", () => {
    const code = source();
    expect(code).toContain('import { baselineLocalStore } from "@/lib/learner/baseline/localStore"');
    expect(code).toContain("baselineLocalStore.clearOwner(userId)");
    expect(code).toContain("baselineLocal");
    expect(code).toContain("Baseline checkpoint cleanup");
    expect(code).toContain("clearVerifyArtifacts(userId)");
    expect(code).toContain("clearImportedMarkingResources(userId)");
    expect(code).toContain("clearMarkingResourceReviewDrafts(userId)");
    expect(code).toContain("clearCachedVerifyResults(userId)");
    expect(code).toContain("clearVerifyLearnerModel(userId)");
    expect(code).toContain('import { clearLocalLearnerMemory } from "@/lib/cortex/localLearnerMemory"');
    expect(code).toContain("clearLocalLearnerMemory(userId)");
    expect(code).toContain("cortexLearnerMemoryV2Cleared");
    expect(code).not.toContain("Cortex learner-memory v2 cleanup remains pending");
    expect(code).toContain("clearExamWorkspaceCache(userId)");
    expect(code).toContain("clearExamPaperBlobs(userId)");
    expect(code).toContain("clearStudySpaceOwner(userId)");
    expect(code).toContain("clearResearchOwner(userId)");
  });

  it("releases the exclusive lock after cleanup without clearing the durable barrier", () => {
    const code = source();
    const settled = code.indexOf("Promise.allSettled([");
    const finish = code.indexOf("offlineSync.finishAccountErasure(userId)");
    expect(finish).toBeGreaterThan(settled);
    expect(code).not.toContain("resumeAfterAccountErasure(userId)");
  });

  it("does not claim completion when any cleanup step fails or caches are not confirmed cleared", () => {
    const code = source();
    expect(code).toContain("ownedDataCleared: failures.length === 0");
    expect(code).toContain("complete: failures.length === 0 && unresolvedStores.length === 0");
    expect(code).toContain("if (!serviceWorkerCachesCleared) failures.push");
  });

  it("integrates exact-owner Cortex event queue cleanup instead of reporting it unresolved", () => {
    const code = source();
    expect(code).toContain("clearCortexEventQueueForOwner(userId)");
    expect(code).toContain("cortexEventQueueEvents");
    expect(code).not.toContain("legacy synchronous Cortex event queue");
  });

  it("documents data classes intentionally preserved when ownership is uncertain", () => {
    const code = source();
    for (const item of [
      "Legacy unowned offline stores",
      "Legacy ownerless Project Studio records",
      "Legacy recovery snapshots",
      "legacy unscoped Cortex learner-memory key",
      "Generic legacy IndexedDB records",
      "Browser-managed backups",
      "Encrypted cloud sync backups in Supabase Storage",
    ]) expect(code).toContain(item);
    expect(code).toContain("shadecode-backups/<userId>/latest.scsync");
  });
});
