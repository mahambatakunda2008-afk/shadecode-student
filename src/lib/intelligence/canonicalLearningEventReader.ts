import type { LearningEvent, LearningEventKind } from "./learningEvents";

const EVENT_KINDS = new Set<LearningEventKind>([
  "lesson_viewed", "lesson_completed", "lesson_checkin", "lesson_section_viewed",
  "lesson_reading_time", "activity_completed", "question_attempted", "quiz_completed",
  "exam_started", "exam_completed", "project_evidence_added", "project_stage_completed",
  "mistake_reviewed", "task_completed",
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isMetadata(value: unknown): value is LearningEvent["metadata"] {
  if (!isRecord(value)) return false;
  return Object.values(value).every(item =>
    item === null || typeof item === "string" || typeof item === "boolean" ||
    (typeof item === "number" && Number.isFinite(item))
  );
}

/** Accept only well-formed canonical rows belonging to the authenticated learner. */
export function readOwnCanonicalLearningEvents(
  rows: readonly unknown[],
  authenticatedUserId: string,
): LearningEvent[] {
  if (!authenticatedUserId.trim()) return [];
  const events: LearningEvent[] = [];
  for (const row of rows) {
    if (!isRecord(row) || !isRecord(row.data)) continue;
    const data = row.data;
    if (
      data.userId !== authenticatedUserId ||
      typeof data.eventId !== "string" || !data.eventId.trim() ||
      typeof data.sourceEventId !== "string" || !data.sourceEventId.trim() ||
      typeof data.source !== "string" || !data.source.trim() ||
      typeof data.kind !== "string" || !EVENT_KINDS.has(data.kind as LearningEventKind) ||
      typeof data.occurredAt !== "string" || !Number.isFinite(Date.parse(data.occurredAt)) ||
      !isMetadata(data.metadata)
    ) continue;

    events.push({
      eventId: data.eventId,
      userId: authenticatedUserId,
      kind: data.kind as LearningEventKind,
      occurredAt: data.occurredAt,
      source: data.source,
      sourceEventId: data.sourceEventId,
      subjectId: typeof data.subjectId === "string" ? data.subjectId : undefined,
      syllabusId: typeof data.syllabusId === "string" ? data.syllabusId : undefined,
      curriculumTopicKey: typeof data.curriculumTopicKey === "string" ? data.curriculumTopicKey : undefined,
      topicId: typeof data.topicId === "string" ? data.topicId : undefined,
      entityId: typeof data.entityId === "string" ? data.entityId : undefined,
      attemptId: typeof data.attemptId === "string" ? data.attemptId : undefined,
      metadata: data.metadata,
    });
  }
  return events;
}
