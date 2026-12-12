import { SQLiteWorkspace, type WorkspaceJson } from "../src/lib/storage/sqliteWorkspace";

declare global {
  interface Window {
    __storageTest?: {
      open(): Promise<unknown>;
      health(): Promise<unknown>;
      put(record: { id: string; ownerId: string; entity: string; payload: WorkspaceJson }): Promise<void>;
      get(ownerId: string, id: string): Promise<unknown>;
      list(ownerId: string, entity?: string): Promise<unknown>;
      delete(ownerId: string, id: string): Promise<boolean>;
      close(): Promise<void>;
    };
  }
}

let workspace: SQLiteWorkspace | null = null;

window.__storageTest = {
  async open() {
    if (!workspace) workspace = new SQLiteWorkspace();
    try {
      return await workspace.health();
    } catch (error) {
      // A worker that failed to acquire the lock cannot become healthy later.
      // Dispose it so the next explicit retry starts a fresh worker.
      const failed = workspace;
      workspace = null;
      await failed.close().catch(() => undefined);
      throw error;
    }
  },
  async health() {
    if (!workspace) throw new Error("Workspace has not been opened.");
    return workspace.health();
  },
  async put(record) {
    if (!workspace) throw new Error("Workspace has not been opened.");
    await workspace.put({ ...record, updatedAt: Date.now() });
  },
  async get(ownerId, id) {
    if (!workspace) throw new Error("Workspace has not been opened.");
    return workspace.get(ownerId, id);
  },
  async list(ownerId, entity) {
    if (!workspace) throw new Error("Workspace has not been opened.");
    return workspace.list(ownerId, entity);
  },
  async delete(ownerId, id) {
    if (!workspace) throw new Error("Workspace has not been opened.");
    return workspace.delete(ownerId, id);
  },
  async close() {
    if (!workspace) return;
    const current = workspace;
    workspace = null;
    await current.close();
  },
};

document.querySelector("#status")!.textContent = "Harness loaded";
