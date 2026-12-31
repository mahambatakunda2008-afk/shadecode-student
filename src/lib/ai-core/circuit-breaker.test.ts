import { describe, expect, it } from "vitest";
import { createCircuitBreaker } from "./circuit-breaker";

describe("createCircuitBreaker", () => {
  it("opens after the failure threshold and blocks attempts during the open window", () => {
    let now = 100;
    const breaker = createCircuitBreaker({
      failureThreshold: 2,
      windowMs: 1_000,
      openMs: 500,
      now: () => now,
    });

    expect(breaker.state()).toBe("closed");
    expect(breaker.shouldAttempt()).toBe(true);
    breaker.recordFailure();
    expect(breaker.state()).toBe("closed");
    breaker.recordFailure();

    expect(breaker.state()).toBe("open");
    expect(breaker.shouldAttempt()).toBe(false);
    now = 599;
    expect(breaker.shouldAttempt()).toBe(false);
  });

  it("allows exactly one half-open probe and reopens after a failed probe", () => {
    let now = 0;
    const breaker = createCircuitBreaker({
      failureThreshold: 1,
      windowMs: 1_000,
      openMs: 250,
      now: () => now,
    });

    breaker.recordFailure();
    now = 250;

    expect(breaker.state()).toBe("half-open");
    expect(breaker.shouldAttempt()).toBe(true);
    expect(breaker.shouldAttempt()).toBe(false);

    breaker.recordFailure();
    expect(breaker.state()).toBe("open");
    expect(breaker.shouldAttempt()).toBe(false);
  });

  it("closes and clears failure history after a successful half-open probe", () => {
    let now = 0;
    const breaker = createCircuitBreaker({
      failureThreshold: 1,
      windowMs: 1_000,
      openMs: 100,
      now: () => now,
    });

    breaker.recordFailure();
    now = 100;
    expect(breaker.shouldAttempt()).toBe(true);
    breaker.recordSuccess();

    expect(breaker.state()).toBe("closed");
    expect(breaker.shouldAttempt()).toBe(true);
  });

  it("forgets failures outside the rolling failure window", () => {
    let now = 0;
    const breaker = createCircuitBreaker({
      failureThreshold: 2,
      windowMs: 100,
      openMs: 500,
      now: () => now,
    });

    breaker.recordFailure();
    now = 101;
    breaker.recordFailure();

    expect(breaker.state()).toBe("closed");
    expect(breaker.shouldAttempt()).toBe(true);
  });

  it("honours a provider cooldown that exceeds the configured open duration", () => {
    let now = 10;
    const breaker = createCircuitBreaker({
      failureThreshold: 3,
      windowMs: 1_000,
      openMs: 100,
      now: () => now,
    });

    breaker.recordFailure(400);
    expect(breaker.state()).toBe("open");
    expect(breaker.shouldAttempt()).toBe(false);

    now = 409;
    expect(breaker.shouldAttempt()).toBe(false);
    now = 410;
    expect(breaker.state()).toBe("half-open");
    expect(breaker.shouldAttempt()).toBe(true);
  });
});
