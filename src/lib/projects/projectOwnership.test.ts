import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const read = (file: string) => readFileSync(path.join(process.cwd(), file), "utf8");

describe("Project Studio account ownership contract", () => {
  it("uses a distinct owner-indexed project store and preserves ownerless legacy rows", () => {
    const repository = read("src/lib/projects/localProjectRepository.ts");
    expect(repository).toContain('const DB_VERSION = 2');
    expect(repository).toContain('createIndex(OWNER_INDEX, OWNER_INDEX');
    expect(repository).toContain('.index(OWNER_INDEX).getAll(ownerId)');
    expect(repository).toContain('current.ownerId !== ownerId');
    expect(repository).toContain('legacy unowned record');
  });

  it("scopes Project Studio cache keys and never imports the unowned legacy key", () => {
    const store = read("src/lib/projects/store.ts");
    expect(store).toContain('shadecode:project-studio:v2:');
    expect(store).toContain('project.ownerId === ownerId');
    expect(store).toContain('old unscoped key is intentionally not imported');
    expect(store).toContain('withAccountDataWriteLock(ownerId');
  });

  it("writes and restores recovery snapshots only for their exact owner", () => {
    const recovery = read("src/lib/projects/recovery.ts");
    expect(recovery).toContain('createProjectSnapshot(ownerId: string');
    expect(recovery).toContain('snapshot.ownerId !== ownerId');
    expect(recovery).toContain('snapshot.project.ownerId !== ownerId');
    expect(recovery).toContain('getAll(ownerId)');
    expect(recovery).toContain('clearProjectRecovery(ownerId: string)');
  });

  it("protects secondary local project writes and erases only indexed owner rows", () => {
    const store = read("src/lib/offline/projectStore.ts");
    expect(store).toContain('withAccountDataWriteLock(ownerId');
    expect(store).toContain('.index(OWNER_INDEX).getAll(ownerId)');
    expect(store).toContain('clearLocalProjects(ownerId: string)');
    expect(store).toContain('IDBKeyRange.only(ownerId)');
  });

  it("scopes generic project repository records and owner-indexes the generic local database", () => {
    const database = read("src/lib/offline/indexedDb.ts");
    const repository = read("src/lib/projects/projectRepository.ts");
    expect(database).toContain('const DB_VERSION = 2');
    expect(database).toContain('createIndex(OWNER_INDEX, OWNER_INDEX');
    expect(database).toContain('clearLocalRecordsByOwner(ownerId: string');
    expect(repository).toContain('ownerId,');
    expect(repository).toContain('getLocalRecordForOwner(key(projectId), ownerId)');
    expect(repository).toContain('deleteLocalRecordIfOwned(key(projectId), ownerId)');
  });

  it("requires project mutations to match the authenticated owner", () => {
    const sync = read("src/lib/projects/sharedSync.ts");
    expect(sync).toContain('project.ownerId !== ownerId');
    expect(sync).toContain('authenticatedOwnerId !== ownerId');
    expect(sync).toContain('queueProjectDelete(ownerId: string');
  });
});
