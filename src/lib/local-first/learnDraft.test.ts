import { describe, expect, it, vi } from "vitest";
import { LEARN_DRAFT_ID, LEGACY_LEARN_DRAFT_KEY, readLearnDraft, saveLearnDraft } from "./learnDraft";
import type { WorkspaceJson, WorkspaceRecord } from "../storage/sqliteWorkspace";

class MemoryDraftStore {
  rows = new Map<string, WorkspaceRecord>();
  async get<T extends WorkspaceJson>(id: string) {
    return (this.rows.get(id) as WorkspaceRecord<T> | undefined) ?? null;
  }
  async put<T extends WorkspaceJson>(record: Omit<WorkspaceRecord<T>, "schemaVersion"> & { schemaVersion?: number }) {
    this.rows.set(record.id, { ...record, ownerId: "workspace:test", updatedAt: Date.now(), schemaVersion: 1 });
  }
}
function memoryStorage() {
  const values = new Map<string, string>();
  return {
    values,
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); },
  };
}

describe("workspace-backed Learn draft", () => {
  it("saves a draft in the workspace and keeps a legacy recovery copy", async () => {
    const store = new MemoryDraftStore();
    const storage = memoryStorage();
    await expect(saveLearnDraft({ subject: "Physics", topic: "Waves", mode: "guided" }, store, storage)).resolves.toBe("workspace");
    expect(store.rows.get(LEARN_DRAFT_ID)).toMatchObject({ entity: "learn-draft", payload: { subject: "Physics", topic: "Waves", mode: "guided" } });
    expect(JSON.parse(storage.values.get(LEGACY_LEARN_DRAFT_KEY)!)).toMatchObject({ subject: "Physics", topic: "Waves", mode: "guided" });
  });

  it("restores a workspace draft before the legacy copy", async () => {
    const store = new MemoryDraftStore();
    const storage = memoryStorage();
    await saveLearnDraft({ subject: "Maths", topic: "Differentiation", mode: "challenge" }, store, storage);
    storage.setItem(LEGACY_LEARN_DRAFT_KEY, JSON.stringify({ subject: "Physics", topic: "Old copy", mode: "standard" }));
    await expect(readLearnDraft(store, storage)).resolves.toMatchObject({ subject: "Maths", topic: "Differentiation", mode: "challenge" });
  });

  it("promotes a valid legacy draft without deleting its source", async () => {
    const store = new MemoryDraftStore();
    const storage = memoryStorage();
    storage.setItem(LEGACY_LEARN_DRAFT_KEY, JSON.stringify({ subject: "Computer Science", topic: "Algorithms", mode: "standard" }));
    await expect(readLearnDraft(store, storage)).resolves.toMatchObject({ subject: "Computer Science", topic: "Algorithms" });
    await vi.waitFor(() => expect(store.rows.has(LEARN_DRAFT_ID)).toBe(true));
    expect(storage.values.has(LEGACY_LEARN_DRAFT_KEY)).toBe(true);
  });

  it("falls back to the legacy copy when the workspace backend is unavailable", async () => {
    const store = new MemoryDraftStore();
    vi.spyOn(store, "put").mockRejectedValue(new Error("OPFS unavailable"));
    const storage = memoryStorage();
    await expect(saveLearnDraft({ subject: "Maths", topic: "Vectors", mode: "guided" }, store, storage)).resolves.toBe("fallback");
    expect(JSON.parse(storage.values.get(LEGACY_LEARN_DRAFT_KEY)!)).toMatchObject({ topic: "Vectors" });
  });

  it("ignores malformed legacy drafts", async () => {
    const storage = memoryStorage();
    storage.setItem(LEGACY_LEARN_DRAFT_KEY, JSON.stringify({ subject: 4, topic: "bad", mode: "fast" }));
    await expect(readLearnDraft(new MemoryDraftStore(), storage)).resolves.toBeNull();
  });
});
