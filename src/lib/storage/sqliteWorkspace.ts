"use client";

export type WorkspaceJson =
  | null | boolean | number | string
  | WorkspaceJson[]
  | { [key: string]: WorkspaceJson };

export interface WorkspaceRecord<T extends WorkspaceJson = WorkspaceJson> {
  id: string;
  ownerId: string;
  entity: string;
  payload: T;
  updatedAt: number;
  schemaVersion: number;
}

export interface SQLiteWorkspaceHealth {
  engine: "sqlite-wasm";
  vfs: "opfs-sahpool";
  filename: string;
  sqliteVersion: string;
  recordCount: number;
  persistent: true;
}

type WorkerReply = { id: number; result?: unknown; error?: string };
type WorkerRequest =
  | { type: "put"; record: { id: string; ownerId: string; entity: string; payload: WorkspaceJson; updatedAt?: number } }
  | { type: "get"; ownerId: string; recordId: string }
  | { type: "list"; ownerId: string; entity?: string }
  | { type: "delete"; ownerId: string; recordId: string }
  | { type: "import"; ownerId: string; records: Array<{ id: string; entity: string; payload: WorkspaceJson; updatedAt: number; schemaVersion: number }> }
  | { type: "health" }
  | { type: "close" };

/**
 * Experimental file-backed workspace. This adapter is deliberately not wired
 * into production repositories until OPFS, recovery and migration tests pass.
 */
export class SQLiteWorkspace {
  private worker: Worker;
  private nextId = 0;
  private pending = new Map<number, { resolve: (value: unknown) => void; reject: (error: Error) => void }>();
  private closed = false;

  constructor() {
    if (typeof window === "undefined" || typeof Worker === "undefined") {
      throw new Error("The SQLite workspace is available only in a browser.");
    }
    this.worker = new Worker(new URL("./sqlite.worker.ts", import.meta.url), {
      type: "module",
      name: "shadecode-cortex-sqlite",
    });
    this.worker.addEventListener("message", (event: MessageEvent<WorkerReply>) => {
      const reply = event.data;
      const pending = this.pending.get(reply.id);
      if (!pending) return;
      this.pending.delete(reply.id);
      if (reply.error) pending.reject(new Error(reply.error));
      else pending.resolve(reply.result);
    });
    this.worker.addEventListener("error", (event) => {
      const error = new Error(event.message || "SQLite worker failed.");
      // A crashed worker cannot service a later close request. Mark it closed
      // and terminate immediately so repository initialization can recover.
      this.closed = true;
      this.worker.terminate();
      for (const pending of this.pending.values()) pending.reject(error);
      this.pending.clear();
    });
  }

  private request<T>(message: WorkerRequest): Promise<T> {
    if (this.closed) return Promise.reject(new Error("The SQLite workspace is closed."));
    const id = ++this.nextId;
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, { resolve: resolve as (value: unknown) => void, reject });
      this.worker.postMessage({ ...message, id });
    });
  }

  async put<T extends WorkspaceJson>(record: Omit<WorkspaceRecord<T>, "schemaVersion"> & { schemaVersion?: number }): Promise<void> {
    await this.request({ type: "put", record });
  }

  get<T extends WorkspaceJson>(ownerId: string, recordId: string): Promise<WorkspaceRecord<T> | null> {
    return this.request({ type: "get", ownerId, recordId });
  }

  list<T extends WorkspaceJson>(ownerId: string, entity?: string): Promise<WorkspaceRecord<T>[]> {
    return this.request({ type: "list", ownerId, ...(entity ? { entity } : {}) });
  }

  async delete(ownerId: string, recordId: string): Promise<boolean> {
    const result = await this.request<{ deleted: boolean }>({ type: "delete", ownerId, recordId });
    return result.deleted;
  }

  async importRecords(
    ownerId: string,
    records: Array<Omit<WorkspaceRecord, "ownerId">>,
  ): Promise<number> {
    const result = await this.request<{ imported: number }>({
      type: "import",
      ownerId,
      records: records.map((record) => ({
        id: record.id,
        entity: record.entity,
        payload: record.payload,
        updatedAt: record.updatedAt,
        schemaVersion: record.schemaVersion,
      })),
    });
    return result.imported;
  }

  health(): Promise<SQLiteWorkspaceHealth> {
    return this.request({ type: "health" });
  }

  async close(): Promise<void> {
    if (this.closed) return;
    try {
      await this.request({ type: "close" });
    } finally {
      this.closed = true;
      this.worker.terminate();
      for (const pending of this.pending.values()) pending.reject(new Error("The SQLite workspace was closed."));
      this.pending.clear();
    }
  }
}
