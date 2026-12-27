import { beforeEach, describe, expect, it, vi } from "vitest";

const { getUser, hydrate } = vi.hoisted(() => ({
  getUser: vi.fn(),
  hydrate: vi.fn(),
}));

vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({ auth: { getUser } }),
}));
vi.mock("@/lib/local-first/cortex-memory", () => ({
  hydrateLocalCortexMemory: hydrate,
}));

import { persistCortexMemorySnapshot } from "./persist-memory-snapshot";

const snapshot = {
  ownerId: "learner-1",
  updatedAt: 1_800_000_000_000,
  memory: { level: 2, streak: 3, xp: 40, totalTasks: 0, completedTasks: 4, subjects: [], weakTopics: [] },
};

describe("persistCortexMemorySnapshot", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getUser.mockResolvedValue({ data: { user: { id: "learner-1" } }, error: null });
    hydrate.mockResolvedValue(undefined);
  });

  it("persists a snapshot for the currently authenticated owner", async () => {
    await expect(persistCortexMemorySnapshot("learner-1", snapshot)).resolves.toBe(true);
    expect(hydrate).toHaveBeenCalledWith("learner-1", snapshot.memory, snapshot.updatedAt);
  });

  it("rejects a snapshot owned by another account", async () => {
    await expect(persistCortexMemorySnapshot("learner-1", {
      ...snapshot, ownerId: "learner-2",
    })).resolves.toBe(false);
    expect(getUser).not.toHaveBeenCalled();
    expect(hydrate).not.toHaveBeenCalled();
  });

  it("rejects persistence after the active account changes", async () => {
    getUser.mockResolvedValue({ data: { user: { id: "learner-2" } }, error: null });
    await expect(persistCortexMemorySnapshot("learner-1", snapshot)).resolves.toBe(false);
    expect(hydrate).not.toHaveBeenCalled();
  });

  it("rejects missing or invalid timestamps", async () => {
    await expect(persistCortexMemorySnapshot("learner-1", {
      ...snapshot, updatedAt: Number.NaN,
    })).resolves.toBe(false);
    expect(hydrate).not.toHaveBeenCalled();
  });
});
