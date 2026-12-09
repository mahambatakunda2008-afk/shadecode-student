import { copyDeviceQuizCheckpointsToAccount } from "@/lib/learn/quizAttemptCheckpointMigration";
import { offlineStorage } from "@/lib/offline/storage";
import { localFirstStore } from "@/lib/local-first/store";
import { localFirstDB } from "@/lib/local-first/db";

let activeHandoff: Promise<void> | null = null;

/**
 * Transfers a device-local workspace into a verified Supabase account's local
 * namespace. Every lane is a non-destructive copy, so retries are safe and the
 * original device workspace remains available for recovery.
 */
export async function handoffDeviceWorkspaceToAccount(
  deviceUserId: string,
  verifiedAccountUserId: string,
): Promise<void> {
  if (!deviceUserId.startsWith("device:") || !verifiedAccountUserId || verifiedAccountUserId.startsWith("device:")) {
    throw new Error("Workspace handoff requires a device workspace and a verified account");
  }
  // Atomically bind this device workspace to its first verified account.
  // A later account on a shared browser must never inherit the same guest data.
  await localFirstDB.claimDeviceWorkspace(deviceUserId, verifiedAccountUserId);
  if (activeHandoff) return activeHandoff;

  activeHandoff = (async () => {
    // Copy the canonical record/operation log before the browser checkpoint
    // fallback. The checkpoint helper then fills the independent localStorage
    // recovery lane without replacing an account-side checkpoint.
    await localFirstStore.copyDeviceWorkspaceToAccount(deviceUserId, verifiedAccountUserId);
    await offlineStorage.copyDeviceWorkspaceToAccount(deviceUserId, verifiedAccountUserId);
    await copyDeviceQuizCheckpointsToAccount(deviceUserId, verifiedAccountUserId);
  })();

  try {
    await activeHandoff;
  } finally {
    activeHandoff = null;
  }
}
