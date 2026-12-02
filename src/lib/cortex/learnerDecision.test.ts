import { describe, expect, it } from "vitest";
import type { StudentTopicEvidence } from "./student-context";
import { buildEvidenceBasedNextMove } from "./learnerDecision";

function topic(overrides: Partial<StudentTopicEvidence> = {}): StudentTopicEvidence {
  return {
    topicId: "Algebra",
    subjectKey: "Mathematics",
    syllabusId: "9709",
    curriculumTopicKey: null,
    masteryScore: 35,
    attempts: 3,
    retention: 30,
    confidence: 65,
    stability: 45,
    errorRate: 60,
    uncertainty: 35,
    recentImprovement: -8,
    lastObservedAt: "2026-11-30T10:00:00.000Z",
    evidenceState: "available",
    learnerState: {
      mastery: "struggling",
      trajectory: "declining",
      evidenceStrength: "moderate",
      evidenceCount: 3,
      confidence: 65,
      rationale: ["Repeated evidence shows difficulty."],
    },
    source: "topic_mastery",
    ...overrides,
  };
}

describe("Cortex evidence-based next move", () => {
  it("selects a low-mastery topic using recorded learning state", () => {
    const result = buildEvidenceBasedNextMove([
      topic(),
      topic({
        topicId: "Differentiation",
        masteryScore: 88,
        attempts: 5,
        retention: 90,
        errorRate: 10,
        uncertainty: 15,
        recentImprovement: 7,
      }),
    ]);

    expect(result).toContain("Algebra");
    expect(result).toContain("3 recorded attempt(s)");
    expect(result).toContain("35%");
  });

  it("does not turn placeholder or unscored rows into recommendations", () => {
    expect(buildEvidenceBasedNextMove([
      topic({ evidenceState: "insufficient_evidence", attempts: 0, masteryScore: null }),
      topic({ masteryScore: null }),
    ])).toBeUndefined();
  });

  it("returns no recommendation when no scored topic evidence exists", () => {
    expect(buildEvidenceBasedNextMove([])).toBeUndefined();
  });
});
