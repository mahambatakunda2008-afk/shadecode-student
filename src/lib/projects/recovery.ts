import type { StudentProject } from "./types";

const DB_NAME = "shadecode-project-recovery";
const DB_VERSION = 2;
const STORE = "snapshots";
const MAX_SNAPSHOTS_PER_PROJECT = 20;

export type ProjectSnapshot = {
  id: string;
  projectId: string;
  ownerUserId: string;
  project: StudentProject;
  reason: "autosave" | "manual" | "before-delete" | "before-restore";
  createdAt: number;
};

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") return reject(new Error("IndexedDB unavailable"));
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      const store = db.objectStoreNames.contains(STORE) ? req.transaction!.objectStore(STORE) : db.createObjectStore(STORE, { keyPath: "id" });
      if (!store.indexNames.contains("projectId")) store.createIndex("projectId", "projectId", { unique: false });
      if (!store.indexNames.contains("createdAt")) store.createIndex("createdAt", "createdAt", { unique: false });
      if (!store.indexNames.contains("ownerUserId")) store.createIndex("ownerUserId", "ownerUserId", { unique: false });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("Could not open recovery database"));
  });
}

export async function createProjectSnapshot(project: StudentProject, reason: ProjectSnapshot["reason"] = "autosave"): Promise<ProjectSnapshot> {
  const ownerUserId = project.ownerUserId;
  if (!ownerUserId) throw new Error("Project recovery requires an exact owner ID");
  const snapshot: ProjectSnapshot = {
    id: `${project.id}:${Date.now()}:${Math.random().toString(36).slice(2, 7)}`,
    projectId: project.id,
    ownerUserId,
    project: structuredClone(project),
    reason,
    createdAt: Date.now(),
  };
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
  try { await pruneProjectSnapshots(project.id, ownerUserId); } catch { /* cleanup must never invalidate a successful snapshot */ }
  return snapshot;
}

export async function listProjectSnapshots(projectId: string, userId: string): Promise<ProjectSnapshot[]> {
  if (!projectId || !userId) return [];
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const request = db.transaction(STORE, "readonly").objectStore(STORE).index("projectId").getAll(projectId);
    request.onsuccess = () => { db.close(); resolve((request.result as ProjectSnapshot[]).filter((snapshot) => snapshot.ownerUserId === userId && snapshot.project?.ownerUserId === userId).sort((a, b) => b.createdAt - a.createdAt)); };
    request.onerror = () => { db.close(); reject(request.error ?? new Error("Could not list recovery snapshots")); };
  });
}

export async function restoreProjectSnapshot(snapshot: ProjectSnapshot, userId: string): Promise<StudentProject> {
  if (!userId || snapshot.ownerUserId !== userId || snapshot.project?.ownerUserId !== userId) throw new Error("Recovery snapshot belongs to a different account");
  return structuredClone(snapshot.project);
}

async function pruneProjectSnapshots(projectId: string, userId: string): Promise<void> {
  const snapshots = await listProjectSnapshots(projectId, userId);
  if (snapshots.length <= MAX_SNAPSHOTS_PER_PROJECT) return;
  const db = await openDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      for (const snapshot of snapshots.slice(MAX_SNAPSHOTS_PER_PROJECT)) tx.objectStore(STORE).delete(snapshot.id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("Could not prune recovery snapshots"));
      tx.onabort = () => reject(tx.error ?? new Error("Recovery prune transaction aborted"));
    });
  } finally { db.close(); }
}


/** Remove only recovery snapshots with a verifiable owner. */
export async function clearProjectSnapshotsForUser(userId: string): Promise<number> {
  if (!userId) throw new Error("Clearing project recovery requires an exact owner ID");
  const db = await openDb();
  const deleted = await new Promise<number>((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    const request = tx.objectStore(STORE).index("ownerUserId").openCursor(userId);
    let count = 0;
    request.onsuccess = () => {
      const cursor = request.result;
      if (!cursor) return;
      cursor.delete();
      count += 1;
      cursor.continue();
    };
    request.onerror = () => { try { tx.abort(); } catch {} reject(request.error ?? new Error("Project recovery cleanup failed")); };
    tx.oncomplete = () => resolve(count);
    tx.onerror = () => reject(tx.error ?? new Error("Project recovery cleanup transaction failed"));
    tx.onabort = () => reject(tx.error ?? new Error("Project recovery cleanup transaction aborted"));
  });
  db.close();
  return deleted;
}
