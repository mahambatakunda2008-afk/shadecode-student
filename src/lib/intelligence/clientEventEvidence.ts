/**
 * Browser-authenticated event ingress is telemetry, not an authority for marks.
 * Any correctness or marking claims must be reconstructed by a server-owned
 * assessment workflow before they can influence canonical mastery.
 */
const UNTRUSTED_EVIDENCE_FIELDS = [
  "correct",
  "evidenceScore",
  "percentage",
  "score",
  "maxScore",
  "confidence",
  "responseSeconds",
  "difficulty",
  "verified",
  "serverVerified",
  "teacherReviewed",
  "reviewerId",
  "evidenceClass",
  "markingAuthority",
  "markingMethod",
  "answerKeyVersion",
  "questionSetHash",
  "marksAwarded",
] as const;

export function sanitizeClientLearningEvidenceMetadata(
  metadata: Record<string, string | number | boolean | null> | undefined,
): Record<string, string | number | boolean | null> | undefined {
  if (!metadata) return metadata;
  const safe = { ...metadata };
  for (const field of UNTRUSTED_EVIDENCE_FIELDS) delete safe[field];
  return safe;
}


/**
 * These event sources are emitted only by trusted database transactions.
 * Browser-authenticated ingress must never be allowed to label telemetry
 * with one of these sources, even when the payload contains no score.
 */
const SERVER_OWNED_LEARNING_EVENT_SOURCES = new Set(["lesson_quiz"]);

export function isServerOwnedLearningEventSource(source: string): boolean {
  return SERVER_OWNED_LEARNING_EVENT_SOURCES.has(source.trim().toLowerCase());
}
