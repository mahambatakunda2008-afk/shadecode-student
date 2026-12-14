import { describe, expect, it } from "vitest";
import {
  createVirtualLabAttempt,
  isValidVirtualLabAttempt,
  transitionVirtualLabAttempt,
  validateVirtualLabAttempt,
} from "./attempts";

const base = () => createVirtualLabAttempt({
  id: "attempt-1",
  ownerId: "student-1",
  activityId: "biology-microscopy",
  activityVersion: 3,
  mode: "guided",
  now: "2026-11-29T10:00:00.000Z",
});

describe("Virtual Lab attempts", () => {
  it("creates a valid attempt pinned to the activity version", () => {
    const attempt = base();
    expect(isValidVirtualLabAttempt(attempt)).toBe(true);
    expect(attempt.activityVersion).toBe(3);
    expect(attempt.revision).toBe(1);
  });

  it("supports pause and resume without changing activity identity", () => {
    const paused = transitionVirtualLabAttempt(base(), "paused", "2026-11-29T10:01:00.000Z");
    const resumed = transitionVirtualLabAttempt(paused, "in_progress", "2026-11-29T10:02:00.000Z");
    expect(resumed.status).toBe("in_progress");
    expect(resumed.revision).toBe(3);
    expect(resumed.activityVersion).toBe(3);
  });

  it("requires submission timestamp and review record for terminal states", () => {
    const attempt = base();
    expect(validateVirtualLabAttempt({ ...attempt, status: "submitted" }).some(issue => issue.path === "submittedAt")).toBe(true);
    expect(validateVirtualLabAttempt({ ...attempt, status: "reviewed" }).some(issue => issue.path === "review")).toBe(true);
  });

  it("requires an explicit teacher review before marking work reviewed", () => {
    const submitted = transitionVirtualLabAttempt(base(), "submitted", "2026-11-29T10:03:00.000Z");
    expect(() => transitionVirtualLabAttempt(submitted, "reviewed")).toThrow(/review record is required/i);
    const reviewed = transitionVirtualLabAttempt(submitted, "reviewed", "2026-11-29T10:04:00.000Z", {
      reviewerId: "teacher-1",
      reviewedAt: "2026-11-29T10:04:00.000Z",
      outcome: "needs_revision",
      feedback: "Repeat the measurements and explain the control variables.",
    });
    expect(reviewed.status).toBe("reviewed");
    expect(reviewed.review?.reviewerId).toBe("teacher-1");
  });

  it("rejects illegal state transitions", () => {
    const submitted = transitionVirtualLabAttempt(base(), "submitted", "2026-11-29T10:03:00.000Z");
    expect(() => transitionVirtualLabAttempt(submitted, "in_progress")).toThrow(/Invalid Virtual Lab attempt transition/);
  });

  it("rejects duplicate evidence ids and malformed evidence provenance", () => {
    const attempt = base();
    const evidence = {
      id: "obs-1",
      kind: "observation",
      evidenceType: "simulated_activity",
      createdAt: "2026-11-29T10:00:00.000Z",
      updatedAt: "2026-11-29T10:00:00.000Z",
      payload: { note: "Leaf cells visible" },
    };
    const invalid = { ...attempt, evidence: [evidence, evidence] };
    expect(validateVirtualLabAttempt(invalid).some(issue => issue.path === "evidence[1].id")).toBe(true);
  });

  it("accepts learner-recorded measurements as distinct from simulated evidence", () => {
    const attempt = base();
    const evidence = {
      id: "measurements-1", kind: "data_table", evidenceType: "learner_recorded_measurement",
      createdAt: "2026-11-29T10:00:00.000Z", updatedAt: "2026-11-29T10:00:00.000Z",
      payload: { concentrationMolDm3: 0.2, percentageChange: 5 },
    };
    expect(validateVirtualLabAttempt({ ...attempt, evidence: [evidence] })).toEqual([]);
  });

  it("keeps student ownership explicit", () => {
    expect(validateVirtualLabAttempt({ ...base(), ownerId: "" }).some(issue => issue.path === "ownerId")).toBe(true);
  });
});
