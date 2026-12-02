import type { StudentTopicEvidence } from "./student-context";
import { chooseStateAwareLearningMove } from "./stateAwareDecision";
import type { TopicLearningState } from "./learningState";

/**
 * Selects the next revision target from durable, syllabus-scoped scored
 * evidence. Placeholder rows and unscored activity are never candidates.
 */
export function buildEvidenceBasedNextMove(topics: StudentTopicEvidence[]): string | undefined {
  const observed = topics.filter((topic) =>
    topic.evidenceState === "available" &&
    topic.attempts > 0 &&
    typeof topic.masteryScore === "number" &&
    Number.isFinite(topic.masteryScore)
  );

  if (observed.length === 0) return undefined;

  const contexts = observed.map((topic) => {
    const state: TopicLearningState = {
      topicId: topic.topicId,
      mastery: topic.masteryScore!,
      retention: topic.retention ?? 50,
      confidence: topic.confidence ?? 50,
      stability: topic.stability ?? 50,
      exposure: topic.attempts,
      errorRate: topic.errorRate ?? 50,
      responseSpeed: 50,
      prerequisiteHealth: 50,
      recentImprovement: topic.recentImprovement ?? 0,
      uncertainty: topic.uncertainty ?? 80,
      lastObservedAt: topic.lastObservedAt ?? undefined,
    };

    return {
      id: `${topic.subjectKey}::${topic.topicId}`,
      type: "revision" as const,
      state,
      estimatedMinutes: 15,
    };
  });

  const decision = chooseStateAwareLearningMove(contexts).decision;
  if (!decision) return undefined;

  const selected = observed.find((topic) =>
    `${topic.subjectKey}::${topic.topicId}` === decision.candidate.id
  );
  if (!selected) return undefined;

  const mastery = Math.round(selected.masteryScore!);
  return `Review ${selected.topicId} in ${selected.subjectKey} for about 15 minutes. Cortex selected it from ${selected.attempts} recorded attempt(s), with an estimated mastery of ${mastery}%. ${decision.reason}`;
}
