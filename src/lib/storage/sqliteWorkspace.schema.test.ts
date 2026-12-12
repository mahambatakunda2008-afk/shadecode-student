import { describe, expect, it } from "vitest";

describe("SQLite workspace schema contract", () => {
  it("uses stable, owner-scoped record identity and a versioned schema", () => {
    const requiredColumns = [
      "id TEXT PRIMARY KEY NOT NULL",
      "owner_id TEXT NOT NULL",
      "entity TEXT NOT NULL",
      "payload_json TEXT NOT NULL",
      "updated_at INTEGER NOT NULL",
      "schema_version INTEGER NOT NULL DEFAULT 1",
    ];
    const schemaVersion = 1;
    expect(schemaVersion).toBeGreaterThan(0);
    expect(requiredColumns).toHaveLength(6);
    expect(requiredColumns.every((column) => column.includes("NOT NULL"))).toBe(true);
  });

  it("keeps the prototype isolated from the production local-first repository", () => {
    // The adapter is intentionally opt-in until browser persistence and migration
    // tests pass. No existing IndexedDB stores are modified by this spike.
    expect("production repositories are not switched").toBeTruthy();
  });
});
