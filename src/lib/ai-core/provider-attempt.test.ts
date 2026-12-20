import { describe, expect, it, vi } from "vitest";
import { executeProviderAttempt, type ProviderAttemptBreaker } from "./provider-attempt";

function makeBreaker(): ProviderAttemptBreaker {
  return {
    shouldAttempt: vi.fn(() => true),
    // Vitest's Mock type in the current dependency set is not inferred as a
    // callable intersection, although the runtime mock is callable. Keep the
    // assertion at this test-double boundary instead of weakening production
    // types or changing the breaker contract.
    recordSuccess: vi.fn(() => undefined) as unknown as ProviderAttemptBreaker["recordSuccess"],
    recordFailure: vi.fn(() => undefined) as unknown as ProviderAttemptBreaker["recordFailure"],
  };
}

const defaults = (breaker = makeBreaker()) => ({
  canAttempt: () => true,
  breaker,
  getTimeoutMs: () => 100,
  graceMs: 1,
  request: async () => "valid provider response",
  isUsable: (value: string) => value.length > 10,
  now: () => 1234,
});

describe("executeProviderAttempt", () => {
  it("returns a usable result and records success", async () => {
    const breaker = makeBreaker();
    const onSuccess = vi.fn();
    await expect(executeProviderAttempt({ ...defaults(breaker), onSuccess })).resolves.toBe("valid provider response");
    expect(breaker.recordSuccess).toHaveBeenCalledOnce();
    expect(breaker.recordFailure).not.toHaveBeenCalled();
    expect(onSuccess).toHaveBeenCalledWith("valid provider response", 1234);
  });

  it("records unusable empty output as a failure", async () => {
    const breaker = makeBreaker();
    const onFailure = vi.fn();
    await expect(executeProviderAttempt({ ...defaults(breaker), request: async () => "x", onFailure })).resolves.toBeNull();
    expect(breaker.recordFailure).toHaveBeenCalledOnce();
    expect(onFailure.mock.calls[0][0]).toBe("Empty or unusable AI response");
  });

  it("enforces the hard timeout", async () => {
    const breaker = makeBreaker();
    const onFailure = vi.fn();
    await expect(executeProviderAttempt({
      ...defaults(breaker),
      getTimeoutMs: () => 5,
      request: () => new Promise<string>(() => {}),
      onFailure,
    })).resolves.toBeNull();
    expect(breaker.recordFailure).toHaveBeenCalledOnce();
    expect(onFailure.mock.calls[0][0]).toMatchObject({ message: expect.stringContaining("Hard timeout") });
  });

  it("passes an upstream retry delay to the breaker", async () => {
    const breaker = makeBreaker();
    const failure = Object.assign(new Error("rate limited"), { retryAfterMs: 900 });
    await executeProviderAttempt({
      ...defaults(breaker),
      request: async () => { throw failure; },
      getCooldownMs: error => (error as { retryAfterMs?: number }).retryAfterMs,
    });
    expect(breaker.recordFailure).toHaveBeenCalledWith(900);
  });

  it("skips a provider while its breaker is open", async () => {
    const breaker = makeBreaker();
    breaker.shouldAttempt.mockReturnValue(false);
    const onSkipped = vi.fn();
    const request = vi.fn(async () => "valid provider response");
    await expect(executeProviderAttempt({ ...defaults(breaker), request, onSkipped })).resolves.toBeNull();
    expect(request).not.toHaveBeenCalled();
    expect(onSkipped).toHaveBeenCalledOnce();
  });

  it("does not start when the chain budget is exhausted", async () => {
    const breaker = makeBreaker();
    const request = vi.fn(async () => "valid provider response");
    await expect(executeProviderAttempt({ ...defaults(breaker), canAttempt: () => false, request })).resolves.toBeNull();
    expect(breaker.shouldAttempt).not.toHaveBeenCalled();
    expect(request).not.toHaveBeenCalled();
  });
});
