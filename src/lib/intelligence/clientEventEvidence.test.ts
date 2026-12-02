import { describe, expect, it } from "vitest";
import { isServerOwnedLearningEventSource, sanitizeClientLearningEvidenceMetadata } from "./clientEventEvidence";

describe("client learning event evidence boundary", () => {
  it("removes browser-supplied correctness, scores and trust claims", () => {
    const safe = sanitizeClientLearningEvidenceMetadata({
      correct: true,
      evidenceScore: 100,
      percentage: 100,
      score: 10,
      maxScore: 10,
      confidence: 1,
      responseSeconds: 12,
      difficulty: 2,
      verified: true,
      serverVerified: true,
      teacherReviewed: true,
      reviewerId: "claimed-reviewer",
      evidenceClass: "teacher-reviewed",
      markingAuthority: "official",
      markingMethod: "exact",
      answerKeyVersion: "v9",
      questionSetHash: "forged-hash",
      marksAwarded: 10,
      topicLabel: "Kinematics",
      attemptId: "attempt-123",
      aggregateOnly: true,
    });

    expect(safe).toEqual({
      topicLabel: "Kinematics",
      attemptId: "attempt-123",
      aggregateOnly: true,
    });
  });

  it("preserves safe activity metadata and leaves absent metadata absent", () => {
    expect(sanitizeClientLearningEvidenceMetadata({
      action: "opened",
      questionCount: 5,
      offline: false,
    })).toEqual({
      action: "opened",
      questionCount: 5,
      offline: false,
    });
    expect(sanitizeClientLearningEvidenceMetadata(undefined)).toBeUndefined();
  });
});


describe("server-owned learning event source boundary", () => {
  it("reserves lesson quiz provenance for the database grading transaction", () => {
    expect(isServerOwnedLearningEventSource("lesson_quiz")).toBe(true);
    expect(isServerOwnedLearningEventSource("LESSON_QUIZ")).toBe(true);
  });

  it("does not reserve ordinary client telemetry sources", () => {
    expect(isServerOwnedLearningEventSource("cortex-verify")).toBe(false);
    expect(isServerOwnedLearningEventSource("exam-sim")).toBe(false);
    expect(isServerOwnedLearningEventSource("unknown")).toBe(false);
  });
});
