import type { Recommendation } from "@/lib/student-intelligence/types";
import type { LearningSignalReport } from "./vendor/shadecode-learning-signal-engine.mjs";

export type ShadowCandidate = {
  skillId: string;
  skillLabel: string;
  action: string;
  reason: string;
  priority: number;
};

export type RecommendationShadowEvaluation = {
  mode: "shadow-only";
  identityBasis: "normalized-topic-label";
  existingCount: number;
  cortexCount: number;
  matched: Array<{ existingTitle: string; skillId: string; skillLabel: string }>;
  existingOnly: string[];
  cortexOnly: ShadowCandidate[];
  overlapRatio: number | null;
  limitations: string[];
};

function normalize(value: string): string {
  return value
    .normalize("NFKC")
    .toLocaleLowerCase("en")
    .replace(/[^\\p{L}\\p{N}]+/gu, " ")
    .replace(/\\s+/g, " ")
    .trim();
}

/**
 * Compare the existing Student revision recommendations with Cortex skill
 * review suggestions. Lesson, exam-practice and general study-action items
 * are intentionally excluded: they are different recommendation domains.
 *
 * The current Student recommendation contract exposes a topic label, not a
 * stable curriculum topic key. Therefore this adapter uses exact normalized
 * label identity only and reports that limitation instead of guessing.
 */
export function evaluateRecommendationShadow(
  existingRecommendations: readonly Recommendation[],
  cortex: LearningSignalReport,
): RecommendationShadowEvaluation {
  const existing = existingRecommendations.filter(
    (item) => item.type === "revision" && item.title.trim().length > 0,
  );
  const candidates: ShadowCandidate[] = cortex.skills.map((skill) => ({
    skillId: skill.skillId,
    skillLabel: skill.skillLabel,
    action: skill.recommendation.action,
    reason: skill.recommendation.reason,
    priority: skill.priority,
  }));

  const unmatchedCortex = new Map(candidates.map((candidate) => [normalize(candidate.skillLabel), candidate]));
  const matched: RecommendationShadowEvaluation["matched"] = [];
  const existingOnly: string[] = [];

  for (const recommendation of existing) {
    const title = recommendation.title.trim();
    const key = normalize(title);
    const candidate = key ? unmatchedCortex.get(key) : undefined;
    if (candidate) {
      matched.push({ existingTitle: title, skillId: candidate.skillId, skillLabel: candidate.skillLabel });
      unmatchedCortex.delete(key);
    } else {
      existingOnly.push(title);
    }
  }

  const denominator = Math.max(existing.length, candidates.length);
  return {
    mode: "shadow-only",
    identityBasis: "normalized-topic-label",
    existingCount: existing.length,
    cortexCount: candidates.length,
    matched,
    existingOnly,
    cortexOnly: [...unmatchedCortex.values()],
    overlapRatio: denominator === 0 ? null : matched.length / denominator,
    limitations: [
      "Only exact normalized revision-title to Cortex skill-label matches count; similar wording is not inferred.",
      "Student currently exposes display labels rather than stable curriculum topic keys, so label collisions remain possible.",
      "Lesson, exam-practice and general study-action recommendations are excluded because they are different domains.",
      "Overlap measures agreement, not recommendation quality or learning improvement.",
      "This is shadow-only: it does not select, persist, assign or alter recommendations, events or official mastery.",
    ],
  };
}
