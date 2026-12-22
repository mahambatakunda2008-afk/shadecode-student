import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const source = () => readFileSync(path.join(process.cwd(), "src/lib/shadenet/store.ts"), "utf8");
const memory = () => readFileSync(path.join(process.cwd(), "src/lib/shadenet/research-memory.ts"), "utf8");

describe("ShadeNet saved research ownership", () => {
  it("uses owner-indexed records and composite owner/resource keys", () => {
    const code = source();
    const database = readFileSync(path.join(process.cwd(), "src/lib/shadenet/database.ts"), "utf8");
    expect(database).toContain('research.createIndex("ownerId", "ownerId"');
    expect(code).toContain('get(`${owner}:${resourceHash}`)');
    expect(code).toContain('index("ownerId").getAll(owner)');
    expect(code).toContain('get(`${owner}:${id}`)');
  });
  it("requires owner identity throughout the research-memory API", () => {
    const code = memory();
    expect(code).toContain("saveResearchMemory(\\n  ownerId: string");
    expect(code).toContain("listResearchMemory(ownerId: string)");
    expect(code).toContain("deleteResearchMemory(ownerId: string");
    expect(code).toContain("searchResearchMemory(\\n  ownerId: string");
    expect(code).toContain("buildResearchMemoryContext(\\n  ownerId: string");
  });
  it("protects mutations and clears only saved research, not shared resources", () => {
    const code = source();
    expect(code).toContain("withAccountDataWriteLock(owner");
    expect(code).toContain("clearResearchOwner(ownerId");
    expect(code).toContain('store.index("ownerId").getAllKeys(owner)');
    expect(code).not.toContain('objectStore(STORE).clear()');
  });
});


describe("ShadeNet IndexedDB schema migration", () => {
  it("uses separate content and binary stores with one shared database opener", () => {
    const database = readFileSync(path.join(process.cwd(), "src/lib/shadenet/database.ts"), "utf8");
    const store = source();
    const cache = readFileSync(path.join(process.cwd(), "src/lib/shadenet/cache.ts"), "utf8");
    expect(database).toContain('const DB_VERSION = 4');
    expect(database).toContain('createObjectStore(CONTENT_STORE, { keyPath: "contentHash" })');
    expect(database).toContain('createObjectStore(BINARY_CACHE_STORE, { keyPath: "resourceId" })');
    expect(database).toContain('createObjectStore("research", { keyPath: "id" })');
    expect(database).toContain('legacy.openCursor()');
    expect(database).toContain('if (isContentResource(value)) contentStore.put(value)');
    expect(database).toContain('if (isBinaryCacheRecord(value)) binaryStore.put(value)');
    expect(database).not.toContain('legacy.clear()');
    expect(database).not.toContain('deleteObjectStore("resources")');
    expect(store).toContain('import { CONTENT_STORE, openShadeNetDatabase } from "./database"');
    expect(cache).toContain('import { BINARY_CACHE_STORE, openShadeNetDatabase } from "./database"');
    expect(store).not.toContain('const DB_VERSION = 3');
    expect(cache).not.toContain('const DB_VERSION = 1');
  });
});
