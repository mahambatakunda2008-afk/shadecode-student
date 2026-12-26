import { describe, expect, it, vi } from "vitest";
import { localFirstStore } from "@/lib/local-first/store";
import { clearLocalStudyPlan } from "./study-plan";
import type { StudyPlan } from "@/lib/studyPlan/types";
import { completedStudyPlanSessions, isStudyPlanOwnedBy, mergeStudyPlanProgress, mergeStudyPlanProgressSnapshots, studyPlanProgressRecordId, studyPlanRecordId } from "./study-plan";

const plan = (userId: string): StudyPlan => ({
  id: "plan-1",
  userId,
  goals: { targetGrade: "A", examDate: "2027-06-01", availableHoursPerWeek: 10, subjects: ["Mathematics"] },
  startDate: "2026-11-25",
  endDate: "2027-06-01",
  weeklySchedules: [],
  revisionBlocks: [],
  catchUpRecommendations: [],
  createdAt: "2026-11-25T00:00:00.000Z",
  updatedAt: "2026-11-25T00:00:00.000Z",
  isActive: true,
});

describe("local study plan cache contract", () => {
  it("uses an account-specific record identity", () => {
    expect(studyPlanRecordId("user-a")).not.toBe(studyPlanRecordId("user-b"));
  });

  it("accepts only plans owned by the active account", () => {
    expect(isStudyPlanOwnedBy(plan("user-a"), "user-a")).toBe(true);
    expect(isStudyPlanOwnedBy(plan("user-a"), "user-b")).toBe(false);
    expect(isStudyPlanOwnedBy(null, "user-a")).toBe(false);
  });

  it("tombstones the active account's stale plan in the local-first store", async () => {
    const id = studyPlanRecordId("user-a");
    const existing = {
      id,
      entity: "study_state" as const,
      entityId: id,
      userId: "user-a",
      payload: { plan: plan("user-a"), updatedAt: "2026-11-25T00:00:00.000Z" },
      updatedAt: 100,
      deviceId: "server",
      version: 1,
      syncVersion: 0,
    };
    const get = vi.spyOn(localFirstStore, "get").mockResolvedValue(existing);
    const hydrate = vi.spyOn(localFirstStore, "hydrate").mockResolvedValue();
    try {
      await clearLocalStudyPlan("user-a");
      expect(hydrate).toHaveBeenCalledWith(expect.objectContaining({
        id,
        userId: "user-a",
        version: 2,
        deletedAt: expect.any(Number),
      }));
    } finally {
      get.mockRestore();
      hydrate.mockRestore();
    }
  });
});


describe("local study plan progress contract", () => {
  it("scopes progress records to both learner and plan", () => {
    expect(studyPlanProgressRecordId("user-a", "plan-1")).not.toBe(studyPlanProgressRecordId("user-b", "plan-1"));
    expect(studyPlanProgressRecordId("user-a", "plan-1")).not.toBe(studyPlanProgressRecordId("user-a", "plan-2"));
  });

  it("merges concurrent completions without losing either session", () => {
    const first = mergeStudyPlanProgress(null, "plan-1", "session-1", "2026-11-26T10:00:00.000Z", 38);
    const second = mergeStudyPlanProgress(first, "plan-1", "session-2", "2026-11-27T10:00:00.000Z", 29);
    expect(second.completedSessionIds).toEqual(["session-1", "session-2"]);
    expect(second.actualDurationMinutesBySession).toEqual({ "session-1": 38, "session-2": 29 });
    expect(second.completedAtBySession).toEqual({
      "session-1": "2026-11-26T10:00:00.000Z",
      "session-2": "2026-11-27T10:00:00.000Z",
    });
  });

  it("merges server and device progress without dropping completed sessions", () => {
    const local = mergeStudyPlanProgress(null, "plan-1", "session-local", "2026-11-26T10:00:00.000Z", 38);
    const remote = mergeStudyPlanProgress(null, "plan-1", "session-remote", "2026-11-27T10:00:00.000Z", 29);
    const merged = mergeStudyPlanProgressSnapshots(local, remote, "plan-1");
    expect(merged.completedSessionIds.sort()).toEqual(["session-local", "session-remote"]);
    expect(merged.actualDurationMinutesBySession).toEqual({ "session-remote": 29, "session-local": 38 });
    expect(merged.completedAtBySession).toEqual({
      "session-remote": "2026-11-27T10:00:00.000Z",
      "session-local": "2026-11-26T10:00:00.000Z",
    });
  });

  it("does not rewrite an existing completion timestamp when a session is completed again", () => {
    const first = mergeStudyPlanProgress(null, "plan-1", "session-1", "2026-11-26T10:00:00.000Z");
    const repeated = mergeStudyPlanProgress(first, "plan-1", "session-1", "2026-11-28T10:00:00.000Z");
    expect(repeated.completedSessionIds).toEqual(["session-1"]);
    expect(repeated.completedAtBySession?.["session-1"]).toBe("2026-11-26T10:00:00.000Z");
  });

  it("restores only completed sessions belonging to the current plan", () => {
    const scheduled = {
      ...plan("user-a"),
      weeklySchedules: [{
        weekNumber: 1,
        startDate: "2026-11-25",
        endDate: "2026-12-01",
        sessions: [
          { id: "session-1", date: "2026-11-26", subject: "Mathematics", topic: "Algebra", durationMinutes: 45, type: "practice" as const, completed: false },
          { id: "session-2", date: "2026-11-27", subject: "Physics", topic: "Forces", durationMinutes: 30, type: "learn" as const, completed: false },
        ],
        totalPlannedMinutes: 75,
        totalCompletedMinutes: 0,
        progress: 0,
      }],
    };
    const restored = completedStudyPlanSessions(scheduled, {
      planId: "plan-1",
      completedSessionIds: ["session-1", "not-in-this-plan"],
      actualDurationMinutesBySession: { "session-1": 38 },
      completedAtBySession: { "session-1": "2026-11-26T10:00:00.000Z" },
      updatedAt: "2026-11-26T10:00:00.000Z",
    });
    expect(restored).toHaveLength(1);
    expect(restored[0]).toMatchObject({ id: "session-1", completed: true, actualDurationMinutes: 38, completedAt: "2026-11-26T10:00:00.000Z" });
    expect(completedStudyPlanSessions(scheduled, {
      planId: "different-plan",
      completedSessionIds: ["session-1"],
      actualDurationMinutesBySession: {},
      completedAtBySession: {},
      updatedAt: "2026-11-26T10:00:00.000Z",
    })).toEqual([]);
  });
});
