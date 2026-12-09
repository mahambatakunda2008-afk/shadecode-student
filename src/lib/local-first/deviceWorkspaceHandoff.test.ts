import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const source = (file: string) => readFileSync(path.join(process.cwd(), file), "utf8");

describe("device workspace account handoff", () => {
  it("copies every local recovery lane before account identity is activated", () => {
    const userContext = source("src/contexts/UserContext.tsx");
    const orchestrator = source("src/lib/local-first/deviceWorkspaceHandoff.ts");
    expect(userContext).toContain("await handoffDeviceWorkspaceToAccount(deviceWorkspaceId, currentUser.id)");
    expect(userContext.indexOf("await handoffDeviceWorkspaceToAccount")).toBeLessThan(
      userContext.indexOf("if (handoffComplete) rememberActiveUser(currentUser.id)"),
    );
    expect(orchestrator).toContain("localFirstStore.copyDeviceWorkspaceToAccount");
    expect(orchestrator).toContain("offlineStorage.copyDeviceWorkspaceToAccount");
    expect(orchestrator).toContain("copyDeviceQuizCheckpointsToAccount");
  });

  it("requires a device namespace and verified account ID for every copy lane", () => {
    const localFirst = source("src/lib/local-first/store.ts");
    const offline = source("src/lib/offline/storage.ts");
    const checkpoints = source("src/lib/learn/quizAttemptCheckpointMigration.ts");
    for (const file of [localFirst, offline, checkpoints]) {
      expect(file).toContain('deviceUserId.startsWith("device:")');
      expect(file).toContain('accountUserId.startsWith("device:")');
    }
  });

  it("keeps source device data and never overwrites an existing account row", () => {
    const localFirst = source("src/lib/local-first/store.ts");
    const offline = source("src/lib/offline/storage.ts");
    const checkpoints = source("src/lib/learn/quizAttemptCheckpointMigration.ts");
    expect(localFirst).toContain("if (targetCollision)");
    expect(localFirst).not.toContain("clearUser(deviceUserId)");
    expect(offline).toContain("if (await this.get(storeName, key))");
    expect(checkpoints).toContain("window.localStorage.getItem(targetKey) !== null");
    expect(checkpoints).not.toContain("removeItem(sourceKey)");
    expect(localFirst).toContain("if (await localFirstDB.getConflict(id))");
  });

  it("merges colliding lesson progress without replaying guest operations over account data", () => {
    const localFirst = source("src/lib/local-first/store.ts");
    expect(localFirst).toContain("completed: current.completed === true || incoming.completed === true");
    expect(localFirst).toContain("progress: Math.max(");
    expect(localFirst).toContain("const newest = incomingTime > currentTime ? incoming : current");
    expect(localFirst).toContain("latestPending.id}:handoff:");
    expect(localFirst).toContain("recordId: merge.record.id");
    expect(localFirst).toContain('if (operation.entity === "progress" && mergedProgress.has(operation.entityId))');
  });
  it("atomically binds a device workspace to only its first verified account", () => {
    const database = source("src/lib/local-first/db.ts");
    const orchestrator = source("src/lib/local-first/deviceWorkspaceHandoff.ts");
    expect(database).toContain("handoff-owner:");
    expect(database).toContain("owner != null && owner !== accountUserId");
    expect(orchestrator.indexOf("await localFirstDB.claimDeviceWorkspace")).toBeLessThan(
      orchestrator.indexOf("localFirstStore.copyDeviceWorkspaceToAccount"),
    );
  });
  it("does not activate the account's local identity when a copy lane fails", () => {
    const userContext = source("src/contexts/UserContext.tsx");
    expect(userContext).toContain("handoffComplete = false");
    expect(userContext).toContain("if (handoffComplete) rememberActiveUser(currentUser.id)");
  });
});
