import type { StudentProject } from "./types";
import { withAccountDataWriteLock, isAccountErasurePending } from "@/lib/offline/accountWriteBarrier";

const DB_NAME = "shadecode-project-recovery";
const DB_VERSION = 2;
const STORE = "snapshots";
const OWNER_INDEX = "ownerId";
const MAX_SNAPSHOTS_PER_PROJECT = 20;

export type ProjectSnapshot = {
  id: string;
  ownerId?: string;
  projectId: string;
  project: StudentProject;
  reason: "autosave" | "manual" | "before-delete" | "before-restore";
  createdAt: number;
};

function requireOwner(ownerId: string): void {
  if (!ownerId || ownerId.trim() !== ownerId) throw new Error("Project recovery requires an exact owner ID");
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") return reject(new Error("IndexedDB unavailable"));
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      const tx = req.transaction!;
      if (!db.objectStoreNames.contains(STORE)) {
        const store = db.createObjectStore(STORE, { keyPath: "id" });
        store.createIndex("projectId", "projectId", { unique: false });
        store.createIndex("createdAt", "createdAt", { unique: false });
        store.createIndex(OWNER_INDEX, OWNER_INDEX, { unique: false });
      } else {
        const store = tx.objectStore(STORE);
        if (!store.indexNames.contains(OWNER_INDEX)) store.createIndex(OWNER_INDEX, OWNER_INDEX, { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("Could not open recovery database"));
  });
}

export async function createProjectSnapshot(ownerId: string, project: StudentProject, reason: ProjectSnapshot["reason"] = "autosave"): Promise<ProjectSnapshot> {
  requireOwner(ownerId);
  if (project.ownerId && project.ownerId !== ownerId) throw new Error("Project recovery owner mismatch");
  const ownedProject = { ...project, ownerId };
  const snapshot: ProjectSnapshot = {
    id: `${ownerId}:${project.id}:${Date.now()}:${Math.random().toString(36).slice(2, 7)}`,
    ownerId,
    projectId: project.id,
    project: structuredClone(ownedProject),
    reason,
    createdAt: Date.now(),
  };
  await withAccountDataWriteLock(ownerId, async () => {
  const db = await openDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).put(snapshot);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("Could not create recovery snapshot"));
      tx.onabort = () => reject(tx.error ?? new Error("Recovery snapshot transaction aborted"));
    });
  } finally { db.close(); }
  });
  try { await pruneProjectSnapshots(ownerId, project.id); } catch { /* cleanup must never invalidate a successful snapshot */ }
  return snapshot;
}

export async function listProjectSnapshots(ownerId: string, projectId: string): Promise<ProjectSnapshot[]> {
  requireOwner(ownerId);
  if (isAccountErasurePending(ownerId)) return [];
  const db = await openDb();
  try {
    return await new Promise((resolve, reject) => {
      const request = db.transaction(STORE, "readonly").objectStore(STORE).index(OWNER_INDEX).getAll(ownerId);
      request.onsuccess = () => resolve((request.result as ProjectSnapshot[])
        .filter((snapshot) => snapshot.projectId === projectId)
        .sort((a, b) => b.createdAt - a.createdAt));
      request.onerror = () => reject(request.error ?? new Error("Could not list recovery snapshots"));
    });
  } finally { db.close(); }
}

export async function restoreProjectSnapshot(ownerId: string, snapshot: ProjectSnapshot): Promise<StudentProject> {
  requireOwner(ownerId);
  if (isAccountErasurePending(ownerId)) throw new Error("Account erasure is pending; project recovery is blocked");
  if (snapshot.ownerId !== ownerId || snapshot.project.ownerId !== ownerId) {
    throw new Error("Recovery snapshot does not belong to the active account");
  }
  return structuredClone(snapshot.project);
}

async function pruneProjectSnapshots(ownerId: string, projectId: string): Promise<void> {
  const snapshots = await listProjectSnapshots(ownerId, projectId);
  if (snapshots.length <= MAX_SNAPSHOTS_PER_PROJECT) return;
  await withAccountDataWriteLock(ownerId, async () => {
  const db = await openDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      const store = tx.objectStore(STORE);
      for (const snapshot of snapshots.slice(MAX_SNAPSHOTS_PER_PROJECT)) store.delete(snapshot.id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("Could not prune recovery snapshots"));
      tx.onabort = () => reject(tx.error ?? new Error("Recovery prune transaction aborted"));
    });
  } finally { db.close(); }
  });
}

export async function clearProjectRecovery(ownerId: string): Promise<number> {
  requireOwner(ownerId);
  const db = await openDb();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      const store = tx.objectStore(STORE);
      const request = store.index(OWNER_INDEX).openKeyCursor(IDBKeyRange.only(ownerId));
      let count = 0;
      request.onsuccess = () => {
        const cursor = request.result;
        if (!cursor) return;
        store.delete(cursor.primaryKey);
        count += 1;
        cursor.continue();
      };
      tx.oncomplete = () => resolve(count);
      tx.onerror = () => reject(tx.error ?? new Error("Could not clear project recovery snapshots"));
      tx.onabort = () => reject(tx.error ?? new Error("Project recovery cleanup aborted"));
    });
  } finally { db.close(); }
}
