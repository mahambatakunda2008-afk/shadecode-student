import type { StudySessionState, WorkObject } from "./types";
import { isAccountErasurePending, withAccountDataWriteLock } from "@/lib/offline/accountWriteBarrier";

const DB_NAME = "shadecode-studyspace";
const DB_VERSION = 3;
const STORE = "work";
const SESSION_STORE = "sessions";

function requireOwner(ownerId: string): string {
  if (!ownerId?.trim()) throw new Error("StudySpace storage requires an exact owner ID");
  return ownerId.trim();
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") return reject(new Error("IndexedDB unavailable"));
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      const work = db.objectStoreNames.contains(STORE)
        ? request.transaction!.objectStore(STORE)
        : db.createObjectStore(STORE, { keyPath: "id" });
      if (!work.indexNames.contains("ownerId")) work.createIndex("ownerId", "ownerId", { unique: false });
      const sessions = db.objectStoreNames.contains(SESSION_STORE)
        ? request.transaction!.objectStore(SESSION_STORE)
        : db.createObjectStore(SESSION_STORE, { keyPath: "workId" });
      if (!sessions.indexNames.contains("ownerId")) sessions.createIndex("ownerId", "ownerId", { unique: false });
    };
    request.onerror = () => reject(request.error ?? new Error("Could not open StudySpace"));
    request.onsuccess = () => resolve(request.result);
  });
}

async function putOwned<T extends { ownerId?: string }>(
  storeName: string,
  key: IDBValidKey,
  ownerId: string,
  value: T,
): Promise<void> {
  const owner = requireOwner(ownerId);
  if (value.ownerId && value.ownerId !== owner) throw new Error("StudySpace record owner mismatch");
  return withAccountDataWriteLock(owner, async () => {
    const db = await openDb();
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(storeName, "readwrite");
        const store = tx.objectStore(storeName);
        const existing = store.get(key);
        existing.onsuccess = () => {
          const current = existing.result as T | undefined;
          if (current && current.ownerId !== owner) {
            tx.abort();
            return;
          }
          store.put({ ...value, ownerId: owner });
        };
        existing.onerror = () => tx.abort();
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error ?? new Error("Could not save StudySpace data"));
        tx.onabort = () => reject(tx.error ?? new Error("StudySpace save rejected: record belongs to another or legacy owner."));
      });
    } finally { db.close(); }
  });
}

async function getOwned<T extends { ownerId?: string }>(
  storeName: string,
  key: IDBValidKey,
  ownerId: string,
): Promise<T | undefined> {
  const owner = requireOwner(ownerId);
  if (isAccountErasurePending(owner)) return undefined;
  const db = await openDb();
  try {
    return await new Promise<T | undefined>((resolve, reject) => {
      const tx = db.transaction(storeName, "readonly");
      const store = tx.objectStore(storeName);
      const request = store.get(key);
      request.onsuccess = () => {
        const value = request.result as T | undefined;
        resolve(value?.ownerId === owner ? value : undefined);
      };
      request.onerror = () => reject(request.error ?? new Error("Could not load StudySpace data"));
    });
  } finally { db.close(); }
}

export async function saveWorkObject(ownerId: string, work: WorkObject): Promise<void> {
  return putOwned(STORE, work.id, ownerId, work);
}

export async function getWorkObject(ownerId: string, id: string): Promise<WorkObject | undefined> {
  return getOwned(STORE, id, ownerId);
}

export async function listWorkObjects(ownerId: string): Promise<WorkObject[]> {
  const owner = requireOwner(ownerId);
  if (isAccountErasurePending(owner)) return [];
  const db = await openDb();
  try {
    return await new Promise<WorkObject[]>((resolve, reject) => {
      const request = db.transaction(STORE, "readonly").objectStore(STORE).index("ownerId").getAll(owner);
      request.onsuccess = () => resolve((request.result as WorkObject[]).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)));
      request.onerror = () => reject(request.error ?? new Error("Could not list StudySpace work"));
    });
  } finally { db.close(); }
}

export async function deleteWorkObject(ownerId: string, id: string): Promise<void> {
  const owner = requireOwner(ownerId);
  return withAccountDataWriteLock(owner, async () => {
    const db = await openDb();
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE, "readwrite");
        const store = tx.objectStore(STORE);
        const request = store.get(id);
        request.onsuccess = () => {
          if ((request.result as WorkObject | undefined)?.ownerId === owner) store.delete(id);
        };
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error ?? new Error("Could not delete StudySpace work"));
        tx.onabort = () => reject(tx.error ?? new Error("StudySpace work deletion was aborted"));
      });
    } finally { db.close(); }
  });
}

export async function saveStudySession(ownerId: string, session: StudySessionState): Promise<void> {
  return putOwned(SESSION_STORE, session.workId, ownerId, session);
}

export async function getStudySession(ownerId: string, workId: string): Promise<StudySessionState | undefined> {
  return getOwned(SESSION_STORE, workId, ownerId);
}

export async function deleteStudySession(ownerId: string, workId: string): Promise<void> {
  const owner = requireOwner(ownerId);
  return withAccountDataWriteLock(owner, async () => {
    const db = await openDb();
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(SESSION_STORE, "readwrite");
        const store = tx.objectStore(SESSION_STORE);
        const request = store.get(workId);
        request.onsuccess = () => {
          if ((request.result as StudySessionState | undefined)?.ownerId === owner) store.delete(workId);
        };
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error ?? new Error("Could not delete StudySpace session"));
        tx.onabort = () => reject(tx.error ?? new Error("StudySpace session deletion was aborted"));
      });
    } finally { db.close(); }
  });
}

export async function clearStudySpaceOwner(ownerId: string): Promise<{ work: number; sessions: number }> {
  const owner = requireOwner(ownerId);
  const db = await openDb();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction([STORE, SESSION_STORE], "readwrite");
      const workStore = tx.objectStore(STORE);
      const sessionStore = tx.objectStore(SESSION_STORE);
      const workRequest = workStore.index("ownerId").getAllKeys(owner);
      const sessionRequest = sessionStore.index("ownerId").getAllKeys(owner);
      let workKeys: IDBValidKey[] = [];
      let sessionKeys: IDBValidKey[] = [];
      workRequest.onsuccess = () => { workKeys = workRequest.result; for (const key of workKeys) workStore.delete(key); };
      sessionRequest.onsuccess = () => { sessionKeys = sessionRequest.result; for (const key of sessionKeys) sessionStore.delete(key); };
      tx.oncomplete = () => resolve({ work: workKeys.length, sessions: sessionKeys.length });
      tx.onerror = () => reject(tx.error ?? new Error("Could not erase StudySpace data"));
      tx.onabort = () => reject(tx.error ?? new Error("StudySpace erasure was aborted"));
    });
  } finally { db.close(); }
}
