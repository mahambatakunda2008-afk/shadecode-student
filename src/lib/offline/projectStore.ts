import type { StudentProject } from "@/lib/projects/types";
import { withAccountDataWriteLock, isAccountErasurePending } from "./accountWriteBarrier";

const DB_NAME = "shadecode-student-local";
const DB_VERSION = 2;
const STORE = "projects";
const OWNER_INDEX = "ownerId";

function requireOwner(ownerId: string): void {
  if (!ownerId || ownerId.trim() !== ownerId) throw new Error("Project storage requires an exact owner ID");
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") return reject(new Error("IndexedDB unavailable"));
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) {
        const store = db.createObjectStore(STORE, { keyPath: "id" });
        store.createIndex(OWNER_INDEX, OWNER_INDEX, { unique: false });
      } else {
        const store = request.transaction!.objectStore(STORE);
        if (!store.indexNames.contains(OWNER_INDEX)) store.createIndex(OWNER_INDEX, OWNER_INDEX, { unique: false });
      }
    };
  });
}

export async function getLocalProjects(ownerId: string): Promise<StudentProject[]> {
  requireOwner(ownerId);
  if (isAccountErasurePending(ownerId)) return [];
  const db = await openDb();
  try {
    return await new Promise((resolve, reject) => {
      const request = db.transaction(STORE, "readonly").objectStore(STORE).index(OWNER_INDEX).getAll(ownerId);
      request.onerror = () => reject(request.error);
      request.onsuccess = () => resolve((request.result ?? []) as StudentProject[]);
    });
  } finally { db.close(); }
}

export async function putLocalProject(ownerId: string, project: StudentProject): Promise<void> {
  requireOwner(ownerId);
  if (project.ownerId && project.ownerId !== ownerId) throw new Error("Project owner does not match storage owner");
  await withAccountDataWriteLock(ownerId, async () => {
    const db = await openDb();
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE, "readwrite");
        const store = tx.objectStore(STORE);
        const existing = store.get(project.id);
        existing.onsuccess = () => {
          const current = existing.result as StudentProject | undefined;
          if (current && current.ownerId !== ownerId) {
            tx.abort();
            reject(new Error("Project ID is already owned by another account or is a legacy unowned record"));
            return;
          }
          store.put({ ...project, ownerId });
        };
        existing.onerror = () => { tx.abort(); reject(existing.error ?? new Error("Could not verify project owner")); };
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error ?? new Error("Project write transaction aborted"));
      });
    } finally { db.close(); }
  });
}

export async function deleteLocalProject(ownerId: string, id: string): Promise<void> {
  requireOwner(ownerId);
  await withAccountDataWriteLock(ownerId, async () => {
    const db = await openDb();
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE, "readwrite");
        const store = tx.objectStore(STORE);
        const request = store.get(id);
        request.onsuccess = () => {
          if ((request.result as StudentProject | undefined)?.ownerId === ownerId) store.delete(id);
        };
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error ?? new Error("Project delete transaction aborted"));
      });
    } finally { db.close(); }
  });
}

export async function clearLocalProjects(ownerId: string): Promise<number> {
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
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error ?? new Error("Project cleanup transaction aborted"));
    });
  } finally { db.close(); }
}
