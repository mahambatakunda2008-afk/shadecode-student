/**
 * Resolve which learner's device-local queue can be inspected.
 * A remembered identity is deliberately accepted only while offline; it must
 * never substitute for a missing authenticated session on an online request.
 */
export function resolveOfflineQueueOwner(
  sessionUserId: string | null,
  online: boolean,
  rememberedUserId: string | null,
): string | null {
  if (sessionUserId) return sessionUserId;
  return online ? null : rememberedUserId;
}
