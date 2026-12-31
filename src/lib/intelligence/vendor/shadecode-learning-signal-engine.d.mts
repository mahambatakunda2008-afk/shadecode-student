export interface LearningSignalAttempt {
  skillId: string;
  skillLabel: string;
  correct: boolean;
  evidenceScore?: number;
  hintsUsed?: number;
  durationSeconds?: number;
  confidence?: number;
  attemptedAt?: string;
}
export interface LearningSignalSkill {
  skillId: string;
  skillLabel: string;
  attempts: number;
  effectiveEvidence: number;
  masteryEstimate: number;
  uncertainty80: [number, number];
  evidenceLevel: "early" | "developing" | "established";
  observedAccuracy: number;
  recentAccuracy: number | null;
  previousAccuracy: number | null;
  trend: "not-enough-history" | "improving" | "needs-attention" | "steady";
  confidenceCalibrationGap: number | null;
  medianDurationSeconds: number | null;
  hintsPerAttempt: number | null;
  lastAttemptAt: string;
  nextReviewAt: string;
  recommendation: { action: string; reason: string };
  reviewIntervalDays: number;
  priority: number;
}
export interface LearningSignalReport {
  engine: "shadecode-cortex-learning-signals";
  version: 1;
  generatedAt: string;
  totalAttempts: number;
  skillCount: number;
  skills: LearningSignalSkill[];
  limitations: string[];
}
export function analyseLearningSignals(input: {
  attempts: LearningSignalAttempt[];
  now?: string | Date;
}): LearningSignalReport;
