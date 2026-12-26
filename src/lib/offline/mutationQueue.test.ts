import { describe, expect, it } from "vitest";
import { assertMutationOwner, isMutationReady, isSameMutationIntent, retryDelayMs, waitForMutationTransaction, mutationQueue, type OfflineMutation } from "./mutationQueue";

const mutation = (overrides: Partial<OfflineMutation> = {}): OfflineMutation => ({
  id: "m1",
  ownerId: "u1",
  operation: "update",
  store: "tasks",
  payload: { id: "t1", user_id: "u1", completed: true },
  createdAt: new Date(0).toISOString(),
  attempts: 0,
  ...overrides,
});

describe("offline mutation retry preservation", () => {
  it("preserves retry backoff when the same local operation is bridged again", () => {
    const existing = mutation({ attempts: 4, lastAttemptAt: new Date(100_000).toISOString(), lastError: "temporary network failure", clientVersion: 12, baseVersion: 8, deviceId: "device-1" });
    const incoming = { ownerId: "u1", operation: "update" as const, store: "tasks", payload: { id: "t1", user_id: "u1", completed: true }, clientVersion: 12, baseVersion: 8, deviceId: "device-1" };
    expect(isSameMutationIntent(existing, incoming)).toBe(true);
  });

  it("resets retry state when a newer local version supersedes the queued operation", () => {
    const existing = mutation({ attempts: 4, clientVersion: 12, baseVersion: 8, deviceId: "device-1" });
    const incoming = { ownerId: "u1", operation: "update" as const, store: "tasks", payload: { id: "t1", user_id: "u1", completed: false }, clientVersion: 13, baseVersion: 8, deviceId: "device-1" };
    expect(isSameMutationIntent(existing, incoming)).toBe(false);
  });
});

describe("offline mutation retry policy", () => {
  it("starts immediately and then backs off exponentially", () => {
    expect(retryDelayMs(0)).toBe(0);
    expect(retryDelayMs(1)).toBe(5_000);
    expect(retryDelayMs(2)).toBe(10_000);
    expect(retryDelayMs(3)).toBe(20_000);
    expect(retryDelayMs(8)).toBe(640_000);
    expect(retryDelayMs(9)).toBe(15 * 60_000);
    expect(retryDelayMs(20)).toBe(15 * 60_000);
  });

  it("does not retry before the delay has elapsed", () => {
    const lastAttemptAt = new Date(100_000).toISOString();
    const row = mutation({ attempts: 3, lastAttemptAt });

    expect(isMutationReady(row, 119_999)).toBe(false);
    expect(isMutationReady(row, 120_000)).toBe(true);
  });

  it("stops retrying after the maximum attempt count", () => {
    expect(isMutationReady(mutation({ attempts: 7 }), Date.now())).toBe(true);
    expect(isMutationReady(mutation({ attempts: 8 }), Date.now())).toBe(false);
    expect(isMutationReady(mutation({ attempts: 9 }), Date.now())).toBe(false);
  });

  it("treats an invalid timestamp as immediately retryable", () => {
    expect(isMutationReady(mutation({ attempts: 1, lastAttemptAt: "not-a-date" }), Date.now())).toBe(true);
  });
});


describe("offline mutation erasure controls", () => {
  it("requires an exact owner before pausing or clearing queued mutations", async () => {
    expect(() => mutationQueue.pauseOwner("")).toThrow("Pausing offline mutations requires an exact owner ID");
    await expect(mutationQueue.clearOwner("")).rejects.toThrow("Clearing offline mutations requires an exact owner ID");
  });

  it("does not return ready work while the exact owner is paused", async () => {
    mutationQueue.pauseOwner("erasing-account");
    try {
      await expect(mutationQueue.listReady("erasing-account")).resolves.toEqual([]);
    } finally {
      mutationQueue.resumeOwner("erasing-account");
    }
  });
});

describe("offline mutation ownership", () => {
  it("accepts payloads owned by the queue account or without a redundant owner field", () => {
    expect(() => assertMutationOwner("u1", { id: "task-1", user_id: "u1" })).not.toThrow();
    expect(() => assertMutationOwner("u1", { id: "task-1" })).not.toThrow();
  });

  it("rejects a payload owned by a different account before it can be queued", () => {
    expect(() => assertMutationOwner("u1", { id: "task-1", user_id: "u2" })).toThrow("Offline mutation payload owner does not match its queue owner");
    expect(() => assertMutationOwner("", { id: "task-1" })).toThrow("Offline mutation requires an authenticated owner");
  });
});


describe("offline mutation transaction durability", () => {
  it("resolves only when the IndexedDB transaction completes", async () => {
    const transaction = new EventTarget() as IDBTransaction;
    const committed = waitForMutationTransaction(transaction);
    transaction.dispatchEvent(new Event("complete"));
    await expect(committed).resolves.toBeUndefined();
  });

  it("rejects when the IndexedDB transaction aborts", async () => {
    const transaction = new EventTarget() as IDBTransaction;
    Object.defineProperty(transaction, "error", { value: new DOMException("disk full") });
    const committed = waitForMutationTransaction(transaction);
    transaction.dispatchEvent(new Event("abort"));
    await expect(committed).rejects.toThrow("disk full");
  });
});
