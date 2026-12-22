import { fetchWithTimeout } from "@/lib/fetchWithTimeout";
import { isAccountErasurePending, withAccountDataWriteLock } from "@/lib/offline/accountWriteBarrier";

export type VerifyLearningEvent = {
  sourceEventId: string;
  subjectId: string;
  topicId?: string;
  attemptId: string;
  occurredAt: string;
  metadata: Record<string, string | number | boolean | null>;
};

const KEY_PREFIX = "shadecode:cortex:verify-learning-outbox:v1:";
const MAX_PENDING = 100;
const MAX_EVENTS_PER_FLUSH = 5;
const POST_TIMEOUT_MS = 7_000;
const flushingUsers = new Set<string>();

function keyFor(userId: string) {
  return KEY_PREFIX + userId;
}

function assertOwner(userId: string) {
  if (!userId || userId.trim() !== userId) {
    throw new Error("Verify learning outbox requires an exact owner ID");
  }
}

function read(userId: string): VerifyLearningEvent[] {
  if (typeof window === "undefined" || isAccountErasurePending(userId)) return [];
  const raw = localStorage.getItem(keyFor(userId));
  if (!raw) return [];
  const parsed: unknown = JSON.parse(raw);
  if (!Array.isArray(parsed)) throw new Error("Verify learning outbox is not a valid array");
  for (const item of parsed) {
    if (
      !item ||
      typeof item.sourceEventId !== "string" ||
      !item.sourceEventId ||
      typeof item.subjectId !== "string" ||
      typeof item.attemptId !== "string" ||
      typeof item.occurredAt !== "string" ||
      !item.metadata ||
      typeof item.metadata !== "object" ||
      Array.isArray(item.metadata)
    ) {
      throw new Error("Verify learning outbox contains an unrecognized record");
    }
  }
  return parsed as VerifyLearningEvent[];
}

function write(userId: string, events: VerifyLearningEvent[]) {
  const key = keyFor(userId);
  const serialized = JSON.stringify(events.slice(-MAX_PENDING));
  localStorage.setItem(key, serialized);
  if (localStorage.getItem(key) !== serialized) throw new Error("Verify learning outbox write could not be verified");
}

/** Queue compact, non-content learning evidence behind the account write barrier. */
export async function enqueueVerifyLearningEvent(userId: string, event: VerifyLearningEvent): Promise<void> {
  assertOwner(userId);
  await withAccountDataWriteLock(userId, async () => {
    const events = read(userId);
    if (events.some(item => item.sourceEventId === event.sourceEventId)) return;
    write(userId, [...events, event]);
  });
}

/** Deliver events idempotently while holding the account lock against erasure. */
export async function flushVerifyLearningEvents(userId: string): Promise<void> {
  assertOwner(userId);
  if (typeof window === "undefined" || !navigator.onLine || flushingUsers.has(userId)) return;
  flushingUsers.add(userId);
  try {
    await withAccountDataWriteLock(userId, async () => {
      const events = read(userId).slice(0, MAX_EVENTS_PER_FLUSH);
      for (const event of events) {
        try {
          const response = await fetchWithTimeout("/api/intelligence/events", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            credentials: "include",
            body: JSON.stringify({
              source: "cortex-verify",
              sourceEventId: event.sourceEventId,
              type: "question.attempted",
              subjectId: event.subjectId,
              topicId: event.topicId,
              attemptId: event.attemptId,
              occurredAt: event.occurredAt,
              metadata: event.metadata,
            }),
          }, POST_TIMEOUT_MS);
          const payload = await response.json().catch(() => null);
          if (!response.ok || payload?.persisted !== true || payload?.projectionPending === true) continue;
          const remaining = read(userId).filter(item => item.sourceEventId !== event.sourceEventId);
          write(userId, remaining);
        } catch {
          // Keep the event for the next online retry. Do not block marking.
          return;
        }
      }
    });
  } catch {
    // A pending erasure blocks replay; malformed storage remains untouched.
  } finally {
    flushingUsers.delete(userId);
  }
}

/**
 * Called only after the account coordinator has set the durable marker and
 * acquired the account lifecycle lock. Do not acquire that lock recursively.
 */
export function clearVerifyLearningEventOutboxForOwner(userId: string): number {
  assertOwner(userId);
  if (!isAccountErasurePending(userId)) throw new Error("Verify learning outbox cleanup requires the active account-erasure barrier");
  if (typeof localStorage === "undefined") throw new Error("Browser storage is unavailable for Verify learning outbox cleanup");
  const key = keyFor(userId);
  const raw = localStorage.getItem(key);
  const parsed: unknown = raw ? JSON.parse(raw) : [];
  if (!Array.isArray(parsed)) throw new Error("Verify learning outbox is not a valid array");
  const count = parsed.length;
  localStorage.removeItem(key);
  if (localStorage.getItem(key) !== null) throw new Error("Verify learning outbox cleanup could not be verified");
  return count;
}
