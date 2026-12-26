import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { isServerRelayEntity, isServerRelayStore } from "./sync";

describe("offline sync adapter routing", () => {
  it("bridges only local entities with an authenticated server relay", () => {
    expect(isServerRelayEntity("task")).toBe(true);
    expect(isServerRelayEntity("subject")).toBe(true);
    expect(isServerRelayEntity("progress")).toBe(true);
    expect(isServerRelayEntity("study_state")).toBe(false);
    expect(isServerRelayEntity("study_session")).toBe(false);
    expect(isServerRelayEntity("education_profile")).toBe(false);
    expect(isServerRelayEntity("exam_attempt")).toBe(false);
  });

  it("sends only revision-relay stores through /api/sync", () => {
    expect(isServerRelayStore("tasks")).toBe(true);
    expect(isServerRelayStore("subjects")).toBe(true);
    expect(isServerRelayStore("learn_lessons")).toBe(true);
    expect(isServerRelayStore("projects")).toBe(false);
    expect(isServerRelayStore("project_evidence")).toBe(false);
    expect(isServerRelayStore("project_milestones")).toBe(false);
    expect(isServerRelayStore("exam_attempts")).toBe(false);
  });

  it("runs project and generated-lesson recovery before the generic revision relay", () => {
    const source = readFileSync(path.join(process.cwd(), "src/lib/offline/sync.ts"), "utf8");
    const order = [
      source.indexOf("await this.bridgeLocalOperations();"),
      source.indexOf("await syncProjectMutations();"),
      source.indexOf("await this.syncPendingGeneratedLessons(options);"),
      source.indexOf("await this.syncMutations();"),
    ];
    expect(order.every((index) => index >= 0)).toBe(true);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(source).toContain("retryPendingGeneratedLessonSync({ manual: options.manual === true })");
    expect(source).toContain("mutationQueue.listReady(user.id)).filter((item) => isServerRelayStore(item.store))");
  });

  it("isolates project sync failures so core learning and exam sync still run", () => {
    const source = readFileSync(path.join(process.cwd(), "src/lib/offline/sync.ts"), "utf8");
    const projectStart = source.indexOf("await syncProjectMutations();");
    const projectEnd = source.indexOf("await this.syncPendingGeneratedLessons(options);", projectStart);
    const genericRelay = source.indexOf("await this.syncMutations();", projectEnd);
    const examRelay = source.indexOf("await this.syncExamSubmissions();", genericRelay);
    expect(projectStart).toBeGreaterThanOrEqual(0);
    expect(projectEnd).toBeGreaterThan(projectStart);
    expect(genericRelay).toBeGreaterThan(projectEnd);
    expect(examRelay).toBeGreaterThan(genericRelay);
    expect(source).toContain('[OfflineSync] Project sync failed:');
  });

  it("isolates each synchronization lane so one failure cannot starve later lanes", () => {
    const source = readFileSync(path.join(process.cwd(), "src/lib/offline/sync.ts"), "utf8");
    for (const [call, log] of [
      ["await this.bridgeLocalOperations();", "[OfflineSync] Local operation bridge failed:"],
      ["await syncProjectMutations();", "[OfflineSync] Project sync failed:"],
      ["await this.syncMutations();", "[OfflineSync] Mutation relay failed:"],
      ["await this.syncExamSubmissions();", "[OfflineSync] Exam submission sync failed:"],
    ]) {
      const callIndex = source.indexOf(call);
      expect(callIndex).toBeGreaterThanOrEqual(0);
      expect(source.indexOf(log)).toBeGreaterThan(callIndex);
    }
    expect(source.indexOf("await this.syncExamSubmissions();")).toBeGreaterThan(source.indexOf("await this.syncMutations();"));
  });

  it("starts automatic reconnect sync and exposes generated lesson sync state globally", () => {
    const source = readFileSync(path.join(process.cwd(), "src/components/OfflineShell.tsx"), "utf8");
    expect(source).toContain("offlineSync.startAutoSync()");
    expect(source).toContain("offlineStorage.getPendingLessonSync(user.id)");
    expect(source).toContain("offlineSync.syncAll({ manual: true })");
  });
});


