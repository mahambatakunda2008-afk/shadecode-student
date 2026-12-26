import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("./learningEvents", () => ({ isLearningEventDeliveryComplete: () => true }));
vi.mock("@/lib/fetchWithTimeout", () => ({ fetchWithTimeout: vi.fn() }));
vi.mock("@/lib/local-first/identity", () => ({ getRememberedUserId: () => "user-a" }));
vi.mock("@/lib/cortex/verify/learner-model-store", () => ({ recordVerifyLearningSignal: vi.fn() }));
const { pendingOwners, lockOwners } = vi.hoisted(() => ({ pendingOwners: new Set<string>(), lockOwners: [] as string[] }));
vi.mock("@/lib/offline/accountWriteBarrier", () => ({
  isAccountErasurePending: (ownerId: string) => pendingOwners.has(ownerId),
  withAccountDataWriteLock: async (ownerId: string, operation: () => Promise<unknown>) => { lockOwners.push(ownerId); if (pendingOwners.has(ownerId)) throw new Error("Account erasure is pending"); return operation(); },
}));

import { clearLearningEventLocalDataForOwner, emitLearningEvent, enqueueDiscoveryProgress, flushDiscoveryProgress } from "./emitLearningEvent";
import { crossProductEvidenceStorageKey } from "./crossProductEvidence";

const values = new Map<string, string>();

const storage = {
  get length() { return values.size; },
  getItem: (key: string) => values.get(key) ?? null,
  setItem: (key: string, value: string) => { values.set(key, value); },
  removeItem: (key: string) => { values.delete(key); },
  key: (index: number) => [...values.keys()][index] ?? null,
};

afterEach(() => {
  values.clear();
  lockOwners.length = 0;
  pendingOwners.clear();
  vi.unstubAllGlobals();
});

