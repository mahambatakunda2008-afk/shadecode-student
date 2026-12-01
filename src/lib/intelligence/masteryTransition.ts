/**
 * Shared mastery transition.
 *
 * This is the single score-transition rule used by both Cortex learning
 * observations and the production topic_mastery exam projection. Keeping the
 * transition pure makes offline replay deterministic and prevents separate
 * mastery algorithms from drifting apart.
 *
 * The weighting is a deliberately simple EMA heuristic, not a validated
 * psychometric model. Calibration can happen later without changing callers.
 */

export const MASTERY_HISTORY_WEIGHT = 0.7;
export const MASTERY_EVIDENCE_WEIGHT = 0.3;

export function clampMastery(value: number): number {
  return Math.max(0, Math.min(100, Number.isFinite(value) ? value : 0));
}

export function transitionMastery(
  previousMastery: number | null,
  evidenceScore: number,
): number {
  const evidence = clampMastery(evidenceScore);
  // Match the database projection's numeric round(..., 2) exactly so local
  // replay, server projection, and exam compatibility writes converge.
  if (previousMastery == null) return Math.round(evidence * 100) / 100;

  const previous = clampMastery(previousMastery);
  const blended = previous * MASTERY_HISTORY_WEIGHT + evidence * MASTERY_EVIDENCE_WEIGHT;
  return Math.round((blended + Number.EPSILON) * 100) / 100;
}

export function observationScore(correct: boolean): number {
  return correct ? 100 : 0;
}
