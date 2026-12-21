import type { PastPaperWithState } from "@/lib/exam-hub/types";
import { withAccountDataWriteLock } from "./accountWriteBarrier";

export const MAX_OFFLINE_PAPER_BYTES = 50 * 1024 * 1024;
const DB_NAME = "shadecode-offline-papers";
const DB_VERSION = 1;
const STORE = "papersByUser";

export interface OfflinePaperRecord {
  key: string;
  userId: string;
  paperId: string;
  paper: PastPaperWithState;
  file: Blob;
  bytes: number;
  sha256: string;
  downloadedAt: string;
}

let dbPromise: Promise<IDBDatabase> | null = null;

export function offlinePaperKey(userId: string, paperId: string): string {
  return `${userId}:${paperId}`;
}

export async function validateOfflinePaperBlob(file: Blob): Promise<void> {
  if (!(file instanceof Blob) || file.size < 5) throw new Error("The downloaded file is empty or incomplete.");
  if (file.size > MAX_OFFLINE_PAPER_BYTES) throw new Error("This paper is larger than the 50 MB offline limit.");
  const header = new Uint8Array(await file.slice(0, 5).arrayBuffer());
  if (String.fromCharCode(...header) !== "%PDF-") throw new Error("The source did not return a valid PDF paper.");
}

export async function hashOfflinePaperBlob(file: Blob): Promise<string> {
  if (!globalThis.crypto?.subtle) throw new Error("Secure file verification is unavailable in this browser.");
  const digest = await globalThis.crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function openDatabase(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  if (typeof indexedDB === "undefined") return Promise.reject(new Error("Offline paper storage is unavailable in this browser."));
  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) {
        const store = db.createObjectStore(STORE, { keyPath: "key" });
        store.createIndex("userId", "userId", { unique: false });
        store.createIndex("paperId", "paperId", { unique: false });
        store.createIndex("downloadedAt", "downloadedAt", { unique: false });
      }
    };
    request.onsuccess = () => {
      request.result.onversionchange = () => { request.result.close(); dbPromise = null; };
      resolve(request.result);
    };
    request.onerror = () => { dbPromise = null; reject(request.error ?? new Error("Could not open offline paper storage.")); };
    request.onblocked = () => { dbPromise = null; reject(new Error("Offline paper storage is busy in another tab. Close other Shadecode tabs and retry.")); };
  });
  return dbPromise;
}

function transactionDone(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error("Offline paper storage transaction failed."));
    transaction.onabort = () => reject(transaction.error ?? new Error("Offline paper storage transaction was aborted."));
  });
}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Offline paper storage request failed."));
  });
}

export async function saveOfflinePaper(userId: string, paper: PastPaperWithState, file: Blob): Promise<OfflinePaperRecord> {
  if (!userId.trim()) throw new Error("Sign in to save a paper on this device.");
  if (!paper?.id) throw new Error("A valid paper is required for offline storage.");
  return withAccountDataWriteLock(userId, async () => {
  const db = await openDatabase();
  await validateOfflinePaperBlob(file);
  const sha256 = await hashOfflinePaperBlob(file);
  const record: OfflinePaperRecord = {
    key: offlinePaperKey(userId, paper.id), userId, paperId: paper.id, paper,
    file, bytes: file.size, sha256, downloadedAt: new Date().toISOString(),
  };
  const transaction = db.transaction(STORE, "readwrite");
  const committed = transactionDone(transaction);
  transaction.objectStore(STORE).put(record);
  await committed;
  return record;
  });
}

export async function getOfflinePaper(userId: string, paperId: string): Promise<OfflinePaperRecord | null> {
  if (!userId || !paperId) return null;
  const db = await openDatabase();
  const transaction = db.transaction(STORE, "readonly");
  const committed = transactionDone(transaction);
  const [record] = await Promise.all([
    requestResult(transaction.objectStore(STORE).get(offlinePaperKey(userId, paperId))) as Promise<OfflinePaperRecord | undefined>,
    committed,
  ]);
  if (!record || record.userId !== userId || record.paperId !== paperId) return null;
  try {
    await validateOfflinePaperBlob(record.file);
    if (record.bytes !== record.file.size) throw new Error("The saved paper failed its size check.");
    const actualHash = globalThis.crypto?.subtle ? await hashOfflinePaperBlob(record.file).catch(() => null) : null;
    if (actualHash && actualHash !== record.sha256) throw new Error("The saved paper failed its integrity check.");
    return record;
  } catch {
    await deleteOfflinePaper(userId, paperId);
    return null;
  }
}

export async function listOfflinePapers(userId: string): Promise<OfflinePaperRecord[]> {
  if (!userId) return [];
  const db = await openDatabase();
  const transaction = db.transaction(STORE, "readonly");
  const committed = transactionDone(transaction);
  const [records] = await Promise.all([
    requestResult(transaction.objectStore(STORE).index("userId").getAll(userId)) as Promise<OfflinePaperRecord[]>,
    committed,
  ]);
  return records.filter((record) => Boolean(record && record.userId === userId && record.paperId === record.paper?.id && record.file instanceof Blob))
    .sort((a, b) => b.downloadedAt.localeCompare(a.downloadedAt));
}

export async function deleteOfflinePaper(userId: string, paperId: string): Promise<void> {
  if (!userId || !paperId) return;
  return withAccountDataWriteLock(userId, async () => {
    const db = await openDatabase();
    const transaction = db.transaction(STORE, "readwrite");
    const committed = transactionDone(transaction);
    transaction.objectStore(STORE).delete(offlinePaperKey(userId, paperId));
    await committed;
  });
}
