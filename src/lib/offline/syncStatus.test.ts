import { describe, expect, it } from "vitest";
import { combineOfflineSyncStatus, summarizePendingLessonFailures } from "./syncStatus";

describe("combined offline sync status", () => {
  it("counts pending and retry-needed lessons without counting local-only or synced content", () => {
    const lessons = [
      { id: "pending", title: "Waves", syncStatus: "pending" },
      { id: "retry", title: "Quadratics", syncStatus: "retry-needed", syncError: "Failed to fetch" },
      { id: "local", title: "Local notebook", syncStatus: "local-only" },
      { id: "synced", title: "Functions", syncStatus: "synced" },
    ] as const;
    expect(combineOfflineSyncStatus({ pending: 2, failed: 1 }, lessons)).toEqual({ pending: 4, failed: 2 });
  });

  it("shows safe, actionable summaries for lessons that need retry", () => {
    const failures = summarizePendingLessonFailures([
      { id: "retry", title: "Quadratics", syncStatus: "retry-needed", syncError: "Failed to fetch" },
      { id: "auth", title: "Waves", syncStatus: "retry-needed", syncError: "401 Unauthorized" },
      { id: "pending", title: "Algebra", syncStatus: "pending" },
    ]);
    expect(failures).toHaveLength(2);
    expect(failures[0]).toMatchObject({ key: "lesson-sync:retry", label: "Lesson: Quadratics", reason: "network" });
    expect(failures[0].message).toContain("safe on this device");
    expect(failures[1].reason).toBe("signed-out");
  });
});
