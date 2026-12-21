/**
 * Same-origin barrier for account-owned local writes.
 * Erasure and normal writes share one Web Lock. Sync-owned writes may reuse
 * the lock already held by the current tab without requesting it recursively.
 */
const LOCK_PREFIX = "shadecode:offline-sync:";
const MARKER_PREFIX = "shadecode:account-erasure-pending:";
const activeSyncOwners = new Set<string>();

function assertOwner(ownerId: string): void {
  if (!ownerId) throw new Error("Account-owned local writes require an exact owner ID");
}

export function isAccountErasurePending(ownerId: string): boolean {
  assertOwner(ownerId);
  try {
    if (typeof localStorage === "undefined") throw new Error("Persistent account erasure state is unavailable");
    return localStorage.getItem(`${MARKER_PREFIX}${ownerId}`) === "pending";
  } catch {
    // A write must never proceed when the erasure state cannot be established.
    throw new Error("Could not verify account erasure state; local writes are blocked");
  }
}

export async function withAccountDataWriteLock<T>(ownerId: string, operation: () => Promise<T>): Promise<T> {
  assertOwner(ownerId);
  if (activeSyncOwners.has(ownerId)) {
    if (isAccountErasurePending(ownerId)) throw new Error("Account erasure is pending; local writes are blocked");
    return operation();
  }
  const run = async () => {
    if (isAccountErasurePending(ownerId)) throw new Error("Account erasure is pending; local writes are blocked");
    return operation();
  };
  const locks = typeof navigator === "undefined" ? undefined : (navigator as Navigator & { locks?: { request<T>(name: string, callback: () => Promise<T>): Promise<T> } }).locks;
  return locks ? locks.request(`${LOCK_PREFIX}${ownerId}`, run) : run();
}

export async function runAccountSyncLocked<T>(ownerId: string, operation: () => Promise<T>): Promise<T> {
  assertOwner(ownerId);
  const run = async () => {
    if (isAccountErasurePending(ownerId)) return undefined as T;
    activeSyncOwners.add(ownerId);
    try { return await operation(); }
    finally { activeSyncOwners.delete(ownerId); }
  };
  const locks = typeof navigator === "undefined" ? undefined : (navigator as Navigator & { locks?: { request<T>(name: string, callback: () => Promise<T>): Promise<T> } }).locks;
  return locks ? locks.request(`${LOCK_PREFIX}${ownerId}`, run) : run();
}