describe("owner-scoped learning event local erasure", () => {
  it("removes only the selected owner's event queues, Discovery caches and cross-product evidence", async () => {
    vi.stubGlobal("window", {});
    vi.stubGlobal("localStorage", storage);
    pendingOwners.add("user-a");
    values.set("shadecode:cortex:event-queue:v2", JSON.stringify([
      { ownerId: "user-a", input: { sourceEventId: "a1" } },
      { ownerId: "user-b", input: { sourceEventId: "b1" } },
      { legacy: true },
    ]));
    values.set("shadecode:discovery:progress-queue:v2", JSON.stringify([
      { userId: "user-a", activityId: "activity-a" },
      { userId: "user-b", activityId: "activity-b" },
      { legacy: true },
    ]));
    values.set("shadecode:discovery:home:v3:user-a", "{\"activities\":[]}");
    values.set("shadecode:discovery:activity:v4:user-a:activity-a", "{}");
    values.set("shadecode:discovery:activity:v4:user-a:activity-b", "{}");
    values.set("shadecode:discovery:activity:v4:user-b:activity-a", "{}");
    values.set(crossProductEvidenceStorageKey("user-a"), '["event-a"]');
    values.set(crossProductEvidenceStorageKey("user-b"), '["event-b"]');

    const result = await clearLearningEventLocalDataForOwner("user-a");

    expect(lockOwners).toContain("shadecode-shared-learning-queue");
    expect(result).toEqual({
      learningEvents: 1,
      discoveryProgress: 1,
      discoveryActivityCaches: 2,
      discoveryHomeCacheCleared: true,
      crossProductEvidence: true,
    });
    expect(JSON.parse(values.get("shadecode:cortex:event-queue:v2")!)).toEqual([
      { ownerId: "user-b", input: { sourceEventId: "b1" } },
      { legacy: true },
    ]);
    expect(JSON.parse(values.get("shadecode:discovery:progress-queue:v2")!)).toEqual([
      { userId: "user-b", activityId: "activity-b" },
      { legacy: true },
    ]);
    expect(values.has("shadecode:discovery:home:v3:user-a")).toBe(false);
    expect(values.has("shadecode:discovery:activity:v4:user-a:activity-a")).toBe(false);
    expect(values.has("shadecode:discovery:activity:v4:user-a:activity-b")).toBe(false);
    expect(values.has("shadecode:discovery:activity:v4:user-b:activity-a")).toBe(true);
    expect(values.has(crossProductEvidenceStorageKey("user-a"))).toBe(false);
    expect(values.has(crossProductEvidenceStorageKey("user-b"))).toBe(true);
  });

  it("fails closed on malformed queue data without deleting unrelated records", async () => {
    vi.stubGlobal("window", {});
    vi.stubGlobal("localStorage", storage);
    pendingOwners.add("user-a");
    values.set("shadecode:cortex:event-queue:v2", "{not-json");
    values.set("shadecode:discovery:activity:v4:user-b:activity-b", "{}");

    await expect(clearLearningEventLocalDataForOwner("user-a")).rejects.toThrow();
    expect(values.get("shadecode:cortex:event-queue:v2")).toBe("{not-json");
    expect(values.has("shadecode:discovery:activity:v4:user-b:activity-b")).toBe(true);
  });

  it("writes Discovery progress under both the account and shared queue locks", async () => {
    vi.stubGlobal("window", {});
    vi.stubGlobal("localStorage", storage);

    await enqueueDiscoveryProgress("user-a", {
      activityId: "activity-1",
      progress: 100,
      completed: true,
      attempt_count: 2,
      last_completed_at: "2026-12-22T08:00:00.000Z",
    });

    expect(lockOwners).toContain("user-a");
    expect(lockOwners).toContain("shadecode-shared-learning-queue");
    expect(JSON.parse(values.get("shadecode:discovery:progress-queue:v2")!)).toEqual([{
      userId: "user-a",
      activityId: "activity-1",
      progress: 100,
      completed: true,
      attempt_count: 2,
      last_completed_at: "2026-12-22T08:00:00.000Z",
    }]);
  });

  it("does not replace an unrecognized Discovery queue during enqueue", async () => {
    vi.stubGlobal("window", {});
    vi.stubGlobal("localStorage", storage);
    values.set("shadecode:discovery:progress-queue:v2", "{not-json");

    await expect(enqueueDiscoveryProgress("user-a", {
      activityId: "activity-1",
      progress: 100,
      completed: true,
      attempt_count: 1,
      last_completed_at: "2026-12-22T08:00:00.000Z",
    })).rejects.toThrow();
    expect(values.get("shadecode:discovery:progress-queue:v2")).toBe("{not-json");
  });

  it("preserves malformed event queues instead of overwriting them during offline enqueue", async () => {
    vi.stubGlobal("window", {});
    vi.stubGlobal("navigator", { onLine: false });
    vi.stubGlobal("localStorage", storage);
    values.set("shadecode:cortex:event-queue:v2", "{not-json");

    await emitLearningEvent({ source: "test", sourceEventId: "event-1", type: "test.event" });

    expect(values.get("shadecode:cortex:event-queue:v2")).toBe("{not-json");
  });

  it("preserves malformed Discovery queues when a flush cannot safely read them", async () => {
    vi.stubGlobal("window", {});
    vi.stubGlobal("navigator", { onLine: true });
    vi.stubGlobal("localStorage", storage);
    values.set("shadecode:discovery:progress-queue:v2", "{not-json");

    await flushDiscoveryProgress();

    expect(values.get("shadecode:discovery:progress-queue:v2")).toBe("{not-json");
  });

  it("requires the active erasure marker before clearing learning queues", async () => {
    vi.stubGlobal("window", {});
    vi.stubGlobal("localStorage", storage);
    pendingOwners.delete("user-a");

    await expect(clearLearningEventLocalDataForOwner("user-a")).rejects.toThrow("active account-erasure barrier");
  });

  it("requires an exact owner ID", async () => {
    vi.stubGlobal("window", {});
    vi.stubGlobal("localStorage", storage);
    await expect(clearLearningEventLocalDataForOwner("")).rejects.toThrow("exact owner ID");
  });
});
