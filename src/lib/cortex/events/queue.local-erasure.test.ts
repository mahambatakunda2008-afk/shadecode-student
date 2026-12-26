import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { pendingOwners, lockOwners } = vi.hoisted(() => ({
  pendingOwners: new Set<string>(),
  lockOwners: [] as string[],
}));
vi.mock("@/lib/offline/accountWriteBarrier", () => ({
  isAccountErasurePending: (ownerId: string) => pendingOwners.has(ownerId),
  withAccountDataWriteLock: async (ownerId: string, operation: () => Promise<unknown>) => {
    lockOwners.push(ownerId);
    if (pendingOwners.has(ownerId)) throw new Error("Account erasure is pending");
    return operation();
  },
}));

import {
  clearCortexEventQueueForOwner,
  clearQueuedCortexEvents,
  enqueueCortexEvent,
  getQueuedCortexEvents,
} from "./queue";

const values = new Map<string, string>();
const storage = {
  getItem: (key: string) => values.get(key) ?? null,
  setItem: (key: string, value: string) => { values.set(key, value); },
};
const key = "shadecode:cortex:event-queue";
const event = (userId: string, id: string) => ({
  id,
  userId,
  type: "lesson_completed" as const,
  source: "lesson" as const,
  createdAt: "2026-12-22T08:00:00.000Z",
  data: { lessonId: "lesson-1" },
});

beforeEach(() => {
  vi.stubGlobal("navigator", { locks: { request: async (_name: string, operation: () => Promise<unknown>) => operation() } });
});

afterEach(() => {
  values.clear();
  lockOwners.length = 0;
  pendingOwners.clear();
  vi.unstubAllGlobals();
});

describe("Cortex event queue account isolation", () => {
  it("serializes enqueue with the exact account lock", async () => {
    vi.stubGlobal("window", { localStorage: storage, dispatchEvent: vi.fn() });
    vi.stubGlobal("CustomEvent", class { constructor(public type: string, public init: unknown) {} });

    enqueueCortexEvent(event("user-a", "event-a"));

    await vi.waitFor(() => expect(JSON.parse(values.get(key) || '{"events":[]}').events).toHaveLength(1));
    expect(lockOwners).toContain("user-a");
    expect(lockOwners).toContain("shadecode-cortex-event-queue");
    expect(getQueuedCortexEvents("user-a").map(item => item.id)).toEqual(["event-a"]);
  });

  it("fails closed without Web Locks rather than racing shared queue writes", async () => {
    vi.stubGlobal("window", { localStorage: storage, dispatchEvent: vi.fn() });
    vi.stubGlobal("navigator", {});
    vi.stubGlobal("CustomEvent", class { constructor(public type: string, public init: unknown) {} });

    await enqueueCortexEvent(event("user-a", "event-a"));
    values.set(key, JSON.stringify({ events: [event("user-a", "existing")] }));
    await clearQueuedCortexEvents("user-a", ["existing"]);

    expect(JSON.parse(values.get(key)!).events.map((item: { id: string }) => item.id)).toEqual(["existing"]);
  });

  it("does not write when account erasure is pending", async () => {
    vi.stubGlobal("window", { localStorage: storage, dispatchEvent: vi.fn() });
    vi.stubGlobal("CustomEvent", class { constructor(public type: string, public init: unknown) {} });
    pendingOwners.add("user-a");

    enqueueCortexEvent(event("user-a", "event-a"));
    await new Promise(resolve => setTimeout(resolve, 0));

    expect(values.has(key)).toBe(false);
  });

  it("clears only the selected owner while preserving other accounts under the shared queue lock", async () => {
    vi.stubGlobal("window", { localStorage: storage });
    pendingOwners.add("user-a");
    values.set(key, JSON.stringify({ events: [event("user-a", "a"), event("user-ab", "ab"), event("user-b", "b")] }));

    await expect(clearCortexEventQueueForOwner("user-a")).resolves.toBe(1);
    expect(lockOwners).toContain("shadecode-cortex-event-queue");
    expect(JSON.parse(values.get(key)!).events.map((item: { userId: string }) => item.userId)).toEqual(["user-ab", "user-b"]);
  });

  it("preserves malformed and unowned queue state instead of overwriting it", async () => {
    vi.stubGlobal("window", { localStorage: storage });
    pendingOwners.add("user-a");
    values.set(key, JSON.stringify({ events: [{ id: "legacy", type: "lesson_completed" }] }));

    await expect(clearCortexEventQueueForOwner("user-a")).rejects.toThrow("unowned or malformed");
    expect(values.get(key)).toContain("legacy");
  });

  it("preserves malformed legacy queue bytes on enqueue and acknowledgement", async () => {
    vi.stubGlobal("window", { localStorage: storage, dispatchEvent: vi.fn() });
    vi.stubGlobal("CustomEvent", class { constructor(public type: string, public init: unknown) {} });
    const malformed = "{not-json";
    values.set(key, malformed);

    await enqueueCortexEvent(event("user-a", "new-event"));
    await clearQueuedCortexEvents("user-a", ["legacy"]);

    expect(values.get(key)).toBe(malformed);
  });

  it("preserves an unrecognized queue root instead of treating it as empty", async () => {
    vi.stubGlobal("window", { localStorage: storage, dispatchEvent: vi.fn() });
    vi.stubGlobal("CustomEvent", class { constructor(public type: string, public init: unknown) {} });
    const unrecognized = JSON.stringify({ legacyEvents: [event("user-a", "legacy")] });
    values.set(key, unrecognized);

    await enqueueCortexEvent(event("user-a", "new-event"));
    await clearQueuedCortexEvents("user-a", ["legacy"]);

    expect(values.get(key)).toBe(unrecognized);
  });

  it("does not write when localStorage cannot read the existing queue", async () => {
    const setItem = vi.fn();
    vi.stubGlobal("window", {
      localStorage: {
        getItem: () => { throw new Error("storage read denied"); },
        setItem,
      },
      dispatchEvent: vi.fn(),
    });
    vi.stubGlobal("CustomEvent", class { constructor(public type: string, public init: unknown) {} });

    await enqueueCortexEvent(event("user-a", "new-event"));

    expect(setItem).not.toHaveBeenCalled();
  });

  it("blocks queue reads while erasure is pending", () => {
    vi.stubGlobal("window", { localStorage: storage });
    pendingOwners.add("user-a");
    values.set(key, JSON.stringify({ events: [event("user-a", "a"), event("user-b", "b")] }));

    expect(getQueuedCortexEvents("user-a")).toEqual([]);
    expect(getQueuedCortexEvents("user-b").map(item => item.id)).toEqual(["b"]);
  });

  it("serializes processed-event acknowledgement with the owner lock", async () => {
    vi.stubGlobal("window", { localStorage: storage });
    values.set(key, JSON.stringify({ events: [event("user-a", "a"), event("user-b", "b")] }));

    clearQueuedCortexEvents("user-a", ["a"]);
    await vi.waitFor(() => expect(JSON.parse(values.get(key)!).events).toHaveLength(1));
    expect(lockOwners).toContain("user-a");
    expect(lockOwners).toContain("shadecode-cortex-event-queue");
    expect(JSON.parse(values.get(key)!).events[0].userId).toBe("user-b");
  });
});
