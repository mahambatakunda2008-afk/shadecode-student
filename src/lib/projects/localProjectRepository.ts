import { StudentProject } from "./types";

const DB_NAME = "shadecode-student-projects";
const DB_VERSION = 2;
const PROJECTS = "project-records";

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") return reject(new Error("IndexedDB unavailable"));
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      const store = db.objectStoreNames.contains(PROJECTS) ? request.transaction!.objectStore(PROJECTS) : db.createObjectStore(PROJECTS, { keyPath: "id" });
      if (!store.indexNames.contains("ownerUserId")) store.createIndex("ownerUserId", "ownerUserId", { unique: false });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Could not open local project database"));
  });
}

export async function atomicallySaveProject(project: StudentProject): Promise<void> {
  if (!project.ownerUserId) throw new Error("Saving a local project requires an exact owner ID");
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(PROJECTS, "readwrite");
    tx.objectStore(PROJECTS).put(project);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("Could not save project locally"));
    tx.onabort = () => reject(tx.error ?? new Error("Project transaction aborted"));
  });
  db.close();
}

export async function atomicallyDeleteProject(projectId: string, userId: string): Promise<void> {
  if (!projectId || !userId) throw new Error("Deleting a local project requires its exact owner");
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(PROJECTS, "readwrite");
    const store = tx.objectStore(PROJECTS);
    const request = store.get(projectId);
    request.onsuccess = () => { if (request.result?.ownerUserId === userId) store.delete(projectId); };
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("Could not delete project locally"));
  });
  db.close();
}


/** Remove only projects with a verifiable owner. Legacy ownerless rows are preserved for review. */
export async function clearLocalProjectsForUser(userId: string): Promise<number> {
  if (!userId) throw new Error("Clearing local projects requires an exact owner ID");
  const db = await openDb();
  const deleted = await new Promise<number>((resolve, reject) => {
    const tx = db.transaction(PROJECTS, "readwrite");
    const request = tx.objectStore(PROJECTS).index("ownerUserId").openCursor(userId);
    let count = 0;
    request.onsuccess = () => {
      const cursor = request.result;
      if (!cursor) return;
      cursor.delete();
      count += 1;
      cursor.continue();
    };
    request.onerror = () => { try { tx.abort(); } catch {} reject(request.error ?? new Error("Local project cleanup failed")); };
    tx.oncomplete = () => resolve(count);
    tx.onerror = () => reject(tx.error ?? new Error("Local project cleanup transaction failed"));
    tx.onabort = () => reject(tx.error ?? new Error("Local project cleanup transaction aborted"));
  });
  db.close();
  return deleted;
}
