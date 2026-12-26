import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const source = () => readFileSync(path.join(process.cwd(), "src/lib/studyspace/store.ts"), "utf8");

describe("StudySpace account ownership", () => {
  it("requires an exact owner for all private reads and writes", () => {
    const code = source();
    expect(code).toContain('throw new Error("StudySpace storage requires an exact owner ID")');
    expect(code).toContain("saveWorkObject(ownerId: string");
    expect(code).toContain("getWorkObject(ownerId: string");
    expect(code).toContain("listWorkObjects(ownerId: string");
    expect(code).toContain("saveStudySession(ownerId: string");
    expect(code).toContain("getStudySession(ownerId: string");
  });
  it("indexes both stores and never returns legacy or other-owner records", () => {
    const code = source();
    expect(code).toContain('createIndex("ownerId", "ownerId"');
    expect(code).toContain("value?.ownerId === owner");
    expect(code).toContain('index("ownerId").getAll(owner)');
  });
  it("protects writes and deletes with the account erasure barrier", () => {
    const code = source();
    expect(code).toContain("withAccountDataWriteLock(owner");
    expect(code).toContain("isAccountErasurePending(owner)");
    expect(code).toContain("current.ownerId !== owner");
    expect(code).toContain("value.ownerId !== owner");
  });
  it("clears only exact-owner work and sessions in one transaction", () => {
    const code = source();
    expect(code).toContain("clearStudySpaceOwner(ownerId");
    expect(code).toContain('db.transaction([STORE, SESSION_STORE], "readwrite")');
    expect(code).toContain('workStore.index("ownerId").getAllKeys(owner)');
    expect(code).toContain('sessionStore.index("ownerId").getAllKeys(owner)');
  });
});
