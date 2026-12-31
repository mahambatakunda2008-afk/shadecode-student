import { describe, expect, it } from "vitest";
import { readOwnCanonicalLearningEvents } from "./canonicalLearningEventReader";

const valid = {
  data: {
    eventId: "event-1",
    userId: "learner-a",
    kind: "question_attempted",
    occurredAt: "2026-12-31T08:00:00.000Z",
    source: "lesson_quiz",
    sourceEventId: "attempt-1",
    topicId: "waves",
    metadata: { correct: true, evidenceScore: 75 },
  },
};

describe("readOwnCanonicalLearningEvents", () => {
  it("accepts well-formed rows owned by the authenticated learner", () => {
    expect(readOwnCanonicalLearningEvents([valid], "learner-a")).toHaveLength(1);
  });

  it("rejects rows belonging to another learner", () => {
    expect(readOwnCanonicalLearningEvents([valid], "learner-b")).toEqual([]);
  });

  it("rejects malformed dates, unsupported kinds and non-primitive metadata", () => {
    expect(readOwnCanonicalLearningEvents([
      { data: { ...valid.data, occurredAt: "not-a-date" } },
      { data: { ...valid.data, kind: "made_up_event" } },
      { data: { ...valid.data, metadata: { correct: { nested: true } } } },
    ], "learner-a")).toEqual([]);
  });

  it("does not accept malformed rows or an empty authenticated identity", () => {
    expect(readOwnCanonicalLearningEvents([null, {}, { data: null }], "learner-a")).toEqual([]);
    expect(readOwnCanonicalLearningEvents([valid], "")).toEqual([]);
  });
});
