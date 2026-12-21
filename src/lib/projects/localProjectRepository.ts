import { StudentProject } from "./types";
import { withAccountDataWriteLock, isAccountErasurePending } from "@/lib/offline/accountWriteBarrier";

const DB_NAME = "shadecode-student-projects";
const DB_VERSION = 2;
const PROJECTS = "project-records";
const OWNER_INDEX = "ownerId";

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") return reject(new Error("IndexedDB unavailable"));
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      const tx = request.transaction;
      if (!db.objectStoreNames.contains(PROJECTS)) {
        const store = db.createObjectStore(PROJECTS, { keyPath: "id" });
        store.createIndex(OWNER_INDEX, OWNER_INDEX, { unique: false });
      } else {
        const store = tx!.objectStore(PROJECTS);
        if (!store.indexNames.contains(OWNER_INDEX)) store.createIndex(OWNER_INDEX, OWNER_INDEX, { unique: false });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Could not open local project database"));
  });
}

function requireOwner(ownerId: string): void {
  if (!ownerId || ownerId.trim() !== ownerId) throw new Error("Project storage requires an exact owner ID");
}

export async function atomicallySaveProject(ownerId: string, project: StudentProject): Promise<void> {
  requireOwner(ownerId);
  if (project.ownerId && project.ownerId !== ownerId) throw new Error("Project owner does not match storage owner");
  const ownedProject = { ...project, ownerId };
  await withAccountDataWriteLock(ownerId, async () => {
  const db = await openDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(PROJECTS, "readwrite");
      const store = tx.objectStore(PROJECTS);
      const existing = store.get(project.id);
      existing.onsuccess = () => {
        const current = existing.result as StudentProject | undefined;
        if (current && current.ownerId !== ownerId) {
          tx.abort();
          reject(new Error("Project ID is already owned by another account or is a legacy unowned record"));
          return;
        }
        store.put(ownedProject);
      };
      existing.onerror = () => { tx.abort(); reject(existing.error ?? new Error("Could not verify existing project owner")); };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("Could not save project locally"));
      tx.onabort = () => reject(tx.error ?? new Error("Project transaction aborted"));
    });
  } finally { db.close(); }
  });
}

export async function listOwnedProjects(ownerId: string): Promise<StudentProject[]> {
  requireOwner(ownerId);
  if (isAccountErasurePending(ownerId)) return [];
  const db = await openDb();
  try {
    return await new Promise((resolve, reject) => {
      const request = db.transaction(PROJECTS, "readonly").objectStore(PROJECTS).index(OWNER_INDEX).getAll(ownerId);
      request.onsuccess = () => resolve((request.result ?? []) as StudentProject[]);
      request.onerror = () => reject(request.error ?? new Error("Could not list local projects"));
    });
  } finally { db.close(); }
}

export async function atomicallyDeleteProject(ownerId: string, projectId: string): Promise<void> {
  requireOwner(ownerId);
  await withAccountDataWriteLock(ownerId, async () => {
  const db = await openDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(PROJECTS, "readwrite");
      const store = tx.objectStore(PROJECTS);
      const request = store.get(projectId);
      request.onsuccess = () => {
        const record = request.result as StudentProject | undefined;
        if (record?.ownerId === ownerId) store.delete(projectId);
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("Could not delete project locally"));
      tx.onabort = () => reject(tx.error ?? new Error("Project delete transaction aborted"));
    });
  } finally { db.close(); }
  });
}

export async function clearOwnedProjects(ownerId: string): Promise<number> {
  requireOwner(ownerId);
  const db = await openDb();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(PROJECTS, "readwrite");
      const store = tx.objectStore(PROJECTS);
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
      tx.onerror = () => reject(tx.error ?? new Error("Could not clear local projects"));
      tx.onabort = () => reject(tx.error ?? new Error("Project cleanup transaction aborted"));
    });
  } finally { db.close(); }
}
