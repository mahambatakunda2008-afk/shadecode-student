import type { ShadeNetResource } from "./content";
import type { ShadeNetResearchRecord } from "./research-memory";
import { isAccountErasurePending, withAccountDataWriteLock } from "@/lib/offline/accountWriteBarrier";
import { CONTENT_STORE, openShadeNetDatabase } from "./database";

const STORE = CONTENT_STORE;
const RESEARCH_STORE = "research";

export class ShadeNetStore {
  private db: IDBDatabase | null = null;

  async init(): Promise<void> {
    if (this.db) return;
    this.db = await openShadeNetDatabase();
    this.db.addEventListener("versionchange", () => { this.db = null; });
  }

  async put<T>(resource: ShadeNetResource<T>): Promise<void> {
    await this.init();
    return new Promise((resolve, reject) => {
      const request = this.db!.transaction([STORE], "readwrite").objectStore(STORE).put(resource);
      request.onerror = () => reject(request.error);
      request.onsuccess = () => resolve();
    });
  }

  async get<T>(hash: string): Promise<ShadeNetResource<T> | null> {
    await this.init();
    return new Promise((resolve, reject) => {
      const request = this.db!.transaction([STORE], "readonly").objectStore(STORE).get(hash);
      request.onerror = () => reject(request.error);
      request.onsuccess = () => resolve(request.result ?? null);
    });
  }

  async has(hash: string): Promise<boolean> {
    return (await this.get(hash)) !== null;
  }

  async list(): Promise<ShadeNetResource[]> {
    await this.init();
    return new Promise((resolve, reject) => {
      const request = this.db!.transaction([STORE], "readonly").objectStore(STORE).getAll();
      request.onerror = () => reject(request.error);
      request.onsuccess = () => resolve(request.result || []);
    });
  }

  async saveResearch(ownerId: string, record: ShadeNetResearchRecord): Promise<void> {
    const owner = ownerId.trim();
    if (!owner || record.ownerId !== owner) throw new Error("ShadeNet research record owner mismatch");
    return withAccountDataWriteLock(owner, async () => {
    await this.init();
    return new Promise((resolve, reject) => {
      const transaction = this.db!.transaction([STORE, RESEARCH_STORE], "readwrite");
      transaction.objectStore(STORE).put(record.resource);
      const researchStore = transaction.objectStore(RESEARCH_STORE);
      const existing = researchStore.get(record.id);
      existing.onsuccess = () => {
        const current = existing.result as ShadeNetResearchRecord | undefined;
        if (current && current.ownerId !== owner) { transaction.abort(); return; }
        researchStore.put(record);
      };
      existing.onerror = () => transaction.abort();
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error ?? new Error("Research memory save was cancelled or the record belongs to another owner."));
    });
    });
  }

  async getResearch(ownerId: string, resourceHash: string): Promise<ShadeNetResearchRecord | null> {
    const owner = ownerId.trim();
    if (!owner) throw new Error("ShadeNet research memory requires an exact owner ID");
    if (isAccountErasurePending(owner)) return null;
    await this.init();
    return new Promise((resolve, reject) => {
      const request = this.db!.transaction([RESEARCH_STORE], "readonly").objectStore(RESEARCH_STORE).get(`${owner}:${resourceHash}`);
      request.onerror = () => reject(request.error);
      request.onsuccess = () => resolve(request.result ?? null);
    });
  }

  async listResearch(ownerId: string): Promise<ShadeNetResearchRecord[]> {
    const owner = ownerId.trim();
    if (!owner) throw new Error("ShadeNet research memory requires an exact owner ID");
    if (isAccountErasurePending(owner)) return [];
    await this.init();
    return new Promise((resolve, reject) => {
      const request = this.db!.transaction([RESEARCH_STORE], "readonly").objectStore(RESEARCH_STORE).index("ownerId").getAll(owner);
      request.onerror = () => reject(request.error);
      request.onsuccess = () => resolve(request.result || []);
    });
  }

  async deleteResearch(ownerId: string, id: string): Promise<void> {
    const owner = ownerId.trim();
    if (!owner) throw new Error("ShadeNet research memory requires an exact owner ID");
    return withAccountDataWriteLock(owner, async () => {
      await this.init();
      return new Promise((resolve, reject) => {
        const tx = this.db!.transaction([RESEARCH_STORE], "readwrite");
        const store = tx.objectStore(RESEARCH_STORE);
        const key = `${owner}:${id}`;
        const request = store.get(key);
        request.onsuccess = () => { if ((request.result as ShadeNetResearchRecord | undefined)?.ownerId === owner) store.delete(key); };
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error ?? new Error("Research memory deletion was aborted"));
      });
    });
  }

  async markResearchUsed(ownerId: string, id: string): Promise<void> {
    const owner = ownerId.trim();
    if (!owner) throw new Error("ShadeNet research memory requires an exact owner ID");
    return withAccountDataWriteLock(owner, async () => {
    await this.init();
    return new Promise((resolve, reject) => {
      const transaction = this.db!.transaction([RESEARCH_STORE], "readwrite");
      const store = transaction.objectStore(RESEARCH_STORE);
      const request = store.get(`${owner}:${id}`);
      request.onsuccess = () => {
        const record = request.result as ShadeNetResearchRecord | undefined;
        if (record?.ownerId === owner) store.put({ ...record, useCount: record.useCount + 1, lastUsedAt: new Date().toISOString(), updatedAt: new Date().toISOString() });
      };
      request.onerror = () => reject(request.error);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error ?? new Error("Research memory usage update was cancelled."));
    });
    });
  }

  async clearResearchOwner(ownerId: string): Promise<number> {
    const owner = ownerId.trim();
    if (!owner) throw new Error("ShadeNet research memory requires an exact owner ID");
    await this.init();
    return new Promise((resolve, reject) => {
      const tx = this.db!.transaction([RESEARCH_STORE], "readwrite");
      const store = tx.objectStore(RESEARCH_STORE);
      const request = store.index("ownerId").getAllKeys(owner);
      let keys: IDBValidKey[] = [];
      request.onsuccess = () => { keys = request.result; for (const key of keys) store.delete(key); };
      tx.oncomplete = () => resolve(keys.length);
      tx.onerror = () => reject(tx.error ?? new Error("Could not erase ShadeNet research memory"));
      tx.onabort = () => reject(tx.error ?? new Error("ShadeNet research erasure was aborted"));
    });
  }
}

export const shadeNetStore = new ShadeNetStore();
