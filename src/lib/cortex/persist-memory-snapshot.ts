"use client";

import { createClient } from "@/lib/supabase/client";
import { hydrateLocalCortexMemory } from "@/lib/local-first/cortex-memory";
import type { CortexUserMemory } from "@/lib/cortex/memory";

export interface CortexMemorySnapshot {
  ownerId: string;
  updatedAt: number | null;
  memory: CortexUserMemory;
}

/** Persist a server-returned snapshot only for its currently signed-in owner. */
export async function persistCortexMemorySnapshot(
  expectedUserId: string,
  snapshot: CortexMemorySnapshot | null | undefined,
): Promise<boolean> {
  const updatedAt = snapshot?.updatedAt;
  if (!expectedUserId?.trim() || !snapshot || snapshot.ownerId !== expectedUserId ||
      typeof updatedAt !== "number" || !Number.isFinite(updatedAt) || updatedAt <= 0) {
    return false;
  }

  const { data: { user }, error } = await createClient().auth.getUser();
  if (error || user?.id !== expectedUserId) return false;

  await hydrateLocalCortexMemory(expectedUserId, snapshot.memory, updatedAt);
  return true;
}
