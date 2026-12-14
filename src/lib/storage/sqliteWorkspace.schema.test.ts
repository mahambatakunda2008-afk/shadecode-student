import { describe, expect, it } from "vitest";
import { SQLITE_WORKSPACE_SCHEMA_SQL, SQLITE_WORKSPACE_SCHEMA_VERSION, SQLITE_WORKSPACE_V1_TO_V2_MIGRATION } from "./sqliteSchema";

describe("SQLite workspace schema contract", () => {
  it("defines a versioned owner-scoped record table", () => {
    expect(SQLITE_WORKSPACE_SCHEMA_VERSION).toBe(2);
    expect(SQLITE_WORKSPACE_SCHEMA_SQL).toContain("PRIMARY KEY (owner_id, id)");
    expect(SQLITE_WORKSPACE_SCHEMA_SQL).toContain("id TEXT NOT NULL");
    expect(SQLITE_WORKSPACE_SCHEMA_SQL).toContain("owner_id TEXT NOT NULL");
    expect(SQLITE_WORKSPACE_SCHEMA_SQL).toContain("payload_json TEXT NOT NULL");
    expect(SQLITE_WORKSPACE_SCHEMA_SQL).toContain("schema_version INTEGER NOT NULL");
  });

  it("migrates version-one records transactionally to composite owner keys", () => {
    expect(SQLITE_WORKSPACE_V1_TO_V2_MIGRATION[0]).toContain("PRIMARY KEY (owner_id, id)");
    expect(SQLITE_WORKSPACE_V1_TO_V2_MIGRATION[1]).toContain("SELECT id, owner_id, entity, payload_json, updated_at, schema_version FROM workspace_records");
    expect(SQLITE_WORKSPACE_V1_TO_V2_MIGRATION).toContain("DROP TABLE workspace_records");
    expect(SQLITE_WORKSPACE_V1_TO_V2_MIGRATION).toContain("ALTER TABLE workspace_records_v2 RENAME TO workspace_records");
  });

  it("indexes the two core local workspace access patterns", () => {
    expect(SQLITE_WORKSPACE_SCHEMA_SQL).toContain("ON workspace_records(owner_id, entity)");
    expect(SQLITE_WORKSPACE_SCHEMA_SQL).toContain("ON workspace_records(owner_id, updated_at)");
  });

  it("keeps application metadata in the same database file", () => {
    expect(SQLITE_WORKSPACE_SCHEMA_SQL).toContain("CREATE TABLE IF NOT EXISTS workspace_meta");
  });
});
