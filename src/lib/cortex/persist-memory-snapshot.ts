"use client";

import { createClient } from "@/lib/supabase/client";
import { hydrateLocalCortexMemory } from "@/lib/local-first/cortex-memory";
import type { CortexUserMemory } from "@/lib/cortex/memory";

export interface CortexMemorySnapshot {
  ownerId: string;
  updatedAt: number | null;
  memory: CortexUserMemory;
}

/**
 * Persist a server-returned Cortex snapshot only for the currently signed-in
 * owner. Local conflict rules remain centralized in the local-first store.
 */
export async function persistCortexMemorySnapshot(
  expectedUserId: string,
  snapshot: CortexMemorySnapshot | null | undefined,
): Promise<boolean> {
  if (!expectedUserId?.trim() || !snapshot || snapshot.ownerId !== expectedUserId ||
      !Number.isFinite(snapshot.updatedAt) || snapshot.updatedAt <= 0) {
    return false;
  }

  const { data: { user }, error } = await createClient().auth.getUser();
  if (error || user?.id !== expectedUserId) return false;

  await hydrateLocalCortexMemory(expectedUserId, snapshot.memory, snapshot.updatedAt);
  return true;
}
