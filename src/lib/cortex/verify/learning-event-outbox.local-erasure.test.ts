import { afterEach, describe, expect, it, vi } from "vitest";

const { pendingOwners, lockOwners } = vi.hoisted(() => ({ pendingOwners: new Set<string>(), lockOwners: [] as string[] }));
vi.mock("@/lib/offline/accountWriteBarrier", () => ({
  isAccountErasurePending: (ownerId: string) => pendingOwners.has(ownerId),
  withAccountDataWriteLock: async (ownerId: string, operation: () => Promise<unknown>) => {
    lockOwners.push(ownerId);
    if (pendingOwners.has(ownerId)) throw new Error("Account erasure is pending");
    return operation();
  },
}));

import {
  clearVerifyLearningEventOutboxForOwner,
  enqueueVerifyLearningEvent,
  flushVerifyLearningEvents,
} from "./learning-event-outbox";

const values = new Map<string, string>();
const storage = {
  getItem: (key: string) => values.get(key) ?? null,
  setItem: (key: string, value: string) => { values.set(key, value); },
  removeItem: (key: string) => { values.delete(key); },
};

const event = {
  sourceEventId: "attempt-1",
  subjectId: "Computer Science",
  topicId: "Algorithms",
  attemptId: "attempt-1",
  occurredAt: "2026-12-22T08:00:00.000Z",
  metadata: { score: 80, correct: true },
};

afterEach(() => {
  values.clear();
  lockOwners.length = 0;
  pendingOwners.clear();
  vi.unstubAllGlobals();
});

describe("owner-scoped Verify learning outbox", () => {
  it("writes through the exact account lifecycle lock", async () => {
    vi.stubGlobal("window", {});
    vi.stubGlobal("localStorage", storage);

    await enqueueVerifyLearningEvent("user-a", event);

    expect(lockOwners).toContain("user-a");
    expect(JSON.parse(values.get("shadecode:cortex:verify-learning-outbox:v1:user-a")!)).toEqual([event]);
  });

  it("blocks enqueue while the exact account is pending erasure", async () => {
    vi.stubGlobal("window", {});
    vi.stubGlobal("localStorage", storage);
    pendingOwners.add("user-a");

    await expect(enqueueVerifyLearningEvent("user-a", event)).rejects.toThrow(/erasure is pending/i);
    expect(values.has("shadecode:cortex:verify-learning-outbox:v1:user-a")).toBe(false);
  });

  it("preserves malformed queue data instead of replacing it", async () => {
    vi.stubGlobal("window", {});
    vi.stubGlobal("localStorage", storage);
    values.set("shadecode:cortex:verify-learning-outbox:v1:user-a", "{not-json");

    await expect(enqueueVerifyLearningEvent("user-a", event)).rejects.toThrow();
    expect(values.get("shadecode:cortex:verify-learning-outbox:v1:user-a")).toBe("{not-json");
  });

  it("holds the account lock during delivery and removes only acknowledged events", async () => {
    vi.stubGlobal("window", {});
    vi.stubGlobal("navigator", { onLine: true });
    vi.stubGlobal("localStorage", storage);
    values.set("shadecode:cortex:verify-learning-outbox:v1:user-a", JSON.stringify([event]));
    vi.stubGlobal("fetch", vi.fn(async () => ({
      ok: true,
      json: async () => ({ persisted: true, projectionPending: false }),
    })));

    await flushVerifyLearningEvents("user-a");

    expect(lockOwners).toContain("user-a");
    expect(values.has("shadecode:cortex:verify-learning-outbox:v1:user-a")).toBe(true);
    expect(JSON.parse(values.get("shadecode:cortex:verify-learning-outbox:v1:user-a")!)).toEqual([]);
  });

  it("clears only the selected owner's outbox under the erasure marker", () => {
    vi.stubGlobal("localStorage", storage);
    pendingOwners.add("user-a");
    values.set("shadecode:cortex:verify-learning-outbox:v1:user-a", JSON.stringify([event]));
    values.set("shadecode:cortex:verify-learning-outbox:v1:user-ab", JSON.stringify([event]));

    expect(clearVerifyLearningEventOutboxForOwner("user-a")).toBe(1);
    expect(values.has("shadecode:cortex:verify-learning-outbox:v1:user-a")).toBe(false);
    expect(values.has("shadecode:cortex:verify-learning-outbox:v1:user-ab")).toBe(true);
  });

  it("requires the active erasure marker for cleanup", () => {
    vi.stubGlobal("localStorage", storage);
    pendingOwners.delete("user-a");

    expect(() => clearVerifyLearningEventOutboxForOwner("user-a")).toThrow("active account-erasure barrier");
  });
});
