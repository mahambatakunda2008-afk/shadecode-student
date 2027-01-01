import { describe, expect, it } from "vitest";
import { analyseVerifiedLearningEvents } from "./cortexLearningSignals";
import type { LearningEvent } from "./learningEvents";

function event(
  eventId: string,
  metadata: LearningEvent["metadata"] = {},
  overrides: Partial<LearningEvent> = {},
): LearningEvent {
  return {
    eventId,
    userId: "learner-a",
    kind: "question_attempted",
    occurredAt: "2026-12-31T08:00:00.000Z",
    source: "lesson_quiz",
    sourceEventId: eventId,
    subjectId: "physics",
    topicId: "waves",
    metadata: { correct: true, ...metadata },
    ...overrides,
  };
}

describe("Cortex Learning Signal consumer", () => {
  it("uses only observations accepted by the existing trusted observation adapter", () => {
    const report = analyseVerifiedLearningEvents([
      event("verified-1", { correct: true, evidenceScore: 75, confidence: 80, responseSeconds: 42 }),
      event("aggregate", { correct: true, aggregateOnly: true }),
      event("self", { correct: true, selfAssessment: true }),
      event("unscored", { correct: null, confidence: 90, responseSeconds: 10 }),
      event("no-topic", { correct: true }, { topicId: undefined }),
    ], "2026-12-31T09:00:00.000Z");

    expect(report.totalAttempts).toBe(1);
    expect(report.skills[0]).toMatchObject({
      skillId: "waves",
      masteryEstimate: expect.any(Number),
      medianDurationSeconds: 42,
    });
  });

  it("prefers a bounded canonical curriculum topic key over the display topic ID", () => {
    const report = analyseVerifiedLearningEvents([
      event("canonical-topic", {}, { curriculumTopicKey: "cambridge.physics.as.waves" }),
    ], "2026-12-31T09:00:00.000Z");

    expect(report.skills).toHaveLength(1);
    expect(report.skills[0]).toMatchObject({
      skillId: "cambridge.physics.as.waves",
      skillLabel: "waves",
    });
  });

  it("falls back to the legacy topic ID when the curriculum key is absent or invalid", () => {
    const report = analyseVerifiedLearningEvents([
      event("legacy", {}, { curriculumTopicKey: "x".repeat(81) }),
    ], "2026-12-31T09:00:00.000Z");

    expect(report.skills[0].skillId).toBe("waves");
  });

  it("converts Student percentage evidence and confidence to the portable 0..1 contract", () => {
    const report = analyseVerifiedLearningEvents([
      event("scored", { correct: true, evidenceScore: 75, confidence: 80 }),
    ], "2026-12-31T09:00:00.000Z");
    expect(report.skills[0].masteryEstimate).toBeGreaterThan(0.5);
    expect(report.skills[0].confidenceCalibrationGap).toBeNull();
  });

  it("deduplicates replayed canonical event IDs", () => {
    const repeated = event("same-event", { correct: true });
    const report = analyseVerifiedLearningEvents([repeated, repeated], "2026-12-31T09:00:00.000Z");
    expect(report.totalAttempts).toBe(1);
  });

  it("does not combine different learner identities", () => {
    expect(() => analyseVerifiedLearningEvents([
      event("a"),
      event("b", {}, { userId: "learner-b" }),
    ])).toThrow(/different learners/);
  });

  it("does not mutate canonical event inputs", () => {
    const input = [event("immutable", { correct: false, evidenceScore: 20 })];
    const before = structuredClone(input);
    analyseVerifiedLearningEvents(input, "2026-12-31T09:00:00.000Z");
    expect(input).toEqual(before);
  });

  it("returns an empty report when no trusted scored observations exist", () => {
    const report = analyseVerifiedLearningEvents([
      event("view", { sectionId: "section-1" }, { kind: "lesson_section_viewed" }),
    ], "2026-12-31T09:00:00.000Z");
    expect(report.totalAttempts).toBe(0);
    expect(report.skills).toEqual([]);
  });
});
