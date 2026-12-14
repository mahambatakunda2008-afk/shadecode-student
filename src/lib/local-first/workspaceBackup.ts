"use client";

import {
  decryptWorkspaceBackup,
  encryptWorkspaceBackup,
  type EncryptedWorkspaceBackup,
  type WorkspaceBackupDocument,
} from "./crypto";
import { localWorkspaceStore } from "./workspaceStore";
import {
  createLocalWorkspace,
  getActiveWorkspaceId,
  listLocalWorkspaces,
  setActiveWorkspaceId,
  updateLocalWorkspaceLabel,
} from "./workspaceIdentity";

const MAX_BACKUP_TEXT_BYTES = 100 * 1024 * 1024;

export async function createActiveWorkspaceBackup(passphrase: string): Promise<EncryptedWorkspaceBackup> {
  const workspaceId = getActiveWorkspaceId();
  if (!workspaceId) throw new Error("Select a local workspace before creating a backup.");
  const workspace = listLocalWorkspaces().find((item) => item.id === workspaceId);
  if (!workspace) throw new Error("The active local workspace could not be identified.");
  const records = await localWorkspaceStore.list();
  const document: WorkspaceBackupDocument = {
    format: "shadecode-workspace",
    version: 1,
    exportedAt: Date.now(),
    workspaceLabel: workspace.label,
    records: records.map((record) => ({
      id: record.id,
      entity: record.entity,
      payload: record.payload,
      updatedAt: record.updatedAt,
      schemaVersion: record.schemaVersion,
    })),
  };
  return encryptWorkspaceBackup(document, passphrase);
}

export function downloadWorkspaceBackup(backup: EncryptedWorkspaceBackup): void {
  if (typeof document === "undefined" || typeof URL === "undefined") {
    throw new Error("Workspace backup downloads are only available in a browser.");
  }
  const blob = new Blob([JSON.stringify(backup)], { type: "application/vnd.shadecode.workspace-backup+json" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `shadecode-workspace-backup-${new Date().toISOString().slice(0, 10)}.scbackup`;
  anchor.click();
  URL.revokeObjectURL(url);
}

export function parseEncryptedWorkspaceBackup(text: string): EncryptedWorkspaceBackup {
  if (new TextEncoder().encode(text).byteLength > MAX_BACKUP_TEXT_BYTES) {
    throw new Error("This backup file is larger than the supported 100 MB limit.");
  }
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new Error("This is not a valid Shadecode backup file.");
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("This is not a valid Shadecode backup file.");
  }
  const candidate = value as Record<string, unknown>;
  if (candidate.format !== "shadecode-workspace-backup" || candidate.version !== 1 ||
      candidate.algorithm !== "AES-GCM" || candidate.kdf !== "PBKDF2-SHA-256" ||
      candidate.iterations !== 250_000 || typeof candidate.salt !== "string" ||
      typeof candidate.iv !== "string" || typeof candidate.ciphertext !== "string" ||
      typeof candidate.createdAt !== "number" || !Number.isFinite(candidate.createdAt) ||
      typeof candidate.recordCount !== "number" || !Number.isInteger(candidate.recordCount) ||
      candidate.recordCount < 0 || candidate.recordCount > 50000) {
    throw new Error("The selected file is not a supported Shadecode workspace backup.");
  }
  return candidate as unknown as EncryptedWorkspaceBackup;
}

/**
 * Restore is always into a newly-created workspace. The SQLite worker inserts
 * all records in one transaction and refuses a non-empty destination owner.
 * The currently selected workspace is restored if any stage fails.
 */
export async function restoreWorkspaceBackup(
  encrypted: EncryptedWorkspaceBackup,
  passphrase: string,
): Promise<{ workspaceId: string; label: string; imported: number }> {
  const document = await decryptWorkspaceBackup(encrypted, passphrase);
  const previousWorkspaceId = getActiveWorkspaceId();
  if (!previousWorkspaceId) throw new Error("A current workspace is required before restoring a backup.");

  const restoredWorkspace = createLocalWorkspace("Workspace restore in progress");
  try {
    setActiveWorkspaceId(restoredWorkspace.id);
    const imported = await localWorkspaceStore.importRecords(document.records);
    if (imported !== document.records.length) {
      throw new Error("Restore verification failed. The original workspace has not been changed.");
    }
    const restoredRecords = await localWorkspaceStore.list();
    const restoredById = new Map(restoredRecords.map((record) => [record.id, record]));
    const verified = restoredRecords.length === document.records.length
      && document.records.every((expected) => {
        const actual = restoredById.get(expected.id);
        return Boolean(actual
          && actual.entity === expected.entity
          && actual.updatedAt === expected.updatedAt
          && actual.schemaVersion === expected.schemaVersion
          && JSON.stringify(actual.payload) === JSON.stringify(expected.payload));
      });
    if (!verified) {
      throw new Error("Restore verification failed. The original workspace has not been changed.");
    }
    const label = document.workspaceLabel.trim().slice(0, 80) || "Restored learner workspace";
    updateLocalWorkspaceLabel(restoredWorkspace.id, label);
    setActiveWorkspaceId(restoredWorkspace.id);
    return { workspaceId: restoredWorkspace.id, label, imported };
  } catch (error) {
    try {
      updateLocalWorkspaceLabel(restoredWorkspace.id, "Restore incomplete, safe to retry");
      setActiveWorkspaceId(previousWorkspaceId);
    } catch {
      // Keep the original error. No existing workspace records are modified.
    }
    throw error;
  }
}

export async function restoreWorkspaceBackupText(
  text: string,
  passphrase: string,
): Promise<{ workspaceId: string; label: string; imported: number }> {
  return restoreWorkspaceBackup(parseEncryptedWorkspaceBackup(text), passphrase);
}

export async function exportActiveWorkspaceBackup(
  passphrase: string,
): Promise<EncryptedWorkspaceBackup> {
  const backup = await createActiveWorkspaceBackup(passphrase);
  downloadWorkspaceBackup(backup);
  return backup;
}
