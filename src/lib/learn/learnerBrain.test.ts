import { describe, expect, it } from "vitest";
import { buildLearnerBrainContext, chooseLearningDirective, inferLearningOutcome, normalizeLearnerTopic, summarizeCheckpointTrend, summarizeRepeatedWrongChoices } from "./learnerBrain";

describe("learner brain memory", () => {
  it("normalizes topic keys across case and punctuation", () => {
    expect(normalizeLearnerTopic("Physics", "Waves: Phase Difference!"))
      .toBe(normalizeLearnerTopic(" physics ", "waves phase difference"));
  });

  it("keeps subject identity in topic keys", () => {
    expect(normalizeLearnerTopic("Physics", "Waves"))
      .not.toBe(normalizeLearnerTopic("Mathematics", "Waves"));
  });

  it("classifies learning signals without claiming mastery from a request", () => {
    expect(inferLearningOutcome(0.2)).toBe("needs_support");
    expect(inferLearningOutcome(0.65)).toBe("developing");
    expect(inferLearningOutcome(0.95)).toBe("strong");
    expect(inferLearningOutcome(Number.NaN)).toBe("needs_support");
  });
  it("uses verified quiz outcomes as provisional evidence, not mastery claims", async () => {
    const rows = [
      {
        subject: "Physics",
        topic: "Waves",
        event_type: "checkpoint_answered",
        outcome: "needs_support",
        difficulty: "medium",
        metadata: { score: 40, evidenceScope: "single_quiz" },
      },
      {
        subject: "Physics",
        topic: "Waves",
        event_type: "request",
        outcome: "started",
        difficulty: "medium",
        metadata: {},
      },
    ];
    const query: any = {
      select: () => query,
      eq: () => query,
      order: () => query,
      limit: async () => ({ data: rows, error: null }),
    };
    const supabase = { from: () => query } as any;
    const context = await buildLearnerBrainContext(supabase, "learner-1", "Physics", "Waves");

    expect(context).toContain("Recent demonstrated quiz evidence");
    expect(context).toContain("score 40%");
    expect(context).toContain("not proof of lasting mastery");
    expect(context).toContain("revisit weak evidence");
  });

  it("keeps baseline snapshots distinct from repeated quiz evidence", async () => {
    const rows = [{ subject: "Physics", topic: "Waves", event_type: "baseline_topic_snapshot", outcome: "baseline_snapshot:40%", difficulty: "medium", metadata: { score: 40, evidenceScope: "bounded_baseline_snapshot" } }];
    const query: any = { select: () => query, eq: () => query, order: () => query, limit: async () => ({ data: rows, error: null }) };
    const context = await buildLearnerBrainContext({ from: () => query } as any, "learner-1", "Physics", "Waves");
    expect(context).toContain("Baseline topic snapshot: 40%");
    expect(context).toContain("not a trend or proof of mastery");
    expect(context).not.toContain("Longitudinal quiz signal");
    expect(context).toContain("Deterministic next teaching action: collect_evidence");
  });

  it("does not invent demonstrated understanding when only requests exist", async () => {
    const rows = [{
      subject: "Mathematics",
      topic: "Differentiation",
      event_type: "request",
      outcome: "started",
      difficulty: "medium",
      metadata: {},
    }];
    const query: any = {
      select: () => query,
      eq: () => query,
      order: () => query,
      limit: async () => ({ data: rows, error: null }),
    };
    const supabase = { from: () => query } as any;
    const context = await buildLearnerBrainContext(supabase, "learner-1", "Mathematics", "Differentiation");

    expect(context).not.toContain("Recent demonstrated quiz evidence");
    expect(context).toContain("never infer mastery from requests or lesson opens");
  });

  it("detects improvement across distinct verified attempts", () => {
    const rows = [30, 40, 55, 70].map((score, index) => ({
      metadata: { attemptId: `attempt-${index}`, score },
      created_at: `2026-11-${String(10 + index).padStart(2, "0")}T10:00:00Z`,
    }));
    expect(summarizeCheckpointTrend(rows)).toMatchObject({ trend: "improving", attempts: 4, change: 20 });
  });

  it("detects repeated low performance without diagnosing a specific misconception", () => {
    const rows = [35, 40, 45].map((score, index) => ({
      metadata: { attemptId: `weak-${index}`, score },
      created_at: `2026-11-${10 + index}T10:00:00Z`,
    }));
    expect(summarizeCheckpointTrend(rows).trend).toBe("persistent_support_needed");
  });

  it("requires three distinct attempts and ignores duplicate or invalid evidence", () => {
    const rows = [
      { metadata: { attemptId: "same", score: 90 }, created_at: "2026-11-10T10:00:00Z" },
      { metadata: { attemptId: "same", score: 20 }, created_at: "2026-11-11T10:00:00Z" },
      { metadata: { attemptId: "bad", score: 140 }, created_at: "2026-11-12T10:00:00Z" },
    ];
    expect(summarizeCheckpointTrend(rows)).toMatchObject({ trend: "insufficient", attempts: 1 });
  });

  it("recognizes consistent strong quiz performance as provisional", () => {
    const rows = [82, 88, 90].map((score, index) => ({
      metadata: { attemptId: `strong-${index}`, score },
      created_at: `2026-11-${10 + index}T10:00:00Z`,
    }));
    expect(summarizeCheckpointTrend(rows).trend).toBe("consistently_strong");
  });

  it("flags repeated distractor selections without naming a misconception", () => {
    const rows = [
      { metadata: { attemptId: "a1", wrongChoices: [{ question: "Which operation shifts the binary value?", selectedOption: "Multiply by two" }] } },
      { metadata: { attemptId: "a2", wrongChoices: [{ question: "What happens when a binary number shifts left?", selectedOption: "Multiply by two" }] } },
    ];
    expect(summarizeRepeatedWrongChoices(rows)).toEqual([
      { option: "Multiply by two", attempts: 2, examples: ["Which operation shifts the binary value?", "What happens when a binary number shifts left?"] },
    ]);
  });

  it("does not flag a distractor repeated within one attempt or on one question", () => {
    const rows = [
      { metadata: { attemptId: "a1", wrongChoices: [{ question: "Which operation shifts the binary value?", selectedOption: "Multiply by two" }] } },
      { metadata: { attemptId: "a1", wrongChoices: [{ question: "What happens when a binary number shifts left?", selectedOption: "Multiply by two" }] } },
    ];
    expect(summarizeRepeatedWrongChoices(rows)).toEqual([]);
  });

});