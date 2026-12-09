import { isLearningEventDeliveryComplete, type LearningEventKind } from "./learningEvents";
import { fetchWithTimeout } from "@/lib/fetchWithTimeout";
import { getRememberedUserId } from "@/lib/local-first/identity";
import { normalizeLearningContext } from "./learningContextKey";
import {
  crossProductEvidenceEventKey,
  crossProductEvidenceStorageKey,
  toPrivateCrossProductSignal,
} from "./crossProductEvidence";
import { recordVerifyLearningSignal } from "@/lib/cortex/verify/learner-model-store";

type LearningMetadata = Record<string, string | number | boolean | null>;
export type LearningEventInput = {
  source: string;
  sourceEventId: string;
  type: string;
  occurredAt?: string;
  subjectId?: string;
  topicId?: string;
  entityId?: string;
  attemptId?: string;
  metadata?: LearningMetadata;
};

type QueuedLearningEvent = { ownerId: string; input: LearningEventInput };
type QueuedDiscoveryProgress = {
  userId: string;
  activityId: string;
  progress: number;
  completed: boolean;
  attempt_count: number;
  last_completed_at: string;
};

const QUEUE_KEY = "shadecode:cortex:event-queue:v2";
const DISCOVERY_QUEUE_KEY = "shadecode:discovery:progress-queue:v2";
const MAX_QUEUE = 200;
const MAX_DISCOVERY_QUEUE = 100;
const POST_TIMEOUT_MS = 7_000;
let flushing = false;
let flushingDiscovery = false;

function readQueue(): QueuedLearningEvent[] {
  if (typeof window === "undefined") return [];
  try {
    const parsed = JSON.parse(localStorage.getItem(QUEUE_KEY) || "[]");
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is QueuedLearningEvent => Boolean(item?.ownerId && item?.input?.sourceEventId));
  } catch { return []; }
}

function writeQueue(queue: QueuedLearningEvent[]) {
  if (typeof window === "undefined") return;
  try { localStorage.setItem(QUEUE_KEY, JSON.stringify(queue.slice(-MAX_QUEUE))); } catch {}
}

function enqueue(input: LearningEventInput, ownerId: string) {
  const queue = readQueue();
  if (queue.some(item => item.ownerId === ownerId && item.input.source === input.source && item.input.sourceEventId === input.sourceEventId)) return;
  queue.push({ ownerId, input });
  writeQueue(queue);
}

function readDiscoveryQueue(): QueuedDiscoveryProgress[] {
  if (typeof window === "undefined") return [];
  try {
    const parsed = JSON.parse(localStorage.getItem(DISCOVERY_QUEUE_KEY) || "[]");
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is QueuedDiscoveryProgress => Boolean(item?.userId && item?.activityId));
  } catch { return []; }
}

function writeDiscoveryQueue(queue: QueuedDiscoveryProgress[]) {
  if (typeof window === "undefined") return;
  try { localStorage.setItem(DISCOVERY_QUEUE_KEY, JSON.stringify(queue.slice(-MAX_DISCOVERY_QUEUE))); } catch {}
}

async function post(input: LearningEventInput): Promise<boolean> {
  try {
    const response = await fetchWithTimeout("/api/intelligence/events", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify(input),
      keepalive: true,
    }, POST_TIMEOUT_MS);
    const responseBody = await response.json().catch(() => null) as Record<string, unknown> | null;
    const deliveryComplete = isLearningEventDeliveryComplete(response.ok, responseBody);
    if (deliveryComplete && input.source === "learn" && input.subjectId && input.topicId) {
      const memoryEventType = input.type === "lesson.viewed" ? "lesson_opened"
        : input.type === "lesson.checkin" ? "lesson_checkin"
        : input.type === "lesson.section_viewed" ? "lesson_section_viewed"
        : input.type === "lesson.reading_time" ? "lesson_reading_time" : null;
      if (memoryEventType) {
        const canonicalEvent = responseBody && typeof responseBody === "object" ? (responseBody as Record<string, unknown>).event : null;
        const eventId = canonicalEvent && typeof canonicalEvent === "object" ? (canonicalEvent as Record<string, unknown>).eventId : undefined;
        void fetchWithTimeout("/api/learn/memory", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ eventType: memoryEventType, eventId, subject: input.subjectId, topic: input.topicId, metadata: input.metadata ?? {} }),
          keepalive: true,
        }, POST_TIMEOUT_MS).catch(() => undefined);
      }
    }
    return deliveryComplete;
  } catch { return false; }
}

