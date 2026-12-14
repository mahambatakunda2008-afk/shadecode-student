export const SQLITE_WORKSPACE_SCHEMA_VERSION = 2;

export const SQLITE_WORKSPACE_V1_TO_V2_MIGRATION = [
  `CREATE TABLE workspace_records_v2 (
    id TEXT NOT NULL,
    owner_id TEXT NOT NULL,
    entity TEXT NOT NULL,
    payload_json TEXT NOT NULL,
    updated_at INTEGER NOT NULL,
    schema_version INTEGER NOT NULL DEFAULT 1,
    PRIMARY KEY (owner_id, id)
  )`,
  `INSERT INTO workspace_records_v2 (id, owner_id, entity, payload_json, updated_at, schema_version)
   SELECT id, owner_id, entity, payload_json, updated_at, schema_version FROM workspace_records`,
  "DROP TABLE workspace_records",
  "ALTER TABLE workspace_records_v2 RENAME TO workspace_records",
  "CREATE INDEX idx_workspace_owner_entity ON workspace_records(owner_id, entity)",
  "CREATE INDEX idx_workspace_owner_updated ON workspace_records(owner_id, updated_at)",
] as const;

export const SQLITE_WORKSPACE_SCHEMA_SQL = `
  PRAGMA foreign_keys = ON;
  CREATE TABLE IF NOT EXISTS workspace_records (
    id TEXT NOT NULL,
    owner_id TEXT NOT NULL,
    entity TEXT NOT NULL,
    payload_json TEXT NOT NULL,
    updated_at INTEGER NOT NULL,
    schema_version INTEGER NOT NULL DEFAULT 1,
    PRIMARY KEY (owner_id, id)
  );
  CREATE INDEX IF NOT EXISTS idx_workspace_owner_entity
    ON workspace_records(owner_id, entity);
  CREATE INDEX IF NOT EXISTS idx_workspace_owner_updated
    ON workspace_records(owner_id, updated_at);
  CREATE TABLE IF NOT EXISTS workspace_meta (
    key TEXT PRIMARY KEY NOT NULL,
    value TEXT NOT NULL
  );
`;
