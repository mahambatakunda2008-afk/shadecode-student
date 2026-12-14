import { afterEach, describe, expect, it, vi } from "vitest";
import { LocalWorkspaceStore, type LocalWorkspaceBackend } from "./workspaceStore";
import type { WorkspaceJson, WorkspaceRecord } from "../storage/sqliteWorkspace";

class MemoryBackend implements LocalWorkspaceBackend {
  rows = new Map<string, WorkspaceRecord>();
  closed = false;
  async health() { return { persistent: true }; }
  async put<T extends WorkspaceJson>(record: Omit<WorkspaceRecord<T>, "schemaVersion"> & { schemaVersion?: number }) {
    this.rows.set(`${record.ownerId}:${record.id}`, { ...record, schemaVersion: 1 });
  }
  async get<T extends WorkspaceJson>(ownerId: string, id: string) {
    const row = this.rows.get(`${ownerId}:${id}`);
    return row ? row as WorkspaceRecord<T> : null;
  }
  async list<T extends WorkspaceJson>(ownerId: string, entity?: string) {
    return [...this.rows.values()].filter(row => row.ownerId === ownerId && (!entity || row.entity === entity)) as WorkspaceRecord<T>[];
  }
  async delete(ownerId: string, id: string) {
    return this.rows.delete(`${ownerId}:${id}`);
  }
  async importRecords(ownerId: string, records: Array<Omit<WorkspaceRecord, "ownerId">>) {
    if ([...this.rows.values()].some((row) => row.ownerId === ownerId)) {
      throw new Error("Restore destination must be empty.");
    }
    const ids = new Set<string>();
    for (const record of records) {
      if (!record.id || !record.entity || ids.has(record.id) || record.schemaVersion !== 1) {
        throw new Error("Invalid import record.");
      }
      ids.add(record.id);
    }
    for (const record of records) this.rows.set(`${ownerId}:${record.id}`, { ...record, ownerId });
    return records.length;
  }
  async close() { this.closed = true; }
}

afterEach(() => vi.restoreAllMocks());

describe("LocalWorkspaceStore", () => {
  it("writes records under the active workspace, never an account ID", async () => {
    const backend = new MemoryBackend();
    const store = new LocalWorkspaceStore({
      resolveWorkspaceId: () => "workspace:learner-a",
      createBackend: () => backend,
    });
    await store.put({ id: "notes:1", entity: "notes", payload: { text: "Saved offline" } });
    expect(await store.get("notes:1")).toMatchObject({
      ownerId: "workspace:learner-a",
      entity: "notes",
      payload: { text: "Saved offline" },
    });
  });

  it("does not expose another workspace's records", async () => {
    const backend = new MemoryBackend();
    const learnerA = new LocalWorkspaceStore({ resolveWorkspaceId: () => "workspace:a", createBackend: () => backend });
    const learnerB = new LocalWorkspaceStore({ resolveWorkspaceId: () => "workspace:b", createBackend: () => backend });
    await learnerA.put({ id: "same-id", entity: "notes", payload: "A" });
    await learnerB.put({ id: "same-id", entity: "notes", payload: "B" });
    expect(await learnerA.get("same-id")).toMatchObject({ payload: "A" });
    expect(await learnerB.get("same-id")).toMatchObject({ payload: "B" });
    expect(await learnerA.list()).toHaveLength(1);
    expect(await learnerB.list()).toHaveLength(1);
    expect(await learnerA.delete("same-id")).toBe(true);
    expect(await learnerB.get("same-id")).toMatchObject({ payload: "B" });
  });

  it("rejects missing or non-workspace identity before opening storage", async () => {
    const createBackend = vi.fn(() => new MemoryBackend());
    const store = new LocalWorkspaceStore({ resolveWorkspaceId: () => "account-user-123", createBackend });
    await expect(store.put({ id: "x", entity: "notes", payload: null })).rejects.toThrow(/workspace/i);
    expect(createBackend).not.toHaveBeenCalled();
  });

  it("imports a validated backup atomically under the active workspace owner", async () => {
    const backend = new MemoryBackend();
    const store = new LocalWorkspaceStore({
      resolveWorkspaceId: () => "workspace:restored",
      createBackend: () => backend,
    });
    const imported = await store.importRecords([{
      id: "lesson-note:1",
      entity: "lesson-note",
      payload: { content: "Recovered" },
      updatedAt: 123,
      schemaVersion: 1,
    }]);
    expect(imported).toBe(1);
    expect(await store.get("lesson-note:1")).toMatchObject({
      ownerId: "workspace:restored",
      payload: { content: "Recovered" },
    });
  });

  it("refuses to import into a non-empty workspace without changing it", async () => {
    const backend = new MemoryBackend();
    const store = new LocalWorkspaceStore({
      resolveWorkspaceId: () => "workspace:existing",
      createBackend: () => backend,
    });
    await store.put({ id: "existing", entity: "lesson-note", payload: { content: "Keep me" } });
    await expect(store.importRecords([{
      id: "incoming",
      entity: "lesson-note",
      payload: { content: "Do not overwrite" },
      updatedAt: 456,
      schemaVersion: 1,
    }])).rejects.toThrow(/empty/i);
    expect(await store.list()).toHaveLength(1);
    expect(await store.get("existing")).toMatchObject({ payload: { content: "Keep me" } });
  });

  it("closes and recreates a failed backend on a later attempt", async () => {
    const broken = new MemoryBackend();
    broken.health = async () => { throw new Error("OPFS unavailable"); };
    const healthy = new MemoryBackend();
    const createBackend = vi.fn().mockReturnValueOnce(broken).mockReturnValueOnce(healthy);
    const store = new LocalWorkspaceStore({ resolveWorkspaceId: () => "workspace:a", createBackend });
    await expect(store.list()).rejects.toThrow("OPFS unavailable");
    expect(broken.closed).toBe(true);
    await store.put({ id: "ok", entity: "notes", payload: null });
    expect(await store.get("ok")).not.toBeNull();
    expect(createBackend).toHaveBeenCalledTimes(2);
  });
});