export async function flushDiscoveryProgress(): Promise<void> {
  if (typeof window === "undefined" || flushingDiscovery || !navigator.onLine) return;
  const activeUserId = getRememberedUserId();
  if (!activeUserId) return;
  flushingDiscovery = true;
  try {
    const queue = readDiscoveryQueue();
    const remaining: QueuedDiscoveryProgress[] = [];
    const { createClient } = await import("@/lib/supabase/client");
    const supabase = createClient();
    for (const queued of queue) {
      if (queued.userId !== activeUserId) {
        remaining.push(queued);
        continue;
      }
      const { error } = await supabase.from("primary_activity_progress").upsert(queued, { onConflict: "user_id,activity_id" });
      if (error) remaining.push(queued);
    }
    writeDiscoveryQueue(remaining);
  } finally { flushingDiscovery = false; }
}

export async function flushLearningEvents(): Promise<void> {
  if (typeof window === "undefined" || flushing || !navigator.onLine) return;
  const activeUserId = getRememberedUserId();
  if (!activeUserId) return;
  flushing = true;
  try {
    const queue = readQueue();
    const remaining: QueuedLearningEvent[] = [];
    for (const queued of queue) {
      if (queued.ownerId !== activeUserId) {
        remaining.push(queued);
        continue;
      }
      if (!(await post(queued.input))) remaining.push(queued);
    }
    writeQueue(remaining);
  } finally { flushing = false; }
}

export async function emitLearningEvent(input: LearningEventInput): Promise<boolean> {
  if (typeof window === "undefined") return false;
  const ownerId = getRememberedUserId();
  if (ownerId && typeof window !== "undefined") {
    const signal = toPrivateCrossProductSignal(input);
    if (signal) {
      const dedupeKey = crossProductEvidenceStorageKey(ownerId);
      try {
        const ids = JSON.parse(localStorage.getItem(dedupeKey) || "[]") as unknown;
        const seen = Array.isArray(ids) ? ids.filter((value): value is string => typeof value === "string").slice(-499) : [];
        const eventKey = crossProductEvidenceEventKey(input);
        if (!seen.includes(eventKey)) {
          recordVerifyLearningSignal(ownerId, signal);
          localStorage.setItem(dedupeKey, JSON.stringify([...seen, eventKey].slice(-500)));
        }
      } catch {
        // Local personalization is best-effort and must never block canonical event delivery.
      }
    }
  }
  if (!navigator.onLine) {
    if (ownerId) enqueue(input, ownerId);
    return false;
  }
  const sent = await post(input);
  if (!sent && ownerId) {
    enqueue(input, ownerId);
    // A 202 projection-pending response is already persisted server-side, but
    // the mastery read model still needs another idempotent projection pass.
    // Retry once after a short delay; if it is still unavailable, keep the
    // event in the outbox for the next startup/online sync instead of looping.
    if (navigator.onLine) window.setTimeout(() => void flushLearningEvents(), 1_500);
  } else if (sent) void flushLearningEvents();
  return sent;
}

export function installLearningEventSync(): () => void {
  if (typeof window === "undefined") return () => undefined;
  const flush = () => {
    if (document.visibilityState === "hidden" || !navigator.onLine) return;
    void flushLearningEvents();
    void flushDiscoveryProgress();
    // Verify has a dedicated compact outbox; drain it from the app-wide sync
    // lifecycle too, so pending evidence is not stranded after leaving Verify.
    const activeUserId = getRememberedUserId();
    if (activeUserId) {
      void import("@/lib/cortex/verify/learning-event-outbox")
        .then(({ flushVerifyLearningEvents }) => flushVerifyLearningEvents(activeUserId))
        .catch(() => undefined);
    }
  };
  const flushOnVisible = () => {
    if (document.visibilityState === "visible") flush();
  };
  window.addEventListener("online", flush);
  window.addEventListener("focus", flush);
  window.addEventListener("pageshow", flush);
  document.addEventListener("visibilitychange", flushOnVisible);
  flush();
  return () => {
    window.removeEventListener("online", flush);
    window.removeEventListener("focus", flush);
    window.removeEventListener("pageshow", flush);
    document.removeEventListener("visibilitychange", flushOnVisible);
  };
}

