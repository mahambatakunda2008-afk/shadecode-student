import { describe, expect, it } from "vitest";
import { evaluateRecommendationShadow } from "./recommendationShadowEvaluation";
import type { LearningSignalReport } from "./vendor/shadecode-learning-signal-engine.mjs";

function report(skills: LearningSignalReport["skills"]): LearningSignalReport {
  return {
    engine: "shadecode-learning-signal-engine",
    version: 1,
    generatedAt: "2026-12-31T00:00:00.000Z",
    totalAttempts: skills.reduce((sum, skill) => sum + skill.attempts, 0),
    skillCount: skills.length,
    skills,
    limitations: [],
  };
}

function skill(skillId: string): LearningSignalReport["skills"][number] {
  return {
    skillId,
    skillLabel: skillId,
    attempts: 3,
    masteryEstimate: 0.5,
    uncertainty80: [0.2, 0.8],
    evidenceLevel: "developing",
    observedAccuracy: 0.5,
    recentAccuracy: null,
    previousAccuracy: null,
    trend: "not-enough-history",
    confidenceCalibrationGap: null,
    medianDurationSeconds: null,
    nextReviewAt: "2027-01-01T00:00:00.000Z",
    recommendation: { action: "Practice", reason: "More evidence is needed." },
    priority: 2,
  };
}

describe("recommendation shadow evaluator", () => {
  it("matches only exact normalized title-to-skill identity", () => {
    const result = evaluateRecommendationShadow(
      [{ title: "  Waves " }, { title: "Mechanics" }],
      report([skill("waves"), skill("electricity")]),
    );
    expect(result.mode).toBe("shadow-only");
    expect(result.matched).toEqual([{ existingTitle: "Waves", skillId: "waves", skillLabel: "waves" }]);
    expect(result.existingOnly).toEqual(["Mechanics"]);
    expect(result.cortexOnly.map((item) => item.skillId)).toEqual(["electricity"]);
    expect(result.overlapRatio).toBe(0.5);
  });

  it("does not invent overlap from similar but non-identical wording", () => {
    const result = evaluateRecommendationShadow(
      [{ title: "Quadratic equations revision" }],
      report([skill("quadratic-equations")]),
    );
    expect(result.matched).toEqual([]);
    expect(result.existingOnly).toEqual(["Quadratic equations revision"]);
    expect(result.cortexOnly).toHaveLength(1);
  });

  it("returns a null overlap ratio when both streams are empty", () => {
    expect(evaluateRecommendationShadow([], report([])).overlapRatio).toBeNull();
  });

  it("does not mutate either input stream", () => {
    const existing = [{ title: "waves" }];
    const cortex = report([skill("waves")]);
    const beforeExisting = structuredClone(existing);
    const beforeCortex = structuredClone(cortex);
    evaluateRecommendationShadow(existing, cortex);
    expect(existing).toEqual(beforeExisting);
    expect(cortex).toEqual(beforeCortex);
  });

  it("documents that shadow output never assigns or persists work", () => {
    const result = evaluateRecommendationShadow([], report([skill("waves")]));
    expect(result.mode).toBe("shadow-only");
    expect(result.limitations.join(" ")).toMatch(/not selected, persisted, assigned/i);
  });
});
