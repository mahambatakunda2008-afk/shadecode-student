import { afterEach, describe, expect, it, vi } from "vitest";
import { clearLocalLearnerMemory, localLearnerMemoryKey } from "./localLearnerMemory";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Cortex local learner memory ownership", () => {
  it("uses a distinct key for each account", () => {
    expect(localLearnerMemoryKey("user-a")).not.toBe(localLearnerMemoryKey("user-b"));
  });

  it("refuses to build a key without an exact owner", () => {
    expect(() => localLearnerMemoryKey("")).toThrow("Local learner memory requires an exact owner ID");
  });

  it("clears only the exact owner's memory and verifies removal", () => {
    const values = new Map<string, string>([
      [localLearnerMemoryKey("user-a"), "private-a"],
      [localLearnerMemoryKey("user-b"), "private-b"],
    ]);
    const storage = {
      getItem: (key: string) => values.get(key) ?? null,
      removeItem: (key: string) => { values.delete(key); },
      setItem: (key: string, value: string) => { values.set(key, value); },
    };
    vi.stubGlobal("window", {});
    vi.stubGlobal("localStorage", storage);

    expect(clearLocalLearnerMemory("user-a")).toBe(true);
    expect(values.has(localLearnerMemoryKey("user-a"))).toBe(false);
    expect(values.get(localLearnerMemoryKey("user-b"))).toBe("private-b");
  });

  it("does not claim success without an exact owner or browser storage", () => {
    vi.stubGlobal("window", {});
    vi.stubGlobal("localStorage", {
      getItem: () => null,
      removeItem: () => undefined,
      setItem: () => undefined,
    });
    expect(clearLocalLearnerMemory("")).toBe(false);
  });
});
