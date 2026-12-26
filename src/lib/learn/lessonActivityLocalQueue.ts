import { isAccountErasurePending, withAccountDataWriteLock } from "@/lib/offline/accountWriteBarrier";

export type LessonActivityEvent =
  | { clientEventId: string; type: "section_view"; sectionId: string; occurredAt: string }
  | { clientEventId: string; type: "reading_time"; durationSeconds: number; occurredAt: string };

const QUEUE_PREFIX = "shadecode:lesson-activity:v1:";

function queueKey(ownerId: string, lessonId: string) {
  return `${QUEUE_PREFIX}${ownerId}:${lessonId}`;
}

function assertOwner(ownerId: string) {
  if (!ownerId || ownerId.trim() !== ownerId) {
    throw new Error("Lesson activity queue requires an exact owner ID");
  }
}

function readQueue(ownerId: string, lessonId: string): LessonActivityEvent[] {
  if (isAccountErasurePending(ownerId)) return [];
  const raw = localStorage.getItem(queueKey(ownerId, lessonId));
  if (!raw) return [];
  const parsed: unknown = JSON.parse(raw);
  if (!Array.isArray(parsed)) throw new Error("Lesson activity queue is not a valid array");
  for (const event of parsed) {
    const validSection = event?.type === "section_view" && typeof event.sectionId === "string";
    const validReading = event?.type === "reading_time" && typeof event.durationSeconds === "number";
    if (!event || typeof event.clientEventId !== "string" || !event.clientEventId || typeof event.occurredAt !== "string" || (!validSection && !validReading)) {
      throw new Error("Lesson activity queue contains an unrecognized record");
    }
  }
  return parsed as LessonActivityEvent[];
}

function writeQueue(ownerId: string, lessonId: string, events: LessonActivityEvent[]) {
  const key = queueKey(ownerId, lessonId);
  const serialized = JSON.stringify(events.slice(-500));
  localStorage.setItem(key, serialized);
  if (localStorage.getItem(key) !== serialized) throw new Error("Lesson activity queue write could not be verified");
}

export function readLessonActivityQueue(ownerId: string, lessonId: string): LessonActivityEvent[] {
  assertOwner(ownerId);
  try {
    return readQueue(ownerId, lessonId);
  } catch {
    return [];
  }
}

export async function enqueueLessonActivityEvent(ownerId: string, lessonId: string, event: LessonActivityEvent): Promise<void> {
  assertOwner(ownerId);
  if (!lessonId) throw new Error("Lesson activity queue requires a lesson ID");
  await withAccountDataWriteLock(ownerId, async () => {
    const queue = readQueue(ownerId, lessonId);
    if (queue.some((item) => item.clientEventId === event.clientEventId)) return;
    writeQueue(ownerId, lessonId, [...queue, event]);
  });
}

export async function flushLessonActivityQueue(
  ownerId: string,
  lessonId: string,
  deliver: (events: LessonActivityEvent[]) => Promise<string[]>,
): Promise<void> {
  assertOwner(ownerId);
  if (!lessonId) throw new Error("Lesson activity queue requires a lesson ID");
  await withAccountDataWriteLock(ownerId, async () => {
    const queue = readQueue(ownerId, lessonId);
    if (!queue.length) return;
    const deliveredIds = new Set(await deliver(queue.slice(0, 40)));
    if (!deliveredIds.size) return;
    const remaining = readQueue(ownerId, lessonId).filter((event) => !deliveredIds.has(event.clientEventId));
    writeQueue(ownerId, lessonId, remaining);
  });
}

/**
 * Called only after the coordinator has set this owner's durable erasure
 * marker and acquired the account lifecycle lock. It intentionally does not
 * acquire that lock recursively.
 */
export function clearLessonActivityQueuesForOwner(ownerId: string): number {
  assertOwner(ownerId);
  if (!isAccountErasurePending(ownerId)) throw new Error("Lesson activity cleanup requires the active account-erasure barrier");
  if (typeof localStorage === "undefined") throw new Error("Browser storage is unavailable for lesson activity cleanup");
  const prefix = `${QUEUE_PREFIX}${ownerId}:`;
  const keys: string[] = [];
  for (let index = 0; index < localStorage.length; index += 1) {
    const key = localStorage.key(index);
    if (key?.startsWith(prefix)) keys.push(key);
  }
  for (const key of keys) {
    localStorage.removeItem(key);
    if (localStorage.getItem(key) !== null) throw new Error("Lesson activity queue cleanup could not be verified");
  }
  return keys.length;
}
