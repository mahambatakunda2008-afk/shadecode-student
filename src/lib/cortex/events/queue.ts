import { isAccountErasurePending, withAccountDataWriteLock } from "@/lib/offline/accountWriteBarrier";
import { CortexEvent, CortexEventInput } from "@/lib/cortex/types";

const STORAGE_KEY = "shadecode:cortex:event-queue";
const BROWSER_EVENT = "shadecode:cortex:event";
const DEDUPE_WINDOW_MS = 12_000;
const QUEUE_LOCK_OWNER = "shadecode-cortex-event-queue";

interface EventQueueState {
  events: CortexEvent[];
}

function isBrowser() {
  return typeof window !== "undefined";
}

function withSharedQueueLock<T>(operation: () => Promise<T>): Promise<T> {
  const locks = typeof navigator === "undefined"
    ? undefined
    : (navigator as Navigator & { locks?: { request?: unknown } }).locks;
  if (!locks || typeof locks.request !== "function") {
    return Promise.reject(new Error("Cortex event queue requires Web Locks for cross-tab safety"));
  }
  return withAccountDataWriteLock(QUEUE_LOCK_OWNER, operation);
}

function assertOwner(userId: string) {
  if (!userId || userId.trim() !== userId) {
    throw new Error("Cortex event queue requires an exact owner ID");
  }
}

function parseState(raw: string | null): EventQueueState {
  if (!raw) return { events: [] };
  const parsed: unknown = JSON.parse(raw);
  if (!parsed || typeof parsed !== "object" || !Array.isArray((parsed as EventQueueState).events)) {
    throw new Error("Cortex event queue contains an unrecognized state");
  }
  const events = (parsed as EventQueueState).events;
  for (const event of events) {
    if (
      !event ||
      typeof event.id !== "string" ||
      typeof event.userId !== "string" ||
      !event.userId ||
      typeof event.type !== "string" ||
      typeof event.source !== "string" ||
      typeof event.createdAt !== "string"
    ) {
      throw new Error("Cortex event queue contains an unowned or malformed record");
    }
  }
  return { events };
}

function readStateStrict(): EventQueueState {
  if (!isBrowser()) return { events: [] };
  return parseState(window.localStorage.getItem(STORAGE_KEY));
}

function readState(): EventQueueState {
  if (!isBrowser()) return { events: [] };
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    const state = parseState(raw);
    return {
      events: state.events.filter((event) => {
        try { return !isAccountErasurePending(event.userId); }
        catch { return false; }
      }),
    };
  } catch {
    return { events: [] };
  }
}

function writeState(state: EventQueueState) {
  if (!isBrowser()) return;
  const serialized = JSON.stringify(state);
  window.localStorage.setItem(STORAGE_KEY, serialized);
  if (window.localStorage.getItem(STORAGE_KEY) !== serialized) {
    throw new Error("Cortex event queue write could not be verified");
  }
}

function normalizeData(data?: CortexEvent["data"]) {
  if (!data) return {};
  return Object.keys(data).sort().reduce<Record<string, boolean | number | string | null | undefined>>((acc, key) => {
    acc[key] = data[key];
    return acc;
  }, {});
}

function buildEventFingerprint(event: CortexEvent) {
  return JSON.stringify({
    userId: event.userId,
    type: event.type,
    source: event.source,
    data: normalizeData(event.data),
  });
}

function createEventId(input: CortexEventInput) {
  return input.id ?? `${input.type}:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`;
}

export function createCortexEvent(input: CortexEventInput): CortexEvent {
  assertOwner(input.userId);
  return { ...input, id: createEventId(input), createdAt: new Date().toISOString() };
}

/**
 * Preserve the event-emitter semantics for existing callers while
 * serializing the actual localStorage mutation with account erasure.
 */
export function enqueueCortexEvent(input: CortexEventInput): Promise<void> {
  if (!isBrowser()) return Promise.resolve();
  assertOwner(input.userId);
  const nextEvent = createCortexEvent(input);
  return withAccountDataWriteLock(input.userId, async () => {
    await withSharedQueueLock(async () => {
      const state = readStateStrict();
      const alreadyQueued = state.events.some((event) => event.userId === nextEvent.userId && event.id === nextEvent.id);
      if (alreadyQueued) return;
      const nextFingerprint = buildEventFingerprint(nextEvent);
      const duplicate = state.events.some((event) => {
        const createdAt = new Date(event.createdAt).getTime();
        return event.userId === nextEvent.userId &&
          Date.now() - createdAt < DEDUPE_WINDOW_MS &&
          buildEventFingerprint(event) === nextFingerprint;
      });
      if (duplicate) return;
      writeState({ events: [...state.events, nextEvent].slice(-50) });
      window.dispatchEvent(new CustomEvent<CortexEvent>(BROWSER_EVENT, { detail: nextEvent }));
    });
  }).then(() => undefined).catch(() => undefined);
}

export function getQueuedCortexEvents(userId: string) {
  assertOwner(userId);
  return readState().events.filter((event) => event.userId === userId);
}

/** Queue acknowledgement is serialized so it cannot race account erasure or a concurrent enqueue. */
export function clearQueuedCortexEvents(userId: string, processedIds?: string[]): Promise<void> {
  assertOwner(userId);
  if (!isBrowser()) return Promise.resolve();
  return withAccountDataWriteLock(userId, async () => {
    await withAccountDataWriteLock(QUEUE_LOCK_OWNER, async () => {
      const state = readStateStrict();
      const remaining = state.events.filter((event) => {
        if (event.userId !== userId) return true;
        if (!processedIds || processedIds.length === 0) return false;
        return !processedIds.includes(event.id);
      });
      writeState({ events: remaining });
    });
  }).then(() => undefined).catch(() => undefined);
}

/**
 * Called by account erasure only after its durable marker and exclusive lock
 * are active. The shared queue is retained if any record cannot be attributed.
 */
export async function clearCortexEventQueueForOwner(userId: string): Promise<number> {
  assertOwner(userId);
  if (!isAccountErasurePending(userId)) {
    throw new Error("Cortex event queue cleanup requires the active account-erasure barrier");
  }
  if (!isBrowser()) throw new Error("Browser storage is unavailable for Cortex event queue cleanup");
  return withSharedQueueLock(async () => {
    const state = readStateStrict();
    const owned = state.events.filter((event) => event.userId === userId).length;
    const remaining = state.events.filter((event) => event.userId !== userId);
    writeState({ events: remaining });
    if (readStateStrict().events.some((event) => event.userId === userId)) {
      throw new Error("Cortex event queue cleanup could not be verified");
    }
    return owned;
  });
}

export function subscribeToCortexEvents(listener: (event: CortexEvent) => void) {
  if (!isBrowser()) return () => undefined;
  const handler = (event: Event) => {
    const customEvent = event as CustomEvent<CortexEvent>;
    if (customEvent.detail) listener(customEvent.detail);
  };
  window.addEventListener(BROWSER_EVENT, handler);
  return () => window.removeEventListener(BROWSER_EVENT, handler);
}
