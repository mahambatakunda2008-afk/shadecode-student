import { describe, expect, it } from "vitest";
import type { Recommendation } from "@/lib/student-intelligence/types";
import { analyseLearningSignals } from "./vendor/shadecode-learning-signal-engine.mjs";
import { evaluateRecommendationShadow } from "./recommendationShadowEvaluation";

function report(skillIds: string[]) {
  return analyseLearningSignals({
    attempts: skillIds.map((skillId, index) => ({
      skillId,
      skillLabel: skillId,
      correct: index % 2 === 0,
      attemptedAt: "2026-12-31T00:00:00.000Z",
    })),
    now: "2026-12-31T00:00:00.000Z",
  });
}

function recommendation(title: string, type: Recommendation["type"] = "revision"): Recommendation {
  return {
    id: `rec-${title}`,
    type,
    priority: "medium",
    title,
    description: "Test recommendation",
    action: "Review",
    estimatedTime: 20,
    reason: "Test fixture",
    createdAt: "2026-12-31T00:00:00.000Z",
  };
}

describe("recommendation shadow evaluator", () => {
  it("compares only revision titles with exact normalized Cortex skill labels", () => {
    const result = evaluateRecommendationShadow(
      [recommendation("  Waves "), recommendation("Mechanics"), recommendation("Electricity", "practice")],
      report(["waves", "electricity"]),
    );
    expect(result.mode).toBe("shadow-only");
    expect(result.identityBasis).toBe("normalized-topic-label");
    expect(result.existingCount).toBe(2);
    expect(result.matched).toEqual([{ existingTitle: "Waves", skillId: "waves", skillLabel: "waves" }]);
    expect(result.existingOnly).toEqual(["Mechanics"]);
    expect(result.cortexOnly.map((item) => item.skillId)).toEqual(["electricity"]);
    expect(result.overlapRatio).toBe(0.5);
  });

  it("does not infer overlap from similar but non-identical wording", () => {
    const result = evaluateRecommendationShadow(
      [recommendation("Quadratic equations revision")],
      report(["quadratic-equations"]),
    );
    expect(result.matched).toEqual([]);
    expect(result.existingOnly).toEqual(["Quadratic equations revision"]);
    expect(result.cortexOnly).toHaveLength(1);
  });

  it("returns a null overlap ratio when both streams are empty", () => {
    expect(evaluateRecommendationShadow([], report([])).overlapRatio).toBeNull();
  });

  it("does not mutate either input stream", () => {
    const existing = [recommendation("waves")];
    const cortex = report(["waves"]);
    const beforeExisting = structuredClone(existing);
    const beforeCortex = structuredClone(cortex);
    evaluateRecommendationShadow(existing, cortex);
    expect(existing).toEqual(beforeExisting);
    expect(cortex).toEqual(beforeCortex);
  });

  it("documents the missing stable topic-key and shadow-only boundaries", () => {
    const result = evaluateRecommendationShadow([], report(["waves"]));
    expect(result.mode).toBe("shadow-only");
    expect(result.limitations.join(" ")).toMatch(/stable curriculum topic keys/i);
    expect(result.limitations.join(" ")).toMatch(/does not select, persist, assign/i);
  });
});
