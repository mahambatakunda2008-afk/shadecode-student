import { normalizeLearningContextLabel } from "./learningContextKey";

export type LearningEventKind =
  | "lesson_viewed"
  | "lesson_completed"
  | "lesson_checkin"
  | "lesson_section_viewed"
  | "lesson_reading_time"
  | "activity_completed"
  | "question_attempted"
  | "quiz_completed"
  | "exam_started"
  | "exam_completed"
  | "project_evidence_added"
  | "project_stage_completed"
  | "mistake_reviewed"
  | "task_completed";

export type LearningEvent = {
  eventId: string;
  userId: string;
  kind: LearningEventKind;
  occurredAt: string;
  source: string;
  sourceEventId: string;
  subjectId?: string;
  syllabusId?: string;
  curriculumTopicKey?: string;
  topicId?: string;
  entityId?: string;
  attemptId?: string;
  metadata: Record<string, string | number | boolean | null>;
};

export type EventNormalizationResult =
  | { status: "accepted"; event: LearningEvent }
  | { status: "unsupported"; sourceEventId: string; source: string };

export type SupportedSourceEvent = {
  userId: string;
  source: string;
  sourceEventId: string;
  type: string;
  occurredAt?: string;
  subjectId?: string;
  syllabusId?: string;
  curriculumTopicKey?: string;
  topicId?: string;
  entityId?: string;
  attemptId?: string;
  metadata?: Record<string, string | number | boolean | null>;
};

const TYPE_MAP: Record<string, LearningEventKind> = {
  "lesson.viewed": "lesson_viewed",
  "lesson.completed": "lesson_completed",
  "lesson.checkin": "lesson_checkin",
  "lesson.section_viewed": "lesson_section_viewed",
  "lesson.reading_time": "lesson_reading_time",
  "activity.completed": "activity_completed",
  "question.attempted": "question_attempted",
  "quiz.completed": "quiz_completed",
  "exam.started": "exam_started",
  "exam.completed": "exam_completed",
  "project.evidence_added": "project_evidence_added",
  "project.stage_completed": "project_stage_completed",
  "mistake.reviewed": "mistake_reviewed",
  "task.completed": "task_completed",
};

function hashLane(input: string, seed: bigint): bigint {
  let hash = seed;
  const prime = 1099511628211n;
  const mask = 0xffffffffffffffffn;
  for (let index = 0; index < input.length; index += 1) {
    hash ^= BigInt(input.charCodeAt(index));
    hash = (hash * prime) & mask;
  }
  return hash;
}

function toHex(value: bigint): string {
  return value.toString(16).padStart(16, "0");
}

export function canonicalEventId(userId: string, source: string, sourceEventId: string, syllabusId?: string): string {
  // Preserve pre-syllabus event IDs for legacy/offline replay compatibility.
  const separator = String.fromCharCode(0);
  const base = [userId, source, sourceEventId].join(separator);
  const input = syllabusId ? `${base}${separator}${syllabusId}` : base;
  const first = hashLane(input, 14695981039346656037n);
  const second = hashLane(`shadecode:event:${input}`, 1099511628211n);
  return `le_${toHex(first)}${toHex(second)}`;
}

export function normalizeLearningEvent(input: SupportedSourceEvent): EventNormalizationResult {
  const kind = TYPE_MAP[input.type];
  if (!kind) return { status: "unsupported", sourceEventId: input.sourceEventId, source: input.source };

  const sourceEventId = input.sourceEventId.trim();
  const userId = input.userId.trim();
  const source = input.source.trim();
  if (!sourceEventId || !userId || !source) return { status: "unsupported", sourceEventId, source };

  const occurredAt = input.occurredAt ?? new Date().toISOString();
  if (!Number.isFinite(Date.parse(occurredAt))) {
    return { status: "unsupported", sourceEventId, source };
  }

  return {
    status: "accepted",
    event: {
      eventId: canonicalEventId(userId, source, sourceEventId, input.syllabusId),
      userId,
      kind,
      occurredAt,
      source,
      sourceEventId,
      subjectId: input.subjectId ? normalizeLearningContextLabel(input.subjectId) : undefined,
      syllabusId: input.syllabusId,
      curriculumTopicKey: input.curriculumTopicKey,
      topicId: input.topicId ? normalizeLearningContextLabel(input.topicId) : undefined,
      entityId: input.entityId,
      attemptId: input.attemptId,
      metadata: { ...(input.metadata ?? {}) },
    },
  };
}


/**
 * A canonical event is fully delivered only when the server confirms durable
 * persistence and has not deferred its mastery projection. A 202 response
 * with projectionPending must remain in the device outbox so an idempotent
 * replay can retry the projection.
 */
export function isLearningEventDeliveryComplete(
  responseOk: boolean,
  responseBody: unknown,
): boolean {
  if (!responseOk || !responseBody || typeof responseBody !== "object" || Array.isArray(responseBody)) {
    return false;
  }
  const payload = responseBody as Record<string, unknown>;
  return payload.persisted === true && payload.projectionPending !== true;
}

export class LearningEventInbox {
  private readonly accepted = new Set<string>();

  accept(event: LearningEvent): boolean {
    if (this.accepted.has(event.eventId)) return false;
    this.accepted.add(event.eventId);
    return true;
  }

  has(eventId: string): boolean {
    return this.accepted.has(eventId);
  }
}
