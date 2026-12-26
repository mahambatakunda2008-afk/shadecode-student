import { isAccountErasurePending, withAccountDataWriteLock } from "@/lib/offline/accountWriteBarrier";
import { CortexCacheEntry } from "@/lib/cortex/types";

const CACHE_TTL_MS = 30 * 60 * 1000;
const CLIENT_STORAGE_KEY = "shadecode:cortex:cache";
const MAX_CLIENT_CACHE_ENTRIES = 100;
const CACHE_REQUEST_TYPES = ["behavior.insight", "behavior.summary"] as const;
const serverCache = new Map<string, CortexCacheEntry<unknown>>();

type CacheState = Record<string, CortexCacheEntry<unknown>>;

function isFresh(entry: CortexCacheEntry<unknown>) {
  const createdAt = Date.parse(entry.createdAt);
  const age = Date.now() - createdAt;
  return Number.isFinite(createdAt) && age >= 0 && age < CACHE_TTL_MS;
}

function isCacheEntry(value: unknown): value is CortexCacheEntry<unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const candidate = value as Partial<CortexCacheEntry<unknown>>;
  return typeof candidate.createdAt === "string" && "value" in candidate && isFresh(candidate as CortexCacheEntry<unknown>);
}

function isBrowser() {
  return typeof window !== "undefined";
}

function readClientCache(): CacheState {
  if (!isBrowser()) return {};
  try {
    const raw = window.localStorage.getItem(CLIENT_STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const valid: CacheState = {};
    for (const [key, entry] of Object.entries(parsed)) {
      if (isCacheEntry(entry)) valid[key] = entry;
    }
    return valid;
  } catch {
    // Storage is an optional acceleration layer, never a dependency for Cortex.
    return {};
  }
}

function writeClientCache(state: CacheState) {
  if (!isBrowser()) return;
  try {
    window.localStorage.setItem(CLIENT_STORAGE_KEY, JSON.stringify(state));
  } catch {
    try {
      const newest = Object.entries(state)
        .sort(([, a], [, b]) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
        .slice(0, Math.ceil(MAX_CLIENT_CACHE_ENTRIES / 2));
      window.localStorage.setItem(CLIENT_STORAGE_KEY, JSON.stringify(Object.fromEntries(newest)));
    } catch {
      // Best effort only. The caller's primary result remains successful.
    }
  }
}

export function getCachedCortexValue<T>(cacheKey: string, ownerId: string) {
  if (isBrowser()) {
    try {
      if (isAccountErasurePending(ownerId)) return null;
    } catch {
      // Do not expose cached account data if erasure state cannot be verified.
      return null;
    }
    const entry = readClientCache()[cacheKey];
    return entry ? entry.value as T : null;
  }
  const entry = serverCache.get(cacheKey);
  if (!entry || !isFresh(entry)) {
    serverCache.delete(cacheKey);
    return null;
  }
  return entry.value as T;
}

export async function setCachedCortexValue<T>(cacheKey: string, value: T, ownerId: string): Promise<void> {
  const entry: CortexCacheEntry<T> = { createdAt: new Date().toISOString(), value };
  if (isBrowser()) {
    await withAccountDataWriteLock(ownerId, async () => {
      const state = readClientCache();
      state[cacheKey] = entry;
      const bounded = Object.fromEntries(
        Object.entries(state)
          .sort(([, a], [, b]) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
          .slice(0, MAX_CLIENT_CACHE_ENTRIES),
      );
      writeClientCache(bounded);
    });
    return;
  }
  serverCache.set(cacheKey, entry);
  if (serverCache.size > MAX_CLIENT_CACHE_ENTRIES) {
    for (const [key, cached] of serverCache) {
      if (!isFresh(cached) || serverCache.size > MAX_CLIENT_CACHE_ENTRIES) serverCache.delete(key);
      if (serverCache.size <= MAX_CLIENT_CACHE_ENTRIES) break;
    }
  }
}

/**
 * Called only after the account-erasure coordinator has acquired the account
 * write lock. Cache scopes are created by ai-gateway from a request type and
 * exact user ID, so remove only those exact account prefixes.
 */
export function clearCortexRuntimeCacheForOwner(ownerId: string): number {
  const owner = ownerId.trim();
  if (!owner || owner !== ownerId) throw new Error("Cortex runtime cache erasure requires an exact owner ID");
  if (!isBrowser()) return 0;
  if (!isAccountErasurePending(owner)) throw new Error("Cortex runtime cache cleanup requires an active account-erasure marker");

  let parsed: unknown;
  try {
    const raw = window.localStorage.getItem(CLIENT_STORAGE_KEY);
    parsed = raw ? JSON.parse(raw) : {};
  } catch {
    throw new Error("Cortex runtime cache could not be read for account erasure");
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("Cortex runtime cache has an unrecognized format and was preserved");
  }

  const state = parsed as Record<string, unknown>;
  let removed = 0;
  for (const requestType of CACHE_REQUEST_TYPES) {
    const prefix = `${requestType}:${owner}:`;
    for (const key of Object.keys(state)) {
      if (key.startsWith(prefix)) {
        delete state[key];
        removed += 1;
      }
    }
  }

  try {
    window.localStorage.setItem(CLIENT_STORAGE_KEY, JSON.stringify(state));
    const rawAfterWrite = window.localStorage.getItem(CLIENT_STORAGE_KEY);
    const verified: unknown = rawAfterWrite ? JSON.parse(rawAfterWrite) : {};
    if (!verified || typeof verified !== "object" || Array.isArray(verified)) {
      throw new Error("Cortex runtime cache verification returned an invalid format");
    }
    for (const requestType of CACHE_REQUEST_TYPES) {
      const prefix = `${requestType}:${owner}:`;
      if (Object.keys(verified as Record<string, unknown>).some((key) => key.startsWith(prefix))) {
        throw new Error("Cortex runtime cache entries could not be confirmed cleared");
      }
    }
  } catch (error) {
    throw error instanceof Error ? error : new Error("Cortex runtime cache could not be verified after erasure");
  }
  return removed;
}

export function getCachedCortexInsight(cacheKey: string, ownerId: string) {
  return getCachedCortexValue<string>(cacheKey, ownerId);
}

export async function setCachedCortexInsight(cacheKey: string, insight: string, ownerId: string) {
  await setCachedCortexValue(cacheKey, insight, ownerId);
}

export function createCortexCacheKey(scope: string, fingerprint: string) {
  return `${scope}:${fingerprint}`;
}
