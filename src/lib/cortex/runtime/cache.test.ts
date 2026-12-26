import { afterEach, describe, expect, it, vi } from "vitest";
import {
  clearCortexRuntimeCacheForOwner,
  createCortexCacheKey,
  getCachedCortexValue,
  setCachedCortexValue,
} from "./cache";

function stubBrowserStorage(initial: Record<string, string> = {}) {
  const values = new Map(Object.entries(initial));
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); },
    removeItem: (key: string) => { values.delete(key); },
  };
  vi.stubGlobal("window", { localStorage: storage });
  vi.stubGlobal("localStorage", storage);
  return { storage, values };
}

describe("Cortex response cache resilience", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("does not fail the primary operation when browser storage writes are blocked", async () => {
    const storage = {
      getItem: () => null,
      setItem: () => { throw new Error("QuotaExceededError"); },
    };
    vi.stubGlobal("window", { localStorage: storage });
    vi.stubGlobal("localStorage", storage);

    await expect(setCachedCortexValue("behavior.insight:user-1:lesson", { answer: "verified" }, "user-1")).resolves.toBeUndefined();
    expect(getCachedCortexValue("behavior.insight:user-1:lesson", "user-1")).toBeNull();
  });

  it("ignores corrupt browser cache data and continues without a cached value", async () => {
    const storage = {
      getItem: () => "{not-json",
      setItem: () => undefined,
    };
    vi.stubGlobal("window", { localStorage: storage });
    vi.stubGlobal("localStorage", storage);

    expect(getCachedCortexValue("behavior.insight:user-1:lesson", "user-1")).toBeNull();
    await expect(setCachedCortexValue("behavior.insight:user-1:lesson", { answer: "fresh" }, "user-1")).resolves.toBeUndefined();
  });

  it("keeps cache keys explicitly scoped to their caller-provided identity", () => {
    expect(createCortexCacheKey("behavior.insight:user-a", "lesson-1"))
      .not.toBe(createCortexCacheKey("behavior.insight:user-b", "lesson-1"));
  });

  it("clears only the exact owner's runtime cache entries", () => {
    const initial = {
      "shadecode:account-erasure-pending:user-a": "pending",
      "shadecode:cortex:cache": JSON.stringify({
        "behavior.insight:user-a:lesson-1": { createdAt: new Date().toISOString(), value: "A insight" },
        "behavior.summary:user-a:summary-1": { createdAt: new Date().toISOString(), value: "A summary" },
        "behavior.insight:user-ab:lesson-1": { createdAt: new Date().toISOString(), value: "AB insight" },
        "behavior.insight:user-b:lesson-1": { createdAt: new Date().toISOString(), value: "B insight" },
        "other-cache:user-a:lesson-1": { createdAt: new Date().toISOString(), value: "unrelated" },
      }),
    };
    const { storage } = stubBrowserStorage(initial);

    expect(clearCortexRuntimeCacheForOwner("user-a")).toBe(2);
    const remaining = JSON.parse(storage.getItem("shadecode:cortex:cache") ?? "{}");
    expect(Object.keys(remaining)).toEqual([
      "behavior.insight:user-ab:lesson-1",
      "behavior.insight:user-b:lesson-1",
      "other-cache:user-a:lesson-1",
    ]);
  });

  it("blocks reads and writes while account erasure is pending", async () => {
    const { storage } = stubBrowserStorage({
      "shadecode:account-erasure-pending:user-a": "pending",
      "shadecode:cortex:cache": JSON.stringify({
        "behavior.insight:user-a:lesson-1": { createdAt: new Date().toISOString(), value: "private" },
      }),
    });

    expect(getCachedCortexValue("behavior.insight:user-a:lesson-1", "user-a")).toBeNull();
    await expect(setCachedCortexValue("behavior.insight:user-a:lesson-2", { answer: "blocked" }, "user-a")).rejects.toThrow(/erasure is pending/i);
    expect(JSON.parse(storage.getItem("shadecode:cortex:cache") ?? "{}")["behavior.insight:user-a:lesson-2"]).toBeUndefined();
  });

  it("rejects ambiguous owners during erasure", () => {
    stubBrowserStorage();
    expect(() => clearCortexRuntimeCacheForOwner(" user-a")).toThrow(/exact owner ID/i);
  });
});
