import { describe, expect, it } from "vitest";
import { buildLearnerBrainContext, inferLearningOutcome, normalizeLearnerTopic } from "./learnerBrain";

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

});