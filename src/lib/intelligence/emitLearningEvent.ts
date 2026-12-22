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
import { isAccountErasurePending, withAccountDataWriteLock } from "@/lib/offline/accountWriteBarrier";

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
// Both outboxes share one localStorage key across accounts, so mutations need
// a queue-wide lock in addition to the per-owner lifecycle lock.
const QUEUE_LOCK_OWNER = "shadecode-shared-learning-queue";
export function withLearningQueueWriteLock<T>(operation: () => Promise<T>): Promise<T> {
  return withAccountDataWriteLock(QUEUE_LOCK_OWNER, operation);
}

const MAX_QUEUE = 200;
const MAX_DISCOVERY_QUEUE = 100;
const POST_TIMEOUT_MS = 7_000;
let flushing = false;
let flushingDiscovery = false;

function readQueue(): QueuedLearningEvent[] {
  if (typeof window === "undefined") return [];
  const raw = localStorage.getItem(QUEUE_KEY);
  if (!raw) return [];
  const parsed: unknown = JSON.parse(raw);
  if (!Array.isArray(parsed)) throw new Error("Learning-event queue is not a valid array");
  for (const item of parsed) {
    if (
      !item ||
      typeof item.ownerId !== "string" ||
      !item.ownerId ||
      item.ownerId.trim() !== item.ownerId ||
      !item.input ||
      typeof item.input !== "object" ||
      typeof item.input.source !== "string" ||
      typeof item.input.sourceEventId !== "string" ||
      !item.input.sourceEventId
    ) {
      throw new Error("Learning-event queue contains an unrecognized record");
    }
  }
  return parsed as QueuedLearningEvent[];
}

function writeQueue(queue: QueuedLearningEvent[]) {
  if (typeof window === "undefined") return;
  const serialized = JSON.stringify(queue.slice(-MAX_QUEUE));
  localStorage.setItem(QUEUE_KEY, serialized);
  if (localStorage.getItem(QUEUE_KEY) !== serialized) {
    throw new Error("Learning-event queue write could not be verified");
  }
}

async function enqueue(input: LearningEventInput, ownerId: string) {
  await withAccountDataWriteLock(ownerId, async () => {
    await withAccountDataWriteLock(QUEUE_LOCK_OWNER, async () => {
      const queue = readQueue();
      if (queue.some(item => item.ownerId === ownerId && item.input.source === input.source && item.input.sourceEventId === input.sourceEventId)) return;
      queue.push({ ownerId, input });
      writeQueue(queue);
    });
  });
}

function readDiscoveryQueue(): QueuedDiscoveryProgress[] {
  if (typeof window === "undefined") return [];
  const raw = localStorage.getItem(DISCOVERY_QUEUE_KEY);
  if (!raw) return [];
  const parsed: unknown = JSON.parse(raw);
  if (!Array.isArray(parsed)) throw new Error("Discovery progress queue is not a valid array");
  for (const item of parsed) {
    if (
      !item ||
      typeof item.userId !== "string" ||
      !item.userId ||
      item.userId.trim() !== item.userId ||
      typeof item.activityId !== "string" ||
      !item.activityId
    ) {
      throw new Error("Discovery progress queue contains an unrecognized record");
    }
  }
  return parsed as QueuedDiscoveryProgress[];
}

function writeDiscoveryQueue(queue: QueuedDiscoveryProgress[]) {
  if (typeof window === "undefined") return;
  const serialized = JSON.stringify(queue.slice(-MAX_DISCOVERY_QUEUE));
  localStorage.setItem(DISCOVERY_QUEUE_KEY, serialized);
  if (localStorage.getItem(DISCOVERY_QUEUE_KEY) !== serialized) {
    throw new Error("Discovery progress queue write could not be verified");
  }
}