describe("account erasure sync quiescence", () => {
  it("pauses the exact owner, blocks new sync passes, and waits for an active pass", () => {
    const source = readFileSync(path.join(process.cwd(), "src/lib/offline/sync.ts"), "utf8");
    expect(source).toContain("async pauseForAccountErasure(ownerId: string)");
    expect(source).toContain("this.pausedOwners.add(ownerId)");
    expect(source).toContain("mutationQueue.pauseOwner(ownerId)");
    expect(source).toContain("if (!auth || auth.user.id !== ownerId)");
    expect(source).toContain("Account erasure owner does not match the active authenticated account");
    expect(source).toContain("if (this.activeSyncPromise) await this.activeSyncPromise");
    expect(source).toContain("this.isOwnerErasurePending(initialAuth.user.id)");
    expect(source).toContain("resumeAfterAccountErasure(ownerId: string)");
    expect(source).toContain("mutationQueue.resumeOwner(ownerId)");
  });

  it("requires an exact owner for sync pause and resume", () => {
    const source = readFileSync(path.join(process.cwd(), "src/lib/offline/sync.ts"), "utf8");
    expect(source).toContain('Pausing offline sync requires an exact owner ID');
    expect(source).toContain('Resuming offline sync requires an exact owner ID');
  });

  it("holds a same-origin Web Lock across erasure so other tabs cannot start sync", () => {
    const source = readFileSync(path.join(process.cwd(), "src/lib/offline/sync.ts"), "utf8");
    expect(source).toContain("shadecode:offline-sync:");
    expect(source).toContain("locks.request(this.ownerLockName(ownerId)");
    expect(source).toContain("await new Promise<void>((resolve) => this.ownerErasureReleases.set(ownerId, resolve))");
    expect(source).toContain("this.ownerErasureReleases.get(ownerId)?.()");
    expect(source).toContain("finishAccountErasure(ownerId: string)");
    expect(source).toContain("Cross-tab Web Locks are unavailable; account erasure is blocked");
  });

  it("runs each sync pass under the same owner lock and rechecks the authenticated account", () => {
    const source = readFileSync(path.join(process.cwd(), "src/lib/offline/sync.ts"), "utf8");
    expect(source).toContain("runAccountSyncLocked(initialAuth.user.id, run)");
    expect(source).toContain("import { runAccountSyncLocked } from \"./accountWriteBarrier\";");
    expect(source).toContain("auth.user.id !== initialAuth.user.id");
    expect(source).toContain("this.isOwnerErasurePending(initialAuth.user.id)");
  });

  it("persists an origin-wide erasure marker so waiting or newly opened tabs cannot resume sync", () => {
    const source = readFileSync(path.join(process.cwd(), "src/lib/offline/sync.ts"), "utf8");
    expect(source).toContain("shadecode:account-erasure-pending:");
    expect(source).toContain('localStorage.setItem(this.ownerErasureMarkerKey(ownerId), "pending")');
    expect(source).toContain('localStorage.getItem(this.ownerErasureMarkerKey(ownerId)) === "pending"');
    expect(source).toContain("localStorage.removeItem(this.ownerErasureMarkerKey(ownerId))");
    expect(source).toContain("Could not persist the cross-tab account erasure marker; cleanup is blocked");
    expect(source).toContain("Could not clear the persistent account erasure marker; sync remains blocked");
  });
});

describe("project reconnect sync safety", () => {
  it("uses the cached authenticated session instead of a network user lookup", () => {
    const source = readFileSync(path.join(process.cwd(), "src/lib/projects/sync.ts"), "utf8");
    expect(source).toContain("supabase.auth.getSession()");
    expect(source).not.toContain("supabase.auth.getUser()");
  });

  it("rejects queued project mutations owned by another account", () => {
    const source = readFileSync(path.join(process.cwd(), "src/lib/projects/sync.ts"), "utf8");
    expect(source).toContain("Queued project mutation owner does not match authenticated user");
  });
});
