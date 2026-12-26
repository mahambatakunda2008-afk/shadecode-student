import { withAccountDataWriteLock, isAccountErasurePending } from "./accountWriteBarrier";

const DB_NAME = "shadecode-student";
const DB_VERSION = 2;
const STORE_NAME = "records";
const MUTATION_STORE = "mutations";
const OWNER_INDEX = "ownerId";

export type LocalRecord = { id: string; entity: string; value: unknown; updatedAt: number; ownerId?: string };

function requireOwner(ownerId: string): void {
  if (!ownerId || ownerId.trim() !== ownerId) throw new Error("Local record operation requires an exact owner ID");
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") return reject(new Error("IndexedDB unavailable"));
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: "id" });
        store.createIndex(OWNER_INDEX, OWNER_INDEX, { unique: false });
      } else {
        const store = request.transaction!.objectStore(STORE_NAME);
        if (!store.indexNames.contains(OWNER_INDEX)) store.createIndex(OWNER_INDEX, OWNER_INDEX, { unique: false });
      }
      if (!db.objectStoreNames.contains(MUTATION_STORE)) db.createObjectStore(MUTATION_STORE, { keyPath: "id" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Failed to open local database"));
  });
}

export async function putLocalRecord(record: LocalRecord): Promise<void> {
  const write = async () => {
    const db = await openDatabase();
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, "readwrite");
        const store = tx.objectStore(STORE_NAME);
        const existing = store.get(record.id);
        existing.onsuccess = () => {
          const current = existing.result as LocalRecord | undefined;
          if (current && current.ownerId !== record.ownerId) {
            tx.abort();
            reject(new Error("Local record ID is already owned by another account or is a legacy unowned record"));
            return;
          }
          store.put(record);
        };
        existing.onerror = () => { tx.abort(); reject(existing.error ?? new Error("Could not verify local record owner")); };
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error ?? new Error("Failed to write local record"));
        tx.onabort = () => reject(tx.error ?? new Error("Local record write aborted"));
      });
    } finally { db.close(); }
  };
  if (record.ownerId) await withAccountDataWriteLock(record.ownerId, write);
  else await write();
}

export async function getLocalRecord(id: string): Promise<LocalRecord | undefined> {
  const db = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const request = db.transaction(STORE_NAME, "readonly").objectStore(STORE_NAME).get(id);
      request.onsuccess = () => resolve(request.result as LocalRecord | undefined);
      request.onerror = () => reject(request.error ?? new Error("Failed to read local record"));
    });
  } finally { db.close(); }
}

export async function getLocalRecordForOwner(id: string, ownerId: string): Promise<LocalRecord | undefined> {
  requireOwner(ownerId);
  if (isAccountErasurePending(ownerId)) return undefined;
  const record = await getLocalRecord(id);
  return record?.ownerId === ownerId ? record : undefined;
}

export async function deleteLocalRecord(id: string): Promise<void> {
  const db = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("Failed to delete local record"));
      tx.onabort = () => reject(tx.error ?? new Error("Local record delete aborted"));
    });
  } finally { db.close(); }
}

export async function deleteLocalRecordIfOwned(id: string, ownerId: string): Promise<void> {
  requireOwner(ownerId);
  await withAccountDataWriteLock(ownerId, async () => {
    const db = await openDatabase();
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, "readwrite");
        const store = tx.objectStore(STORE_NAME);
        const request = store.get(id);
        request.onsuccess = () => {
          const record = request.result as LocalRecord | undefined;
          if (record?.ownerId === ownerId) store.delete(id);
        };
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error ?? new Error("Failed to delete local record"));
        tx.onabort = () => reject(tx.error ?? new Error("Local record delete aborted"));
      });
    } finally { db.close(); }
  });
}

export async function clearLocalRecordsByOwner(ownerId: string, entity?: string): Promise<number> {
  requireOwner(ownerId);
  const db = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      const request = store.index(OWNER_INDEX).openCursor(IDBKeyRange.only(ownerId));
      let count = 0;
      request.onsuccess = () => {
        const cursor = request.result;
        if (!cursor) return;
        const record = cursor.value as LocalRecord;
        if (!entity || record.entity === entity) {
          cursor.delete();
          count += 1;
        }
        cursor.continue();
      };
      tx.oncomplete = () => resolve(count);
      tx.onerror = () => reject(tx.error ?? new Error("Could not clear owner-scoped local records"));
      tx.onabort = () => reject(tx.error ?? new Error("Owner-scoped local record cleanup aborted"));
    });
  } finally { db.close(); }
}
