"use client";

import {
  decryptWorkspaceBackup,
  encryptWorkspaceBackup,
  type EncryptedWorkspaceBackup,
  type WorkspaceBackupDocument,
} from "./crypto";
import { localWorkspaceStore } from "./workspaceStore";
import type { WorkspaceJson } from "../storage/sqliteWorkspace";
import {
  createLocalWorkspace,
  getActiveWorkspaceId,
  listLocalWorkspaces,
  setActiveWorkspaceId,
  updateLocalWorkspaceLabel,
} from "./workspaceIdentity";

const MAX_BACKUP_TEXT_BYTES = 100 * 1024 * 1024;

function workspaceFallbackRecords(workspaceId: string): Array<{
  id: string;
  entity: string;
  payload: WorkspaceJson;
  updatedAt: number;
  schemaVersion: number;
}> {
  if (typeof window === "undefined") return [];
  const records: Array<{
    id: string;
    entity: string;
    payload: WorkspaceJson;
    updatedAt: number;
    schemaVersion: number;
  }> = [];
  const learnKey = `shadecode:learn:last-request:${workspaceId}`;
  const prefixes = [
    { prefix: `shadecode:workspace:lesson-progress:${workspaceId}:`, entity: "lesson-progress", decode: false, id: (value: string) => `lesson-progress:${value}` },
    { prefix: `shadecode:workspace:quiz-checkpoint:v1:${workspaceId}:`, entity: "quiz-attempt-checkpoint", decode: true, id: (value: string) => `quiz-attempt-checkpoint:${value}` },
    { prefix: `shadecode:workspace:quiz-result:v1:${workspaceId}:`, entity: "quiz-attempt-result", decode: true, id: (value: string) => `quiz-attempt-result:${value}` },
  ];
  const add = (key: string, id: string, entity: string) => {
    try {
      const raw = window.localStorage.getItem(key);
      if (!raw) return;
      const payload: unknown = JSON.parse(raw);
      if (payload === undefined) return;
      const value = payload && typeof payload === "object" ? payload as Record<string, unknown> : {};
      const updatedAt = typeof value.updatedAt === "number" && Number.isFinite(value.updatedAt)
        ? value.updatedAt
        : typeof value.lastUpdated === "string" && Number.isFinite(Date.parse(value.lastUpdated))
          ? Date.parse(value.lastUpdated)
          : typeof value.savedAt === "string" && Number.isFinite(Date.parse(value.savedAt))
            ? Date.parse(value.savedAt)
            : typeof value.completedAt === "string" && Number.isFinite(Date.parse(value.completedAt))
              ? Date.parse(value.completedAt) : 0;
      records.push({ id, entity, payload: payload as WorkspaceJson, updatedAt, schemaVersion: 1 });
    } catch {
      // Ignore malformed or inaccessible recovery entries; the SQLite copy remains authoritative.
    }
  };
  try {
    add(learnKey, "learn:last-request", "learn-draft");
    for (let index = 0; index < window.localStorage.length; index += 1) {
      const key = window.localStorage.key(index);
      if (!key) continue;
      for (const item of prefixes) {
        if (!key.startsWith(item.prefix)) continue;
        const encodedId = key.slice(item.prefix.length);
        if (!encodedId) continue;
        let domainId = encodedId;
        if (item.decode) {
          try { domainId = decodeURIComponent(encodedId); } catch { continue; }
        }
        add(key, item.id(domainId), item.entity);
      }
    }
  } catch {
    return records;
  }
  return records;
}

export async function createActiveWorkspaceBackup(passphrase: string): Promise<EncryptedWorkspaceBackup> {
  const workspaceId = getActiveWorkspaceId();
  if (!workspaceId) throw new Error("Select a local workspace before creating a backup.");
  const workspace = listLocalWorkspaces().find((item) => item.id === workspaceId);
  if (!workspace) throw new Error("The active local workspace could not be identified.");
  const records = await localWorkspaceStore.list();
  const byId = new Map(records.map((record) => [record.id, {
    id: record.id,
    entity: record.entity,
    payload: record.payload,
    updatedAt: record.updatedAt,
    schemaVersion: record.schemaVersion,
  }]));
  for (const fallback of workspaceFallbackRecords(workspaceId)) {
    const existing = byId.get(fallback.id);
    if (!existing || fallback.updatedAt > existing.updatedAt) byId.set(fallback.id, fallback);
  }
  const document: WorkspaceBackupDocument = {
    format: "shadecode-workspace",
    version: 1,
    exportedAt: Date.now(),
    workspaceLabel: workspace.label,
    records: [...byId.values()],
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
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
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
