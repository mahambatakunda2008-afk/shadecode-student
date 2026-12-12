import { describe, expect, it } from "vitest";
import { RateLimiter, generalApiLimiter, offlineQuizLimiter } from "./limiter";

describe("API rate limits", () => {
  it("keeps deterministic offline quiz provisioning separately bounded", () => {
    expect(offlineQuizLimiter.getConfig()).toEqual({ windowMs: 60_000, maxRequests: 300 });
    expect(generalApiLimiter.getConfig()).toEqual({ windowMs: 60_000, maxRequests: 100 });
  });

  it("enforces a per-identifier sliding window without sharing counters", () => {
    const limiter = new RateLimiter({ windowMs: 60_000, maxRequests: 2 });
    expect(limiter.check("learner-a").success).toBe(true);
    expect(limiter.check("learner-a").success).toBe(true);
    expect(limiter.check("learner-a").success).toBe(false);
    expect(limiter.check("learner-b").success).toBe(true);
  });
});
