const DB_NAME = "shadecode-shadenet";
const DB_VERSION = 4;
export const CONTENT_STORE = "content-resources";
export const BINARY_CACHE_STORE = "binary-resources";

let databasePromise: Promise<IDBDatabase> | null = null;

function isContentResource(value: unknown): value is { contentHash: string; metadata: unknown; content: unknown } {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Record<string, unknown>;
  return typeof candidate.contentHash === "string" && "metadata" in candidate && "content" in candidate;
}

function isBinaryCacheRecord(value: unknown): value is {
  resourceId: string;
  data: ArrayBuffer;
  sizeBytes: number;
  cachedAt: number;
} {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Record<string, unknown>;
  return typeof candidate.resourceId === "string"
    && candidate.data instanceof ArrayBuffer
    && typeof candidate.sizeBytes === "number"
    && typeof candidate.cachedAt === "number";
}

/**
 * Both ShadeNet persistence APIs share one versioned database but never share
 * an object store. The v4 migration copies recognizable legacy records into
 * stores with the correct key paths and intentionally leaves the old store
 * intact as a recovery boundary.
 */
export function openShadeNetDatabase(): Promise<IDBDatabase> {
  if (databasePromise) return databasePromise;
  if (typeof indexedDB === "undefined") {
    return Promise.reject(new Error("ShadeNet local storage is unavailable in this environment."));
  }

  databasePromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (event) => {
      const db = request.result;
      const transaction = request.transaction!;
      let contentStore: IDBObjectStore;
      let binaryStore: IDBObjectStore;

      if (!db.objectStoreNames.contains(CONTENT_STORE)) {
        contentStore = db.createObjectStore(CONTENT_STORE, { keyPath: "contentHash" });
      } else {
        contentStore = transaction.objectStore(CONTENT_STORE);
      }
      if (!contentStore.indexNames.contains("type")) {
        contentStore.createIndex("type", "metadata.type", { unique: false });
      }
      if (!contentStore.indexNames.contains("subject")) {
        contentStore.createIndex("subject", "metadata.subject", { unique: false });
      }

      if (!db.objectStoreNames.contains(BINARY_CACHE_STORE)) {
        binaryStore = db.createObjectStore(BINARY_CACHE_STORE, { keyPath: "resourceId" });
      } else {
        binaryStore = transaction.objectStore(BINARY_CACHE_STORE);
      }
      if (!binaryStore.indexNames.contains("cachedAt")) {
        binaryStore.createIndex("cachedAt", "cachedAt", { unique: false });
      }

      if (!db.objectStoreNames.contains("research")) {
        const research = db.createObjectStore("research", { keyPath: "id" });
        research.createIndex("subject", "curriculum.subject", { unique: false });
        research.createIndex("ownerId", "ownerId", { unique: false });
        research.createIndex("savedAt", "savedAt", { unique: false });
        research.createIndex("lastUsedAt", "lastUsedAt", { unique: false });
      } else {
        const research = transaction.objectStore("research");
        if (!research.indexNames.contains("ownerId")) research.createIndex("ownerId", "ownerId", { unique: false });
      }

      // Version 1-3 used one ambiguous "resources" store. Copy by record
      // shape, not by its historical keyPath, and never delete source rows.
      if (db.objectStoreNames.contains("resources")) {
        const legacy = transaction.objectStore("resources");
        const cursorRequest = legacy.openCursor();
        cursorRequest.onsuccess = () => {
          const cursor = cursorRequest.result;
          if (!cursor) return;
          const value: unknown = cursor.value;
          try {
            if (isContentResource(value)) contentStore.put(value);
            if (isBinaryCacheRecord(value)) binaryStore.put(value);
          } catch {
            // Keep an unrecognized or malformed legacy row in place for review.
          }
          cursor.continue();
        };
      }

      // event.oldVersion is intentionally read to document that this path
      // handles both the old cache-first v1 database and store-first v3 DB.
      void (event as IDBVersionChangeEvent).oldVersion;
    };

    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => {
        db.close();
        databasePromise = null;
      };
      resolve(db);
    };
    request.onerror = () => {
      databasePromise = null;
      reject(request.error ?? new Error("Could not open ShadeNet local storage."));
    };
    request.onblocked = () => {
      databasePromise = null;
      reject(new Error("ShadeNet local storage upgrade is blocked by another open tab. Close other ShadeCode tabs and retry."));
    };
  });

  return databasePromise;
}
