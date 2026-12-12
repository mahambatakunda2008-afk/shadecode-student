export const SQLITE_WORKSPACE_SCHEMA_VERSION = 1;

export const SQLITE_WORKSPACE_SCHEMA_SQL = `
  PRAGMA foreign_keys = ON;
  CREATE TABLE IF NOT EXISTS workspace_records (
    id TEXT PRIMARY KEY NOT NULL,
    owner_id TEXT NOT NULL,
    entity TEXT NOT NULL,
    payload_json TEXT NOT NULL,
    updated_at INTEGER NOT NULL,
    schema_version INTEGER NOT NULL DEFAULT 1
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
