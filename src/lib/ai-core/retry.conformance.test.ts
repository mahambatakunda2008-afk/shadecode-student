import { describe, expect, it } from "vitest";
import { parseRetryAfterMs, runWithRetry } from "./retry";
import { makeRetryScenarioError, retryConformanceCases } from "../../../tests/ai-core/retry-cases";

describe("runWithRetry shared conformance cases", () => {
  it("parses Retry-After delta-seconds and HTTP dates", () => {
    expect(parseRetryAfterMs("1.5", 1000)).toBe(1500);
    expect(parseRetryAfterMs("Thu, 01 Jan 1970 00:00:03 GMT", 1000)).toBe(2000);
    expect(parseRetryAfterMs("invalid", 1000)).toBeUndefined();
  });
  for (const scenario of retryConformanceCases) {
    it(scenario.name, async () => {
      const trace: string[] = [];
      let now = 1000;
      let calls = 0;
      try {
        const result = await runWithRetry(async ({ attempt }) => {
          calls += 1;
          trace.push(`attempt:${attempt}`);
          if (scenario.mode === "success" || (scenario.mode === "transient-then-success" && calls === 2) || (scenario.mode === "retry-after" && calls === 2)) return "answer";
          throw makeRetryScenarioError(scenario.mode);
        }, {
          maxAttempts: scenario.mode === "max-attempts" ? 2 : 3,
          baseDelayMs: 100, maxDelayMs: 500, jitterRatio: 0,
          totalBudgetMs: scenario.mode === "budget" ? 150 : 5000,
          minAttemptMs: 100, now: () => now, random: () => 0.5,
          sleep: async delay => { trace.push(`sleep:${delay}`); now += delay; },
        });
        expect(result).toBe(scenario.expected);
      } catch (error) {
        const expected = scenario.expected === "budget-error" ? "Provider retry budget exhausted" : scenario.expected === "permanent-error" ? "bad request" : "temporarily unavailable";
        expect((error as Error).message).toBe(expected);
      }
      expect(trace).toEqual([...scenario.expectedTrace]);
    });
  }

  it("stops during backoff when the caller aborts", async () => {
    const controller = new AbortController();
    const trace: string[] = [];
    await expect(runWithRetry(async () => {
      trace.push("attempt");
      throw Object.assign(new Error("busy"), { status: 503 });
    }, {
      maxAttempts: 3, baseDelayMs: 100, maxDelayMs: 500, totalBudgetMs: 1000,
      signal: controller.signal,
      sleep: async (_delay, signal) => {
        trace.push("sleep");
        controller.abort(new Error("caller cancelled"));
        if (signal?.aborted) throw signal.reason;
      },
    })).rejects.toThrow("caller cancelled");
    expect(trace).toEqual(["attempt", "sleep"]);
  });
});
