import type { StudentProject } from "@/lib/projects/types";

const DB_NAME = "shadecode-student-local";
const DB_VERSION = 2;
const STORE = "projects";

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") return reject(new Error("IndexedDB unavailable"));
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
    request.onupgradeneeded = () => {
      const db = request.result;
      const store = db.objectStoreNames.contains(STORE) ? request.transaction!.objectStore(STORE) : db.createObjectStore(STORE, { keyPath: "id" });
      if (!store.indexNames.contains("ownerUserId")) store.createIndex("ownerUserId", "ownerUserId", { unique: false });
    };
  });
}

export async function getLocalProjects(userId?: string): Promise<StudentProject[]> {
  if (!userId) return [];
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const request = db.transaction(STORE, "readonly").objectStore(STORE).index("ownerUserId").getAll(userId);
    request.onerror = () => { db.close(); reject(request.error); };
    request.onsuccess = () => { db.close(); resolve((request.result ?? []).filter((project: StudentProject) => project.ownerUserId === userId) as StudentProject[]); };
  });
}

export async function putLocalProject(project: StudentProject, userId = project.ownerUserId): Promise<void> {
  if (!userId || project.ownerUserId !== userId) throw new Error("Saving a local project requires its exact owner");
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put(project);
    tx.oncomplete = () => { db.close(); resolve(); };
    tx.onerror = () => { db.close(); reject(tx.error); };
    tx.onabort = () => { db.close(); reject(tx.error ?? new Error("Local project write aborted")); };
  });
}

export async function deleteLocalProject(id: string, userId?: string): Promise<void> {
  if (!id || !userId) return;
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    const store = tx.objectStore(STORE);
    const request = store.get(id);
    request.onsuccess = () => { if (request.result?.ownerUserId === userId) store.delete(id); };
    request.onerror = () => { try { tx.abort(); } catch {} reject(request.error); };
    tx.oncomplete = () => { db.close(); resolve(); };
    tx.onerror = () => { db.close(); reject(tx.error); };
    tx.onabort = () => { db.close(); reject(tx.error ?? new Error("Local project delete aborted")); };
  });
}

/** Exact-owner cleanup; legacy ownerless projects are left untouched. */
export async function clearLocalProjectsForUser(userId: string): Promise<number> {
  if (!userId) throw new Error("Clearing local projects requires an exact owner ID");
  const db = await openDb();
  return new Promise((resolve, reject) => {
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
    request.onerror = () => { try { tx.abort(); } catch {} reject(request.error ?? new Error("Local project cleanup failed")); };
    tx.oncomplete = () => { db.close(); resolve(count); };
    tx.onerror = () => { db.close(); reject(tx.error ?? new Error("Local project cleanup transaction failed")); };
    tx.onabort = () => { db.close(); reject(tx.error ?? new Error("Local project cleanup transaction aborted")); };
  });
}
