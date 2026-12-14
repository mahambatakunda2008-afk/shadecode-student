/// <reference lib="webworker" />
import sqlite3InitModule from "@sqlite.org/sqlite-wasm";
import { SQLITE_WORKSPACE_SCHEMA_SQL, SQLITE_WORKSPACE_SCHEMA_VERSION, SQLITE_WORKSPACE_V1_TO_V2_MIGRATION } from "./sqliteSchema";

type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
type RecordRow = { id: string; owner_id: string; entity: string; payload_json: string; updated_at: number; schema_version: number };
type RequestMessage =
  | { id: number; type: "put"; record: { id: string; ownerId: string; entity: string; payload: JsonValue; updatedAt?: number } }
  | { id: number; type: "get"; ownerId: string; recordId: string }
  | { id: number; type: "list"; ownerId: string; entity?: string }
  | { id: number; type: "delete"; ownerId: string; recordId: string }
  | { id: number; type: "import"; ownerId: string; records: Array<{ id: string; entity: string; payload: JsonValue; updatedAt: number; schemaVersion: number }> }
  | { id: number; type: "health" }
  | { id: number; type: "close" };

type SqliteDb = {
  exec(sql: string, options?: { bind?: unknown[]; rowMode?: "object"; resultRows?: unknown[] }): unknown;
  selectValue(sql: string, bind?: unknown): unknown;
  selectObject(sql: string, bind?: unknown): Record<string, unknown> | undefined;
  selectObjects(sql: string, bind?: unknown): Record<string, unknown>[];
  changes(total?: boolean, sixtyFour?: boolean): number;
  close(): void;
  filename: string;
};
type Pool = { OpfsSAHPoolDb: new (filename: string) => SqliteDb };

const worker = self as DedicatedWorkerGlobalScope;
let db: SqliteDb | null = null;
let pool: Pool | null = null;
let releaseDatabaseLock: (() => void) | null = null;
let closeRequestId: number | null = null;
let openError: string | null = null;

const opened = new Promise<void>((resolve) => {
  void (async () => {
    try {
      if (!("locks" in navigator) || !navigator.locks) {
        throw new Error("This browser does not support cross-tab storage locking.");
      }
      const initModule = sqlite3InitModule as unknown as () => Promise<any>;
      const sqlite3 = await initModule();
      await navigator.locks.request("shadecode-cortex-opfs-database", { mode: "exclusive", ifAvailable: true }, async (lock) => {
        if (!lock) throw new Error("The local workspace is already open in another tab. Close the other tab and retry.");
        const installed = await sqlite3.installOpfsSAHPoolVfs({
          directory: "shadecode-cortex-sahpool",
          initialCapacity: 8,
          preserveOnInitFailure: true,
        });
        pool = installed as Pool;
        db = new pool!.OpfsSAHPoolDb("/cortex.db");
        const currentSchemaVersion = Number(db.selectValue("PRAGMA user_version") ?? 0);
        if (currentSchemaVersion > SQLITE_WORKSPACE_SCHEMA_VERSION) {
          throw new Error("The local workspace was created by a newer app version.");
        }
        const hasRecordsTable = db.selectValue(
          "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'workspace_records'",
        ) !== undefined;
        if (currentSchemaVersion === 1 || (currentSchemaVersion === 0 && hasRecordsTable)) {
          db.exec("BEGIN IMMEDIATE");
          try {
            for (const statement of SQLITE_WORKSPACE_V1_TO_V2_MIGRATION) db.exec(statement);
            db.exec("COMMIT");
          } catch (error) {
            try { db.exec("ROLLBACK"); } catch {}
            throw error;
          }
        }
        db.exec(SQLITE_WORKSPACE_SCHEMA_SQL);
        if (currentSchemaVersion < SQLITE_WORKSPACE_SCHEMA_VERSION) {
          db.exec("PRAGMA user_version = " + SQLITE_WORKSPACE_SCHEMA_VERSION);
        }
        resolve();
        await new Promise<void>((release) => { releaseDatabaseLock = release; });
        db.close();
        db = null;
      });
      // Acknowledge close only after the lock request has fully settled.
      if (closeRequestId !== null) {
        worker.postMessage({ id: closeRequestId, result: { closed: true } });
        closeRequestId = null;
      }
    } catch (error) {
      openError = error instanceof Error ? error.message : String(error);
      resolve();
    }
  })();
});

function requireDb(): SqliteDb {
  if (openError) throw new Error(openError);
  if (!db) throw new Error("The local SQLite workspace is not open.");
  return db;
}

function reply(id: number, result?: unknown, error?: string) {
  worker.postMessage(error ? { id, error } : { id, result });
}

