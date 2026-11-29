import type { VirtualLabActivity } from "./contracts";
import { canDiscoverVirtualLabActivity } from "./contracts";

/**
 * Server-owned allowlist of reviewed, published activities.
 *
 * Add an activity here only after curriculum, scientific accuracy, safety,
 * provenance and assessment review. Draft practice banks are deliberately
 * excluded. Never populate this registry from request data or client storage.
 */
const PUBLISHED_VIRTUAL_LAB_ACTIVITIES: Readonly<Record<string, readonly VirtualLabActivity[]>> = Object.freeze({});

export function resolvePublishedVirtualLabActivity(
  activityId: string,
  version: number,
): VirtualLabActivity | null {
  const versions = PUBLISHED_VIRTUAL_LAB_ACTIVITIES[activityId];
  if (!versions) return null;
  const activity = versions.find(candidate => candidate.version === version);
  return activity && canDiscoverVirtualLabActivity(activity) ? activity : null;
}
