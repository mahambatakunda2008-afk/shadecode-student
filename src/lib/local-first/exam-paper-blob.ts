import { isAccountErasurePending, withAccountDataWriteLock } from "@/lib/offline/accountWriteBarrier";

const DB_NAME = "shadecode-exam-paper-blobs";
const DB_VERSION = 2;
const STORE = "papers";

type PaperBlobRecord = {
  key: string;
  userId: string;
  attemptId: string;
  contentHash: string;
  fileName: string;
  mimeType: string;
  size: number;
  blob: Blob;
  updatedAt: number;
};

function recordKey(userId: string, attemptId: string, contentHash: string) {
  if (!userId || !attemptId || !contentHash) throw new Error("Paper storage requires an account, attempt and source fingerprint.");
  return [userId, attemptId, contentHash].join(":");
}

function openDatabase(): Promise<IDBDatabase> {
  if (typeof indexedDB === "undefined") return Promise.reject(new Error("This browser does not support offline paper storage."));
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    let settled = false;
    request.onupgradeneeded = () => {
      const db = request.result;
      const store = db.objectStoreNames.contains(STORE)
        ? request.transaction!.objectStore(STORE)
        : db.createObjectStore(STORE, { keyPath: "key" });
      if (!store.indexNames.contains("userId")) store.createIndex("userId", "userId", { unique: false });
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => db.close();
      if (settled) {
        // A blocked open can later succeed after the caller has already been
        // told to retry. Close that late connection instead of leaking it.
        db.close();
        return;
      }
      settled = true;
      resolve(db);
    };
    request.onerror = () => {
      if (settled) return;
      settled = true;
      reject(request.error ?? new Error("Could not open local paper storage."));
    };
    request.onblocked = () => {
      if (settled) return;
      settled = true;
      reject(new Error("Local paper storage is busy in another tab. Close the other tab and try again."));
    };
  });
}

export async function saveExamPaperBlob(input: {
  userId: string;
  attemptId: string;
  contentHash: string;
  fileName: string;
  blob: Blob;
}): Promise<void> {
  if (input.blob.size > 40 * 1024 * 1024) throw new Error("Paper exceeds the 40 MB local storage limit.");
  return withAccountDataWriteLock(input.userId, async () => {
  const db = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction(STORE, "readwrite");
      transaction.objectStore(STORE).put({
        key: recordKey(input.userId, input.attemptId, input.contentHash),
        userId: input.userId,
        attemptId: input.attemptId,
        contentHash: input.contentHash,
        fileName: input.fileName,
        mimeType: input.blob.type || "application/pdf",
        size: input.blob.size,
        blob: input.blob,
        updatedAt: Date.now(),
      } satisfies PaperBlobRecord);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error ?? new Error("Could not save the original paper on this device."));
      transaction.onabort = () => reject(transaction.error ?? new Error("Paper storage was interrupted."));
    });
  } finally {
    db.close();
  }
  });
}

export async function getExamPaperBlob(userId: string, attemptId: string, contentHash: string): Promise<{ blob: Blob; fileName: string } | null> {
  if (isAccountErasurePending(userId)) return null;
  const db = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction(STORE, "readonly");
      const request = transaction.objectStore(STORE).get(recordKey(userId, attemptId, contentHash));
      request.onsuccess = () => {
        const record = request.result as PaperBlobRecord | undefined;
        if (!record || record.userId !== userId || record.attemptId !== attemptId || record.contentHash !== contentHash || !(record.blob instanceof Blob)) {
          resolve(null);
          return;
        }
        resolve({ blob: record.blob, fileName: record.fileName });
      };
      request.onerror = () => reject(request.error ?? new Error("Could not read the saved examination paper."));
    });
  } finally {
    db.close();
  }
}

export async function clearExamPaperBlobs(userId: string): Promise<number> {
  if (!userId?.trim()) throw new Error("Paper erasure requires an exact owner ID");
  const db = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction(STORE, "readwrite");
      const store = transaction.objectStore(STORE);
      const request = store.index("userId").getAllKeys(userId);
      let keys: IDBValidKey[] = [];
      request.onsuccess = () => {
        keys = request.result;
        for (const key of keys) store.delete(key);
      };
      transaction.oncomplete = () => resolve(keys.length);
      transaction.onerror = () => reject(transaction.error ?? new Error("Could not erase saved paper files."));
      transaction.onabort = () => reject(transaction.error ?? new Error("Saved paper erasure was aborted."));
    });
  } finally {
    db.close();
  }
}

export async function deleteExamPaperBlob(userId: string, attemptId: string, contentHash: string): Promise<void> {
  return withAccountDataWriteLock(userId, async () => {
  const db = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction(STORE, "readwrite");
      transaction.objectStore(STORE).delete(recordKey(userId, attemptId, contentHash));
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error ?? new Error("Could not remove the saved paper."));
    });
  } finally {
    db.close();
  }
  });
}
