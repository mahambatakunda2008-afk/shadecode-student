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
const singleWorkspace = { workspaceId: "workspace:test", workspaceCount: 1 };

describe("workspace-backed Learn draft", () => {
  it("saves a draft in the workspace and keeps a single-workspace recovery copy", async () => {
    const store = new MemoryDraftStore();
    const storage = memoryStorage();
    await expect(saveLearnDraft({ subject: "Physics", topic: "Waves", mode: "guided" }, store, storage, singleWorkspace)).resolves.toBe("workspace");
    expect(store.rows.get(LEARN_DRAFT_ID)).toMatchObject({ entity: "learn-draft", payload: { subject: "Physics", topic: "Waves", mode: "guided" } });
    expect(JSON.parse(storage.values.get(LEGACY_LEARN_DRAFT_KEY)!)).toMatchObject({ subject: "Physics", topic: "Waves", mode: "guided" });
    expect(storage.values.has(`${LEGACY_LEARN_DRAFT_KEY}:workspace:test`)).toBe(true);
  });

  it("restores a workspace draft before any compatibility copy", async () => {
    const store = new MemoryDraftStore();
    const storage = memoryStorage();
    await saveLearnDraft({ subject: "Maths", topic: "Differentiation", mode: "challenge" }, store, storage, singleWorkspace);
    storage.setItem(LEGACY_LEARN_DRAFT_KEY, JSON.stringify({ subject: "Physics", topic: "Old copy", mode: "standard" }));
    await expect(readLearnDraft(store, storage, singleWorkspace)).resolves.toMatchObject({ subject: "Maths", topic: "Differentiation", mode: "challenge" });
  });

  it("promotes a valid legacy draft without deleting its source when ownership is unambiguous", async () => {
    const store = new MemoryDraftStore();
    const storage = memoryStorage();
    storage.setItem(LEGACY_LEARN_DRAFT_KEY, JSON.stringify({ subject: "Computer Science", topic: "Algorithms", mode: "standard" }));
    await expect(readLearnDraft(store, storage, singleWorkspace)).resolves.toMatchObject({ subject: "Computer Science", topic: "Algorithms" });
    await vi.waitFor(() => expect(store.rows.has(LEARN_DRAFT_ID)).toBe(true));
    expect(storage.values.has(LEGACY_LEARN_DRAFT_KEY)).toBe(true);
    expect(storage.values.has(`${LEGACY_LEARN_DRAFT_KEY}:workspace:test`)).toBe(true);
  });

  it("does not expose an unowned legacy draft when multiple learner workspaces exist", async () => {
    const store = new MemoryDraftStore();
    const storage = memoryStorage();
    storage.setItem(LEGACY_LEARN_DRAFT_KEY, JSON.stringify({ subject: "Physics", topic: "Learner A's draft", mode: "standard" }));
    const secondWorkspace = { workspaceId: "workspace:learner-b", workspaceCount: 2 };
    await expect(readLearnDraft(store, storage, secondWorkspace)).resolves.toBeNull();
    expect(store.rows.has(LEARN_DRAFT_ID)).toBe(false);
  });

  it("uses a workspace-scoped fallback without writing the shared legacy key for multiple learners", async () => {
    const store = new MemoryDraftStore();
    vi.spyOn(store, "put").mockRejectedValue(new Error("OPFS unavailable"));
    const storage = memoryStorage();
    const secondWorkspace = { workspaceId: "workspace:learner-b", workspaceCount: 2 };
    await expect(saveLearnDraft({ subject: "Maths", topic: "Vectors", mode: "guided" }, store, storage, secondWorkspace)).resolves.toBe("fallback");
    expect(JSON.parse(storage.values.get(`${LEGACY_LEARN_DRAFT_KEY}:workspace:learner-b`)!)).toMatchObject({ topic: "Vectors" });
    expect(storage.values.has(LEGACY_LEARN_DRAFT_KEY)).toBe(false);
  });

  it("ignores malformed legacy drafts", async () => {
    const storage = memoryStorage();
    storage.setItem(LEGACY_LEARN_DRAFT_KEY, JSON.stringify({ subject: 4, topic: "bad", mode: "fast" }));
    await expect(readLearnDraft(new MemoryDraftStore(), storage, singleWorkspace)).resolves.toBeNull();
  });
});
