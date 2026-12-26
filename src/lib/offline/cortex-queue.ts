// Account-scoped IndexedDB queue for Cortex Verify attempts.
import { withAccountDataWriteLock } from "./accountWriteBarrier";
// Never expose another signed-in user's offline work on a shared device.
//
// DB v2 intentionally keeps the legacy v1 store untouched. Older attempts did
// not contain a userId, so assigning them to the current account would be
// unsafe. They are therefore quarantined and are not returned by this queue.

export type CortexAttempt = {
  id: string;
  userId: string;
  mode: 'check' | 'help';
  subject?: string;
  topicId?: string;
  question?: string;
  level?: string;
  levelExplicit?: boolean;
  studentAnswer?: string;
  imageDataUrl?: string | null;
  createdAt: string;
  attempts?: number;
};

const DB_NAME = 'cortex_verify_db';
const STORE_NAME = 'attempts_v2';
const LEGACY_STORE_NAME = 'attempts';
const DB_VERSION = 2;

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('Offline storage is unavailable in this browser.'));
      return;
    }

    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      // Preserve v1 records rather than deleting them or guessing their owner.
      // The new queue uses a separate store and never reads the legacy store.
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        store.createIndex('userId', 'userId', { unique: false });
      }
      // LEGACY_STORE_NAME is intentionally left untouched when it exists.
      void LEGACY_STORE_NAME;
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function requireUser(userId: string) {
  if (!userId?.trim()) throw new Error('A signed-in account is required for offline verification.');
  return userId.trim();
}

export async function enqueue(attempt: CortexAttempt): Promise<void> {
  const owner = requireUser(attempt.userId);
  if (attempt.userId !== owner) throw new Error("Cortex attempt owner must be an exact account ID");
  return withAccountDataWriteLock(owner, async () => {
  const db = await openDb();
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(attempt);
    tx.oncomplete = () => { db.close(); resolve(); };
    tx.onerror = () => { db.close(); reject(tx.error); };
    tx.onabort = () => { db.close(); reject(tx.error || new Error('Offline queue transaction aborted.')); };
  });
  });
}

export async function getAll(userId: string): Promise<CortexAttempt[]> {
  const owner = requireUser(userId);
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const index = tx.objectStore(STORE_NAME).index('userId');
    const req = index.getAll(owner);
    req.onsuccess = () => { db.close(); resolve(req.result as CortexAttempt[]); };
    req.onerror = () => { db.close(); reject(req.error); };
    tx.onerror = () => { db.close(); reject(tx.error); };
  });
}

export async function remove(userId: string, id: string): Promise<void> {
  const owner = requireUser(userId);
  return withAccountDataWriteLock(owner, async () => {
  const db = await openDb();
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const req = store.get(id);
    req.onsuccess = () => {
      const attempt = req.result as CortexAttempt | undefined;
      if (attempt?.userId === owner) store.delete(id);
    };
    tx.oncomplete = () => { db.close(); resolve(); };
    tx.onerror = () => { db.close(); reject(tx.error); };
    tx.onabort = () => { db.close(); reject(tx.error || new Error('Offline queue transaction aborted.')); };
  });
  });
}

export async function clearAll(userId: string): Promise<number> {
  const owner = requireUser(userId);
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const index = store.index('userId');
    const req = index.openCursor(owner);
    let deleted = 0;
    req.onsuccess = () => {
      const cursor = req.result;
      if (cursor) { cursor.delete(); deleted += 1; cursor.continue(); }
    };
    tx.oncomplete = () => { db.close(); resolve(deleted); };
    tx.onerror = () => { db.close(); reject(tx.error); };
    tx.onabort = () => { db.close(); reject(tx.error || new Error('Offline queue transaction aborted.')); };
  });
}