export function lessonViewedEvent(lessonId: string, subject?: string, topic?: string) {
  return emitLearningEvent({ source: "learn", sourceEventId: `lesson-view:${lessonId}`, type: "lesson.viewed", subjectId: subject, topicId: topic, entityId: lessonId });
}

export function lessonCompletedEvent(lessonId: string, subject?: string, topic?: string) {
  return emitLearningEvent({ source: "learn", sourceEventId: `lesson-complete:${lessonId}`, type: "lesson.completed", subjectId: subject, topicId: topic, entityId: lessonId });
}

export function primaryActivityCompletedEvent(activityId: string, subject: string, topic: string, skill: string, metadata?: LearningMetadata) {
  const attemptId = typeof metadata?.attemptId === "string" ? metadata.attemptId : undefined;
  return emitLearningEvent({
    source: "discovery",
    sourceEventId: attemptId ? `activity-complete:${activityId}:attempt:${attemptId}` : `activity-complete:${activityId}`,
    type: "activity.completed",
    subjectId: subject,
    topicId: topic,
    entityId: activityId,
    attemptId,
    metadata: { skill, ...(metadata ?? {}) },
  });
}

export function examStartedEvent(examId: string, subject?: string, topic?: string) {
  return emitLearningEvent({ source: "exam-sim", sourceEventId: `exam-start:${examId}`, type: "exam.started", subjectId: subject, topicId: topic, entityId: examId, attemptId: examId });
}

export function questionAttemptedEvent(examId: string, questionId: string | number, subject?: string, topic?: string, metadata?: LearningMetadata) {
  const context = normalizeLearningContext(subject, topic);
  return emitLearningEvent({ source: "exam-sim", sourceEventId: `question-attempt:${examId}:${questionId}`, ...context, entityId: String(questionId), attemptId: examId, type: "question.attempted", metadata });
}

export function examCompletedEvent(examId: string, subject?: string, topic?: string, metadata?: LearningMetadata) {
  return emitLearningEvent({ source: "exam-sim", sourceEventId: `exam-complete:${examId}`, type: "exam.completed", subjectId: subject, topicId: topic, entityId: examId, attemptId: examId, metadata });
}

export function taskCompletedEvent(taskId: string, subject?: string, metadata?: LearningMetadata) {
  return emitLearningEvent({ source: "tasks", sourceEventId: `task-complete:${taskId}`, type: "task.completed", subjectId: subject, entityId: taskId, metadata });
}

export type { LearningEventKind };

export function lessonUnderstandingEvent(lessonId: string, subject: string, topic: string, response: "explain" | "apply" | "review") {
  return emitLearningEvent({
    source: "learn",
    sourceEventId: "lesson-checkin:" + lessonId + ":" + crypto.randomUUID(),
    type: "lesson.checkin",
    subjectId: subject,
    topicId: topic,
    entityId: lessonId,
    metadata: { selfReported: true, understanding: response },
  });
}


export function lessonSectionViewedEvent(lessonId: string, subject: string, topic: string, sectionId: string) {
  return emitLearningEvent({
    source: "learn",
    sourceEventId: "lesson-section-view:" + lessonId + ":" + sectionId,
    type: "lesson.section_viewed",
    subjectId: subject,
    topicId: topic,
    entityId: lessonId,
    metadata: { sectionId },
  });
}

export function lessonReadingTimeEvent(lessonId: string, subject: string, topic: string, durationSeconds: number) {
  return emitLearningEvent({
    source: "learn",
    sourceEventId: "lesson-reading-time:" + lessonId + ":" + crypto.randomUUID(),
    type: "lesson.reading_time",
    subjectId: subject,
    topicId: topic,
    entityId: lessonId,
    metadata: { durationSeconds },
  });
}
