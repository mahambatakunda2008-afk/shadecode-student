import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  upsert: vi.fn(),
  get: vi.fn(),
  list: vi.fn(),
}));

vi.mock("@/lib/local-first/store", () => ({
  localFirstStore: {
    upsert: mocks.upsert,
    get: mocks.get,
    list: mocks.list,
  },
}));

import {
  listVirtualLabAnalyses,
  listVirtualLabAttempts,
  saveVirtualLabAnalysis,
  saveVirtualLabAttempt,
  virtualLabAnalysisRecordId,
  virtualLabAttemptRecordId,
} from "./persistence";
import { createVirtualLabAttempt } from "./attempts";
import type { VirtualLabAnalysis } from "./analysis";

const attempt = createVirtualLabAttempt({
  id: "attempt-1",
  ownerId: "student-1",
  activityId: "biology-osmosis",
  activityVersion: 1,
  mode: "guided",
  now: "2026-11-29T10:00:00.000Z",
});

const analysis: VirtualLabAnalysis = {
  schemaVersion: 1,
  attemptId: attempt.id,
  activityId: attempt.activityId,
  activityVersion: attempt.activityVersion,
  analysedAt: "2026-11-29T10:05:00.000Z",
  overall: "incomplete",
  summary: "More evidence is required.",
  findings: [],
  nextSteps: ["Record the missing measurements."],
  limitations: ["AI-assisted review is not teacher verification."],
  provenance: "ai_assisted_not_teacher_verified",
};

describe("Virtual Lab local-first persistence", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.upsert.mockImplementation(async (input) => ({
      ...input,
      updatedAt: Date.now(),
      deviceId: "test-device",
      version: 1,
    }));
    mocks.list.mockResolvedValue([]);
  });

  it("uses stable, account-scoped attempt record identities", () => {
    expect(virtualLabAttemptRecordId("student-1", "attempt-1"))
      .toBe("virtual-lab-attempt:student-1:attempt-1");
    expect(virtualLabAttemptRecordId("student-2", "attempt-1"))
      .not.toBe(virtualLabAttemptRecordId("student-1", "attempt-1"));
  });

  it("rejects attempts owned by another account before writing", async () => {
    await expect(saveVirtualLabAttempt("student-2", attempt)).rejects.toThrow(/owner/i);
    expect(mocks.upsert).not.toHaveBeenCalled();
  });

  it("writes valid attempts through the shared local-first store", async () => {
    await saveVirtualLabAttempt("student-1", attempt);
    expect(mocks.upsert).toHaveBeenCalledWith(expect.objectContaining({
      id: "virtual-lab-attempt:student-1:attempt-1",
      entity: "virtual_lab_attempt",
      entityId: "attempt-1",
      userId: "student-1",
      payload: attempt,
    }));
  });

  it("stores Cortex analysis separately from original attempt evidence", async () => {
    await saveVirtualLabAnalysis("student-1", attempt, analysis);
    expect(mocks.upsert).toHaveBeenCalledWith(expect.objectContaining({
      entity: "virtual_lab_analysis",
      entityId: "attempt-1",
      userId: "student-1",
      payload: analysis,
    }));
  });

  it("rejects analysis for a different activity version", async () => {
    await expect(saveVirtualLabAnalysis("student-1", attempt, {
      ...analysis,
      activityVersion: 2,
    })).rejects.toThrow(/exact Virtual Lab attempt/i);
    expect(mocks.upsert).not.toHaveBeenCalled();
  });

  it("returns no records for an unauthenticated list request", async () => {
    await expect(listVirtualLabAttempts("")).resolves.toEqual([]);
    await expect(listVirtualLabAnalyses("student-1", "")).resolves.toEqual([]);
    expect(mocks.list).not.toHaveBeenCalled();
  });

  it("creates deterministic analysis record identities", () => {
    expect(virtualLabAnalysisRecordId("attempt-1", analysis.analysedAt))
      .toBe("virtual-lab-analysis:attempt-1:2026-11-29T10:05:00.000Z");
  });
});
