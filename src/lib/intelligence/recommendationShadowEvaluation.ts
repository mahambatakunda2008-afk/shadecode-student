import type { LearningSignalReport } from "./vendor/shadecode-learning-signal-engine.mjs";

export type ExistingRecommendation = {
  id?: string;
  type?: string;
  title?: string;
  reason?: string;
  priority?: string;
};

export type ShadowCandidate = {
  skillId: string;
  skillLabel: string;
  action: string;
  reason: string;
  priority: number;
};

export type RecommendationShadowEvaluation = {
  mode: "shadow-only";
  existingCount: number;
  cortexCount: number;
  matched: Array<{ existingTitle: string; skillId: string; skillLabel: string }>;
  existingOnly: string[];
  cortexOnly: ShadowCandidate[];
  overlapRatio: number | null;
  limitations: string[];
};

function normalize(value: string): string {
  return value.trim().toLocaleLowerCase().replace(/[^\\p{L}\\p{N}]+/gu, " ").trim();
}

/**
 * Compare two recommendation streams without selecting, persisting, or
 * assigning either stream. Matching is deliberately conservative: exact
 * normalized topic/skill identity only, never fuzzy semantic inference.
 */
export function evaluateRecommendationShadow(
  existing: readonly ExistingRecommendation[],
  cortex: LearningSignalReport,
): RecommendationShadowEvaluation {
  const candidates: ShadowCandidate[] = cortex.skills.map((skill) => ({
    skillId: skill.skillId,
    skillLabel: skill.skillLabel,
    action: skill.recommendation.action,
    reason: skill.recommendation.reason,
    priority: skill.priority,
  }));

  const unmatchedCortex = new Map(candidates.map((candidate) => [normalize(candidate.skillId), candidate]));
  const matched: RecommendationShadowEvaluation["matched"] = [];
  const existingOnly: string[] = [];

  for (const recommendation of existing) {
    const title = typeof recommendation.title === "string" ? recommendation.title.trim() : "";
    const key = normalize(title);
    const candidate = key ? unmatchedCortex.get(key) : undefined;
    if (candidate) {
      matched.push({ existingTitle: title, skillId: candidate.skillId, skillLabel: candidate.skillLabel });
      unmatchedCortex.delete(key);
    } else if (title) {
      existingOnly.push(title);
    }
  }

  const denominator = Math.max(existing.length, candidates.length);
  return {
    mode: "shadow-only",
    existingCount: existing.length,
    cortexCount: candidates.length,
    matched,
    existingOnly,
    cortexOnly: [...unmatchedCortex.values()],
    overlapRatio: denominator === 0 ? null : matched.length / denominator,
    limitations: [
      "Only exact normalized title-to-skill-ID matches count as overlap; semantically related wording may be reported as disagreement.",
      "Different recommendation types and priorities are not directly comparable.",
      "This evaluation does not establish which recommendation is better or whether either improves learning.",
      "No recommendations are selected, persisted, assigned, or used to change official mastery.",
    ],
  };
}