worker.addEventListener("message", (event: MessageEvent<RequestMessage>) => {
  const message = event.data;
  void opened.then(() => {
    try {
      const database = requireDb();
      switch (message.type) {
        case "put": {
          const { record } = message;
          if (!record.id || !record.ownerId || !record.entity) throw new Error("Record identity is incomplete.");
          const payload = JSON.stringify(record.payload);
          database.exec(
            `INSERT INTO workspace_records (id, owner_id, entity, payload_json, updated_at, schema_version)
             VALUES (?, ?, ?, ?, ?, 1)
             ON CONFLICT(owner_id, id) DO UPDATE SET
               entity = excluded.entity,
               payload_json = excluded.payload_json,
               updated_at = excluded.updated_at,
               schema_version = excluded.schema_version`,
            { bind: [record.id, record.ownerId, record.entity, payload, record.updatedAt ?? Date.now()] },
          );
          reply(message.id, { saved: true });
          break;
        }
        case "get": {
          if (!message.ownerId || !message.recordId) throw new Error("Workspace owner and record ID are required.");
          const row = database.selectObject(
            "SELECT id, owner_id, entity, payload_json, updated_at, schema_version FROM workspace_records WHERE id = ? AND owner_id = ?",
            [message.recordId, message.ownerId],
          ) as RecordRow | undefined;
          reply(message.id, row ? {
            id: row.id, ownerId: row.owner_id, entity: row.entity,
            payload: JSON.parse(row.payload_json), updatedAt: row.updated_at,
            schemaVersion: row.schema_version,
          } : null);
          break;
        }
        case "list": {
          if (!message.ownerId) throw new Error("Workspace owner is required.");
          const rows = (message.entity
            ? database.selectObjects(
                "SELECT id, owner_id, entity, payload_json, updated_at, schema_version FROM workspace_records WHERE owner_id = ? AND entity = ? ORDER BY updated_at DESC",
                [message.ownerId, message.entity],
              )
            : database.selectObjects(
                "SELECT id, owner_id, entity, payload_json, updated_at, schema_version FROM workspace_records WHERE owner_id = ? ORDER BY updated_at DESC",
                [message.ownerId],
              )) as RecordRow[];
          reply(message.id, rows.map((row) => ({
            id: row.id, ownerId: row.owner_id, entity: row.entity,
            payload: JSON.parse(row.payload_json), updatedAt: row.updated_at,
            schemaVersion: row.schema_version,
          })));
          break;
        }
        case "delete":
          if (!message.ownerId || !message.recordId) throw new Error("Workspace owner and record ID are required.");
          database.exec("DELETE FROM workspace_records WHERE id = ? AND owner_id = ?", { bind: [message.recordId, message.ownerId] });
          reply(message.id, { deleted: database.changes() > 0 });
          break;
        case "import": {
          if (!message.ownerId || !Array.isArray(message.records) || message.records.length > 50000) {
            throw new Error("Workspace backup exceeds the supported record limit.");
          }
          const existingCount = Number(database.selectValue(
            "SELECT COUNT(*) FROM workspace_records WHERE owner_id = ?",
            [message.ownerId],
          ) ?? 0);
          if (existingCount !== 0) {
            throw new Error("Restore requires a new, empty workspace. Existing learner data was not changed.");
          }
          const ids = new Set<string>();
          for (const record of message.records) {
            if (!record.id || record.id.length > 512 || !record.entity || record.entity.length > 128 ||
                !Number.isFinite(record.updatedAt) || record.updatedAt < 0 || record.schemaVersion !== 1 ||
                ids.has(record.id)) {
              throw new Error("Workspace backup contains an invalid or duplicate record.");
            }
            ids.add(record.id);
          }
          database.exec("BEGIN IMMEDIATE");
          try {
            for (const record of message.records) {
              database.exec(
                "INSERT INTO workspace_records (id, owner_id, entity, payload_json, updated_at, schema_version) VALUES (?, ?, ?, ?, ?, ?)",
                { bind: [record.id, message.ownerId, record.entity, JSON.stringify(record.payload), record.updatedAt, record.schemaVersion] },
              );
            }
            database.exec("COMMIT");
          } catch (error) {
            try { database.exec("ROLLBACK"); } catch {}
            throw error;
          }
          reply(message.id, { imported: message.records.length });
          break;
        }
        case "health":
          reply(message.id, {
            engine: "sqlite-wasm",
            vfs: "opfs-sahpool",
            filename: database.filename,
            sqliteVersion: database.selectValue("SELECT sqlite_version()"),
            recordCount: database.selectValue("SELECT COUNT(*) FROM workspace_records"),
            persistent: true,
          });
          break;
        case "close":
          if (!releaseDatabaseLock) throw new Error("The SQLite database lock cannot be released.");
          closeRequestId = message.id;
          releaseDatabaseLock();
          break;
      }
    } catch (error) {
      reply(message.id, undefined, error instanceof Error ? error.message : String(error));
    }
  });
});

export {};
