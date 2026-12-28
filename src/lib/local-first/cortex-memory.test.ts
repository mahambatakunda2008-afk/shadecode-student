import { beforeEach, describe, expect, it, vi } from "vitest";

const { get, listPendingOperations, hydrate, upsert, remove } = vi.hoisted(() => ({
  get: vi.fn(),
  listPendingOperations: vi.fn(),
  hydrate: vi.fn(),
  upsert: vi.fn(),
  remove: vi.fn(),
}));

vi.mock("./store", () => ({
  localFirstStore: { get, listPendingOperations, hydrate, upsert, remove },
}));

import { hydrateLocalCortexMemory } from "./cortex-memory";

const memory = {
  level: 2, streak: 3, xp: 40, totalTasks: 0, completedTasks: 4,
  subjects: ["Biology"], weakTopics: ["Cell structure"],
};

describe("Cortex memory snapshot hydration", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    get.mockResolvedValue(null);
    listPendingOperations.mockResolvedValue([]);
    hydrate.mockResolvedValue(undefined);
  });

  it("retains the local version so the store can reject an older server timestamp", async () => {
    get.mockResolvedValue({
      id: "cortex-memory:learner-1", userId: "learner-1",
      entity: "insight", payload: memory, version: 7, syncVersion: 4,
      updatedAt: 5000, deviceId: "device-1",
    });

    await hydrateLocalCortexMemory("learner-1", memory, 4000);

    expect(hydrate).toHaveBeenCalledWith(expect.objectContaining({
      userId: "learner-1", version: 7, syncVersion: 4,
      updatedAt: 4000, deviceId: "server",
    }));
  });

  it("does not hydrate over a pending local Cortex memory mutation", async () => {
    listPendingOperations.mockResolvedValue([{
      id: "op-1", userId: "learner-1", entity: "insight",
      entityId: "cortex-memory:learner-1",
    }]);

    await hydrateLocalCortexMemory("learner-1", memory, 6000);

    expect(hydrate).not.toHaveBeenCalled();
  });

  it("rejects a local record that claims a different owner", async () => {
    get.mockResolvedValue({
      id: "cortex-memory:learner-1", userId: "learner-2",
      entity: "insight", payload: memory, version: 1,
      updatedAt: 1000, deviceId: "device-1",
    });

    await expect(hydrateLocalCortexMemory("learner-1", memory, 6000))
      .rejects.toThrow("Refusing to hydrate Cortex memory owned by another user");
    expect(hydrate).not.toHaveBeenCalled();
  });
});
