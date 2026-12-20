import { afterEach, describe, expect, it, vi } from "vitest";
import { runHedgedAttempts } from "./hedge";

afterEach(() => vi.useRealTimers());

describe("runHedgedAttempts", () => {
  it("returns the primary result without starting the secondary", async () => {
    const secondary = vi.fn(async () => "secondary");
    await expect(runHedgedAttempts(Promise.resolve("primary"), secondary, 50))
      .resolves.toEqual({ kind: "primary", value: "primary" });
    expect(secondary).not.toHaveBeenCalled();
  });

  it("starts the secondary after the delay and returns its first usable result", async () => {
    vi.useFakeTimers();
    let resolvePrimary!: (value: string | null) => void;
    const primary = new Promise<string | null>(resolve => { resolvePrimary = resolve; });
    const secondary = vi.fn(async () => "secondary");
    const result = runHedgedAttempts(primary, secondary, 25);
    await vi.advanceTimersByTimeAsync(25);
    expect(secondary).toHaveBeenCalledOnce();
    await expect(result).resolves.toEqual({ kind: "hedged", value: "secondary" });
    resolvePrimary(null);
  });

  it("waits for both attempts when neither produces a usable result", async () => {
    vi.useFakeTimers();
    let resolvePrimary!: (value: string | null) => void;
    let resolveSecondary!: (value: string | null) => void;
    const primary = new Promise<string | null>(resolve => { resolvePrimary = resolve; });
    const secondary = vi.fn(() => new Promise<string | null>(resolve => { resolveSecondary = resolve; }));
    const result = runHedgedAttempts(primary, secondary, 10);
    await vi.advanceTimersByTimeAsync(10);
    resolvePrimary(null);
    await Promise.resolve();
    resolveSecondary(null);
    await expect(result).resolves.toEqual({ kind: "hedged", value: null });
  });

  it("treats a rejected attempt as an unusable result after hedging", async () => {
    vi.useFakeTimers();
    const primary = new Promise<string | null>((_, reject) => {
      setTimeout(() => reject(new Error("primary failed")), 20);
    });
    const secondary = vi.fn(async () => "secondary");
    const result = runHedgedAttempts(primary, secondary, 10);
    await vi.advanceTimersByTimeAsync(10);
    await expect(result).resolves.toEqual({ kind: "hedged", value: "secondary" });
  });

  it("clears the hedge timer when the primary rejects before the delay", async () => {
    vi.useFakeTimers();
    const primary = Promise.reject<string | null>(new Error("primary failed"));
    await expect(runHedgedAttempts(primary, async () => "secondary", 100))
      .rejects.toThrow("primary failed");
    expect(vi.getTimerCount()).toBe(0);
  });

  it("does not start a secondary when it is not configured", async () => {
    await expect(runHedgedAttempts(Promise.resolve(null), undefined, 5))
      .resolves.toEqual({ kind: "primary", value: null });
  });

  it("rejects an invalid delay", async () => {
    await expect(runHedgedAttempts(Promise.resolve("x"), undefined, -1))
      .rejects.toThrow("finite, non-negative");
  });
});
