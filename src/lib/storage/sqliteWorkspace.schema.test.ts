import { describe, expect, it } from "vitest";
import { SQLITE_WORKSPACE_SCHEMA_SQL, SQLITE_WORKSPACE_SCHEMA_VERSION } from "./sqliteSchema";

describe("SQLite workspace schema contract", () => {
  it("defines a versioned owner-scoped record table", () => {
    expect(SQLITE_WORKSPACE_SCHEMA_VERSION).toBe(1);
    expect(SQLITE_WORKSPACE_SCHEMA_SQL).toContain("id TEXT PRIMARY KEY NOT NULL");
    expect(SQLITE_WORKSPACE_SCHEMA_SQL).toContain("owner_id TEXT NOT NULL");
    expect(SQLITE_WORKSPACE_SCHEMA_SQL).toContain("payload_json TEXT NOT NULL");
    expect(SQLITE_WORKSPACE_SCHEMA_SQL).toContain("schema_version INTEGER NOT NULL");
  });

  it("indexes the two core local workspace access patterns", () => {
    expect(SQLITE_WORKSPACE_SCHEMA_SQL).toContain("ON workspace_records(owner_id, entity)");
    expect(SQLITE_WORKSPACE_SCHEMA_SQL).toContain("ON workspace_records(owner_id, updated_at)");
  });

  it("keeps application metadata in the same database file", () => {
    expect(SQLITE_WORKSPACE_SCHEMA_SQL).toContain("CREATE TABLE IF NOT EXISTS workspace_meta");
  });
});
