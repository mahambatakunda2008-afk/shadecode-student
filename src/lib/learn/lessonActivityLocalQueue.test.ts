import { afterEach, describe, expect, it, vi } from "vitest";

const { pendingOwners, lockOwners } = vi.hoisted(() => ({ pendingOwners: new Set<string>(), lockOwners: [] as string[] }));
vi.mock("@/lib/offline/accountWriteBarrier", () => ({
  isAccountErasurePending: (ownerId: string) => pendingOwners.has(ownerId),
  withAccountDataWriteLock: async (ownerId: string, operation: () => Promise<unknown>) => {
    lockOwners.push(ownerId);
    return operation();
  },
}));

import {
  clearLessonActivityQueuesForOwner,
  enqueueLessonActivityEvent,
  flushLessonActivityQueue,
  readLessonActivityQueue,
} from "./lessonActivityLocalQueue";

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

describe("owner-scoped lesson activity queue", () => {
  it("serializes enqueue under the exact account lock and keeps lesson-specific keys", async () => {
    vi.stubGlobal("localStorage", storage);
    await enqueueLessonActivityEvent("user-a", "lesson-1", {
      clientEventId: "event-1",
      type: "section_view",
      sectionId: "section-1",
      occurredAt: "2026-12-22T08:00:00.000Z",
    });

    expect(lockOwners).toContain("user-a");
    expect(values.get("shadecode:lesson-activity:v1:user-a:lesson-1")).toContain("event-1");
    expect(readLessonActivityQueue("user-a", "lesson-1")).toHaveLength(1);
  });

  it("does not overwrite malformed queue data during enqueue", async () => {
    vi.stubGlobal("localStorage", storage);
    values.set("shadecode:lesson-activity:v1:user-a:lesson-1", "{not-json");

    await expect(enqueueLessonActivityEvent("user-a", "lesson-1", {
      clientEventId: "event-2",
      type: "section_view",
      sectionId: "section-2",
      occurredAt: "2026-12-22T08:00:00.000Z",
    })).rejects.toThrow();

    expect(values.get("shadecode:lesson-activity:v1:user-a:lesson-1")).toBe("{not-json");
  });

  it("holds the account lock across delivery and removes only acknowledged events", async () => {
    vi.stubGlobal("localStorage", storage);
    values.set("shadecode:lesson-activity:v1:user-a:lesson-1", JSON.stringify([
      { clientEventId: "sent", type: "section_view", sectionId: "s1", occurredAt: "2026-12-22T08:00:00.000Z" },
      { clientEventId: "retry", type: "reading_time", durationSeconds: 12, occurredAt: "2026-12-22T08:00:00.000Z" },
    ]));
    await flushLessonActivityQueue("user-a", "lesson-1", async (events) => {
      expect(lockOwners).toContain("user-a");
      expect(events).toHaveLength(2);
      return ["sent"];
    });

    expect(readLessonActivityQueue("user-a", "lesson-1").map((event) => event.clientEventId)).toEqual(["retry"]);
  });

  it("clears only the exact owner's lesson queues while the erasure marker is active", () => {
    vi.stubGlobal("localStorage", storage);
    pendingOwners.add("user-a");
    values.set("shadecode:lesson-activity:v1:user-a:lesson-1", "[]");
    values.set("shadecode:lesson-activity:v1:user-a:lesson-2", "[]");
    values.set("shadecode:lesson-activity:v1:user-ab:lesson-1", "[]");

    expect(clearLessonActivityQueuesForOwner("user-a")).toBe(2);
    expect(values.has("shadecode:lesson-activity:v1:user-a:lesson-1")).toBe(false);
    expect(values.has("shadecode:lesson-activity:v1:user-a:lesson-2")).toBe(false);
    expect(values.has("shadecode:lesson-activity:v1:user-ab:lesson-1")).toBe(true);
  });

  it("blocks owner queue reads while erasure is pending", () => {
    vi.stubGlobal("localStorage", storage);
    pendingOwners.add("user-a");
    values.set("shadecode:lesson-activity:v1:user-a:lesson-1", "[]");

    expect(readLessonActivityQueue("user-a", "lesson-1")).toEqual([]);
  });
});
