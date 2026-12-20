import { afterEach, describe, expect, it, vi } from "vitest";
import { runWithHardTimeout } from "./ai-core/attempt";

afterEach(() => {
  vi.useRealTimers();
});

describe("portable provider hard-timeout primitive", () => {
  it("returns the provider value and clears its timeout", async () => {
    vi.useFakeTimers();
    const pending = runWithHardTimeout(async () => "answer", 500, 50);
    await expect(pending).resolves.toEqual({ timedOut: false, value: "answer" });
    expect(vi.getTimerCount()).toBe(0);
  });

  it("abandons a provider promise that never settles", async () => {
    vi.useFakeTimers();
    const pending = runWithHardTimeout<string>(() => new Promise(() => undefined), 500, 50);
    await vi.advanceTimersByTimeAsync(550);
    await expect(pending).resolves.toEqual({ timedOut: true });
    expect(vi.getTimerCount()).toBe(0);
  });

  it("propagates provider errors rather than misreporting them as timeouts", async () => {
    await expect(runWithHardTimeout(async () => {
      throw new Error("provider rejected");
    }, 500, 50)).rejects.toThrow("provider rejected");
  });

  it("treats invalid timeout values as a zero-length bound", async () => {
    vi.useFakeTimers();
    const pending = runWithHardTimeout<string>(() => new Promise(() => undefined), Number.NaN, 0);
    await vi.advanceTimersByTimeAsync(0);
    await expect(pending).resolves.toEqual({ timedOut: true });
  });
});
