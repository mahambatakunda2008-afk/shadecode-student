import { afterEach, describe, expect, it, vi } from "vitest";
import { createLocalWorkspace, getActiveWorkspaceId, listLocalWorkspaces, setActiveWorkspaceId, updateLocalWorkspaceLabel } from "./workspaceIdentity";

function installStorage() {
  const values = new Map<string, string>();
  const localStorage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
    clear: () => values.clear(),
    key: (index: number) => [...values.keys()][index] ?? null,
    get length() { return values.size; },
  };
  vi.stubGlobal("window", { localStorage });
  vi.stubGlobal("localStorage", localStorage);
  return values;
}

afterEach(() => vi.unstubAllGlobals());

describe("independent local workspace identity", () => {
  it("creates a guest workspace without a remote account", () => {
    installStorage();
    const first = getActiveWorkspaceId();
    expect(first).toMatch(/^workspace:/);
    expect(getActiveWorkspaceId()).toBe(first);
    expect(listLocalWorkspaces()).toHaveLength(1);
  });

  it("keeps multiple learner workspaces isolated by distinct IDs", () => {
    installStorage();
    const first = createLocalWorkspace("Learner A");
    const second = createLocalWorkspace("Learner B");
    expect(first.id).not.toBe(second.id);
    expect(listLocalWorkspaces().map((item) => item.label)).toEqual(["Learner A", "Learner B"]);
  });

  it("requires an existing workspace before switching", () => {
    installStorage();
    const first = createLocalWorkspace("Learner A");
    const second = createLocalWorkspace("Learner B");
    setActiveWorkspaceId(second.id);
    expect(getActiveWorkspaceId()).toBe(second.id);
    expect(() => setActiveWorkspaceId("workspace:unknown")).toThrow(/does not exist/i);
    expect(getActiveWorkspaceId()).toBe(second.id);
    expect(first.id).not.toBe(second.id);
  });

  it("updates a restored workspace label without changing its identity", () => {
    installStorage();
    const workspace = createLocalWorkspace("Restore in progress");
    updateLocalWorkspaceLabel(workspace.id, "Recovered learner");
    expect(listLocalWorkspaces()).toMatchObject([{ id: workspace.id, label: "Recovered learner" }]);
    expect(getActiveWorkspaceId()).toBe(workspace.id);
  });

  it("does not reuse a remote account key as the local workspace ID", () => {
    const values = installStorage();
    values.set("shadecode:active-user-id", "supabase-account-123");
    const workspaceId = getActiveWorkspaceId();
    expect(workspaceId).toMatch(/^workspace:/);
    expect(workspaceId).not.toBe("supabase-account-123");
  });
});
