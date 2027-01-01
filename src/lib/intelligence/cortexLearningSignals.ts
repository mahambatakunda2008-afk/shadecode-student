import type { LearningEvent } from "./learningEvents";
import { learningEventToObservation } from "./learningObservation";
import {
  analyseLearningSignals,
  type LearningSignalAttempt,
  type LearningSignalReport,
} from "./vendor/shadecode-learning-signal-engine.mjs";

/**
 * Read-only consumer of Student's canonical learning events.
 *
 * Trust is inherited only from learningEventToObservation: aggregate-only,
 * self-assessed, unscored, unsupported and topic-less events are excluded.
 * No event is persisted, emitted, or fed back into the authoritative mastery
 * reducer. Duplicate canonical event IDs are ignored defensively.
 *
 * Identity prefers the canonical curriculumTopicKey when it is present and
 * bounded; topicId remains the compatibility fallback for legacy events.
 */
export function analyseVerifiedLearningEvents(
  events: readonly LearningEvent[],
  now?: string | Date,
): LearningSignalReport {
  const seenEventIds = new Set<string>();
  const userIds = new Set<string>();
  const attempts: LearningSignalAttempt[] = [];

  for (const event of events) {
    userIds.add(event.userId);
    if (seenEventIds.has(event.eventId)) continue;
    seenEventIds.add(event.eventId);

    const observation = learningEventToObservation(event);
    if (!observation) continue;

    const curriculumTopicKey = event.curriculumTopicKey?.trim();
    const skillId = curriculumTopicKey && curriculumTopicKey.length <= 80
      ? curriculumTopicKey
      : observation.topicId;
    if (skillId.length > 80 || !skillId.trim()) continue;

    const attempt: LearningSignalAttempt = {
      skillId,
      skillLabel: observation.topicId,
      correct: observation.correct,
      attemptedAt: observation.observedAt,
    };

    // Student stores confidence and evidence scores on a 0..100 scale;
    // Cortex's portable engine contract uses 0..1.
    if (typeof observation.evidenceScore === "number" && Number.isFinite(observation.evidenceScore)) {
      attempt.evidenceScore = Math.max(0, Math.min(100, observation.evidenceScore)) / 100;
    }
    if (typeof observation.confidence === "number" && Number.isFinite(observation.confidence)) {
      attempt.confidence = Math.max(0, Math.min(100, observation.confidence)) / 100;
    }
    if (
      typeof observation.responseSeconds === "number" &&
      Number.isFinite(observation.responseSeconds) &&
      observation.responseSeconds >= 1 &&
      observation.responseSeconds <= 86400
    ) {
      attempt.durationSeconds = observation.responseSeconds;
    }

    attempts.push(attempt);
  }

  if (userIds.size > 1) {
    throw new TypeError("Learning signal analysis must not mix events from different learners.");
  }

  return analyseLearningSignals({ attempts, now });
}
