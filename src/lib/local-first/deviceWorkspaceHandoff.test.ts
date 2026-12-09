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

  it("does not activate the account's local identity when a copy lane fails", () => {
    const userContext = source("src/contexts/UserContext.tsx");
    expect(userContext).toContain("handoffComplete = false");
    expect(userContext).toContain("if (handoffComplete) rememberActiveUser(currentUser.id)");
  });
});