export async function enqueueDiscoveryProgress(
  ownerId: string,
  progress: Omit<QueuedDiscoveryProgress, "userId">,
): Promise<void> {
  if (!ownerId || ownerId.trim() !== ownerId || getRememberedUserId() !== ownerId) {
    throw new Error("Discovery progress enqueue requires the exact active owner ID");
  }
  await withAccountDataWriteLock(ownerId, async () => {
    await withAccountDataWriteLock(QUEUE_LOCK_OWNER, async () => {
      const queue = readDiscoveryQueue();
      const next = queue.filter((item) => !(item.userId === ownerId && item.activityId === progress.activityId));
      next.push({ ...progress, userId: ownerId });
      writeDiscoveryQueue(next);
    });
  });
}


/**
 * Clears only this owner's local learning queues and Discovery snapshots.
 * Call while the account-erasure Web Lock is held; this intentionally does
 * not acquire that lock recursively. Invalid queue JSON fails closed.
 */
export async function clearLearningEventLocalDataForOwner(ownerId: string): Promise<{
  learningEvents: number;
  discoveryProgress: number;
  discoveryActivityCaches: number;
  discoveryHomeCacheCleared: boolean;
  crossProductEvidence: boolean;
}> {
  if (!ownerId || ownerId.trim() !== ownerId) throw new Error("Learning-event erasure requires an exact owner ID");
  if (!isAccountErasurePending(ownerId)) {
    throw new Error("Learning-event erasure requires the active account-erasure barrier");
  }
  if (typeof window === "undefined" || typeof localStorage === "undefined") {
    throw new Error("Browser storage is unavailable for learning-event erasure");
  }

  return withAccountDataWriteLock(QUEUE_LOCK_OWNER, async () => {
  const learningRaw = localStorage.getItem(QUEUE_KEY);
  const learningQueue = learningRaw ? JSON.parse(learningRaw) : [];
  if (!Array.isArray(learningQueue)) throw new Error("Learning-event queue is not a valid array");
  const keptLearning = learningQueue.filter((item) => item?.ownerId !== ownerId);
  const learningEvents = learningQueue.length - keptLearning.length;
  if (learningEvents > 0) {
    localStorage.setItem(QUEUE_KEY, JSON.stringify(keptLearning));
    if (localStorage.getItem(QUEUE_KEY) !== JSON.stringify(keptLearning)) throw new Error("Learning-event queue cleanup could not be verified");
  }

  const discoveryRaw = localStorage.getItem(DISCOVERY_QUEUE_KEY);
  const discoveryQueue = discoveryRaw ? JSON.parse(discoveryRaw) : [];
  if (!Array.isArray(discoveryQueue)) throw new Error("Discovery progress queue is not a valid array");
  const keptDiscovery = discoveryQueue.filter((item) => item?.userId !== ownerId);
  const discoveryProgress = discoveryQueue.length - keptDiscovery.length;
  if (discoveryProgress > 0) {
    localStorage.setItem(DISCOVERY_QUEUE_KEY, JSON.stringify(keptDiscovery));
    if (localStorage.getItem(DISCOVERY_QUEUE_KEY) !== JSON.stringify(keptDiscovery)) throw new Error("Discovery progress cleanup could not be verified");
  }

  const cachePrefix = `shadecode:discovery:activity:v4:${ownerId}:`;
  let discoveryActivityCaches = 0;
  for (let index = localStorage.length - 1; index >= 0; index -= 1) {
    const key = localStorage.key(index);
    if (key?.startsWith(cachePrefix)) {
      localStorage.removeItem(key);
      if (localStorage.getItem(key) !== null) throw new Error("Discovery activity cache cleanup could not be verified");
      discoveryActivityCaches += 1;
    }
  }

  const homeCacheKey = `shadecode:discovery:home:v3:${ownerId}`;
  localStorage.removeItem(homeCacheKey);
  if (localStorage.getItem(homeCacheKey) !== null) throw new Error("Discovery home cache cleanup could not be verified");

  const evidenceKey = crossProductEvidenceStorageKey(ownerId);
  const crossProductEvidence = localStorage.getItem(evidenceKey) !== null;
  localStorage.removeItem(evidenceKey);
  if (localStorage.getItem(evidenceKey) !== null) throw new Error("Cross-product evidence cleanup could not be verified");
  return { learningEvents, discoveryProgress, discoveryActivityCaches, discoveryHomeCacheCleared: true, crossProductEvidence };
  });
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

export async function flushDiscoveryProgress(expectedUserId?: string): Promise<void> {
  if (typeof window === "undefined" || flushingDiscovery || !navigator.onLine) return;
  const activeUserId = getRememberedUserId();
  if (!activeUserId || (expectedUserId && activeUserId !== expectedUserId)) return;
  flushingDiscovery = true;
  try {
    await withAccountDataWriteLock(activeUserId, async () => {
    const queue = await withAccountDataWriteLock(QUEUE_LOCK_OWNER, async () => readDiscoveryQueue());
    const delivered = new Set<string>();
    const { createClient } = await import("@/lib/supabase/client");
    const supabase = createClient();
    for (const queued of queue) {
      if (queued.userId !== activeUserId) continue;
      const { error } = await supabase.from("primary_activity_progress").upsert(queued, { onConflict: "user_id,activity_id" });
      if (!error) delivered.add(`${queued.activityId}:${queued.last_completed_at}:${queued.attempt_count}`);
    }
    await withAccountDataWriteLock(QUEUE_LOCK_OWNER, async () => {
      const latest = readDiscoveryQueue();
      writeDiscoveryQueue(latest.filter((item) =>
        item.userId !== activeUserId ||
        !delivered.has(`${item.activityId}:${item.last_completed_at}:${item.attempt_count}`),
      ));
    });
    });
  } catch { /* A pending account erasure blocks queue replay. */ }
  finally { flushingDiscovery = false; }
}

export async function flushLearningEvents(): Promise<void> {
  if (typeof window === "undefined" || flushing || !navigator.onLine) return;
  const activeUserId = getRememberedUserId();
  if (!activeUserId) return;
  flushing = true;
  try {
    await withAccountDataWriteLock(activeUserId, async () => {
    const queue = await withAccountDataWriteLock(QUEUE_LOCK_OWNER, async () => readQueue());
    const delivered = new Set<string>();
    for (const queued of queue) {
      if (queued.ownerId !== activeUserId) continue;
      if (await post(queued.input)) delivered.add(`${queued.input.source}:${queued.input.sourceEventId}`);
    }
    await withAccountDataWriteLock(QUEUE_LOCK_OWNER, async () => {
      const latest = readQueue();
      writeQueue(latest.filter((item) =>
        item.ownerId !== activeUserId ||
        !delivered.has(`${item.input.source}:${item.input.sourceEventId}`),
      ));
    });
    });
  } catch { /* A pending account erasure blocks queue replay. */ }
  finally { flushing = false; }
}

export async function emitLearningEvent(input: LearningEventInput): Promise<boolean> {
  if (typeof window === "undefined") return false;
  const ownerId = getRememberedUserId();
  if (ownerId && typeof window !== "undefined") {
    const signal = toPrivateCrossProductSignal(input);
    if (signal) {
      const dedupeKey = crossProductEvidenceStorageKey(ownerId);
      try {
        await withAccountDataWriteLock(ownerId, async () => {
        const ids = JSON.parse(localStorage.getItem(dedupeKey) || "[]") as unknown;
        const seen = Array.isArray(ids) ? ids.filter((value): value is string => typeof value === "string").slice(-499) : [];
        const eventKey = crossProductEvidenceEventKey(input);
        if (!seen.includes(eventKey)) {
          recordVerifyLearningSignal(ownerId, signal);
          localStorage.setItem(dedupeKey, JSON.stringify([...seen, eventKey].slice(-500)));
        }
        });
      } catch {
        // Local personalization is best-effort and must never block canonical event delivery.
      }
    }
  }
  if (!navigator.onLine) {
    if (ownerId) { try { await enqueue(input, ownerId); } catch { /* Erasure marker blocks late local enqueue. */ } }
    return false;
  }
  const sent = await post(input);
  if (!sent && ownerId) {
    try { await enqueue(input, ownerId); } catch { /* Erasure marker blocks late local enqueue. */ }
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
