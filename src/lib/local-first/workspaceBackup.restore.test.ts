import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  activeId: "workspace:original",
  nextId: 0,
  workspaces: [{ id: "workspace:original", label: "Original", createdAt: 1, updatedAt: 1 }] as Array<{
    id: string; label: string; createdAt: number; updatedAt: number;
  }>,
  records: [] as Array<{ id: string; entity: string; payload: unknown; updatedAt: number; schemaVersion: number }>,
  list: vi.fn(),
  importRecords: vi.fn(),
}));

vi.mock("./workspaceStore", () => ({
  localWorkspaceStore: {
    list: mocks.list,
    importRecords: mocks.importRecords,
  },
}));

vi.mock("./workspaceIdentity", () => ({
  getActiveWorkspaceId: () => mocks.activeId,
  listLocalWorkspaces: () => mocks.workspaces,
  createLocalWorkspace: (label: string) => {
    mocks.nextId += 1;
    const workspace = {
      id: `workspace:restored-${mocks.nextId}`,
      label,
      createdAt: 2,
      updatedAt: 2,
    };
    mocks.workspaces.push(workspace);
    return workspace;
  },
  setActiveWorkspaceId: (id: string) => {
    if (!mocks.workspaces.some((workspace) => workspace.id === id)) throw new Error("Unknown workspace");
    mocks.activeId = id;
  },
  updateLocalWorkspaceLabel: (id: string, label: string) => {
    const workspace = mocks.workspaces.find((item) => item.id === id);
    if (!workspace) throw new Error("Unknown workspace");
    workspace.label = label;
  },
}));

import { encryptWorkspaceBackup, type WorkspaceBackupDocument } from "./crypto";
import { restoreWorkspaceBackup } from "./workspaceBackup";

const document: WorkspaceBackupDocument = {
  format: "shadecode-workspace",
  version: 1,
  exportedAt: 1_765_700_000_000,
  workspaceLabel: "Recovered learner",
  records: [{
    id: "lesson-notes:lesson-1",
    entity: "lesson-note",
    payload: { lessonId: "lesson-1", content: "Recovered note" },
    updatedAt: 1_765_700_000_000,
    schemaVersion: 1,
  }],
};

describe("workspace backup restore orchestration", () => {
  beforeEach(() => {
    mocks.activeId = "workspace:original";
    mocks.nextId = 0;
    mocks.workspaces = [{ id: "workspace:original", label: "Original", createdAt: 1, updatedAt: 1 }];
    mocks.records = [];
    mocks.list.mockImplementation(async () => mocks.records);
    mocks.importRecords.mockImplementation(async (records) => {
      mocks.records = records;
      return records.length;
    });
    vi.clearAllMocks();
  });

  it("restores into a new workspace and switches only after verification", async () => {
    const encrypted = await encryptWorkspaceBackup(document, "correct horse battery staple");
    const restored = await restoreWorkspaceBackup(encrypted, "correct horse battery staple");
    expect(restored).toEqual({
      workspaceId: "workspace:restored-1",
      label: "Recovered learner",
      imported: 1,
    });
    expect(mocks.activeId).toBe("workspace:restored-1");
    expect(mocks.records).toHaveLength(1);
    expect(mocks.workspaces.find((item) => item.id === "workspace:original")?.label).toBe("Original");
  });

  it("does not activate a workspace whose restored contents fail verification", async () => {
    const encrypted = await encryptWorkspaceBackup(document, "correct horse battery staple");
    mocks.importRecords.mockImplementationOnce(async (records: Array<{ id: string; entity: string; payload: unknown; updatedAt: number; schemaVersion: number }>) => {
      mocks.records = records.map((record) => ({ ...record, payload: { corrupted: true } }));
      return records.length;
    });
    await expect(restoreWorkspaceBackup(encrypted, "correct horse battery staple"))
      .rejects.toThrow(/verification failed/i);
    expect(mocks.activeId).toBe("workspace:original");
  });

  it("keeps the original workspace selected when import fails", async () => {
    const encrypted = await encryptWorkspaceBackup(document, "correct horse battery staple");
    mocks.importRecords.mockRejectedValueOnce(new Error("OPFS transaction failed"));
    await expect(restoreWorkspaceBackup(encrypted, "correct horse battery staple"))
      .rejects.toThrow("OPFS transaction failed");
    expect(mocks.activeId).toBe("workspace:original");
    expect(mocks.workspaces.find((item) => item.id === "workspace:original")?.label).toBe("Original");
    expect(mocks.workspaces.find((item) => item.id === "workspace:restored-1")?.label)
      .toMatch(/incomplete/i);
  });
});
