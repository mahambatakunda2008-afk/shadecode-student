export type PendingGenerationDifficulty = "easy" | "medium" | "hard";

export interface PendingGenerationAttempt {
  id: string;
  ownerUserId: string;
  subject: string;
  topic: string;
  difficulty: PendingGenerationDifficulty;
  createdAt: string;
}

interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

const STORAGE_PREFIX = "shadecode:learn:generation:";
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function browserStorage(): KeyValueStorage | null {
  if (typeof window === "undefined") return null;
  try { return window.localStorage; } catch { return null; }
}

function storageKey(ownerUserId: string): string {
  return STORAGE_PREFIX + encodeURIComponent(ownerUserId);
}

function isValidAttempt(value: unknown, ownerUserId: string, now: number): value is PendingGenerationAttempt {
  if (!value || typeof value !== "object") return false;
  const attempt = value as Partial<PendingGenerationAttempt>;
  const createdAt = typeof attempt.createdAt === "string" ? Date.parse(attempt.createdAt) : NaN;
  return ownerUserId.length > 0 && attempt.ownerUserId === ownerUserId
    && typeof attempt.id === "string" && UUID_PATTERN.test(attempt.id)
    && typeof attempt.subject === "string" && attempt.subject.trim().length > 0
    && typeof attempt.topic === "string" && attempt.topic.trim().length > 0
    && (attempt.difficulty === "easy" || attempt.difficulty === "medium" || attempt.difficulty === "hard")
    && Number.isFinite(createdAt) && createdAt <= now && now - createdAt <= MAX_AGE_MS;
}

export function savePendingGenerationAttempt(
  attempt: PendingGenerationAttempt,
  storage: KeyValueStorage | null = browserStorage(),
): boolean {
  if (!storage || !isValidAttempt(attempt, attempt.ownerUserId, Date.now())) return false;
  try { storage.setItem(storageKey(attempt.ownerUserId), JSON.stringify(attempt)); return true; }
  catch { return false; }
}

export function loadPendingGenerationAttempt(
  ownerUserId: string,
  storage: KeyValueStorage | null = browserStorage(),
  now = Date.now(),
): PendingGenerationAttempt | null {
  if (!ownerUserId || !storage) return null;
  const key = storageKey(ownerUserId);
  try {
    const raw = storage.getItem(key);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (isValidAttempt(parsed, ownerUserId, now)) return parsed;
    storage.removeItem(key);
  } catch {
    try { storage.removeItem(key); } catch { /* Storage may be unavailable. */ }
  }
  return null;
}

export function clearPendingGenerationAttempt(
  ownerUserId: string,
  storage: KeyValueStorage | null = browserStorage(),
): void {
  if (!ownerUserId || !storage) return;
  try { storage.removeItem(storageKey(ownerUserId)); } catch { /* Storage may be unavailable. */ }
}
