import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const source = () => readFileSync(path.join(process.cwd(), "src/lib/shadenet/store.ts"), "utf8");
const memory = () => readFileSync(path.join(process.cwd(), "src/lib/shadenet/research-memory.ts"), "utf8");

describe("ShadeNet saved research ownership", () => {
  it("uses owner-indexed records and composite owner/resource keys", () => {
    const code = source();
    expect(code).toContain('createIndex("ownerId", "ownerId"');
    expect(code).toContain('get(`${owner}:${resourceHash}`)');
    expect(code).toContain('index("ownerId").getAll(owner)');
    expect(code).toContain('get(`${owner}:${id}`)');
  });
  it("requires owner identity throughout the research-memory API", () => {
    const code = memory();
    expect(code).toContain("saveResearchMemory(\n  ownerId: string");
    expect(code).toContain("listResearchMemory(ownerId: string)");
    expect(code).toContain("deleteResearchMemory(ownerId: string");
    expect(code).toContain("searchResearchMemory(\n  ownerId: string");
    expect(code).toContain("buildResearchMemoryContext(\n  ownerId: string");
  });
  it("protects mutations and clears only saved research, not shared resources", () => {
    const code = source();
    expect(code).toContain("withAccountDataWriteLock(owner");
    expect(code).toContain("clearResearchOwner(ownerId");
    expect(code).toContain('store.index("ownerId").getAllKeys(owner)');
    expect(code).not.toContain('objectStore(STORE).clear()');
  });
});
