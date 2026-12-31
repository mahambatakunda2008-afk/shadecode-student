import { assertEquals, assertRejects } from "jsr:@std/assert@1";
import { parseRetryAfterMs, runWithRetry } from "./_shared/ai-core/retry.ts";
import { makeRetryScenarioError, retryConformanceCases } from "../../../tests/ai-core/retry-cases.ts";

Deno.test("Retry-After parser supports delta-seconds and HTTP dates", () => {
  assertEquals(parseRetryAfterMs("1.5", 1000), 1500);
  assertEquals(parseRetryAfterMs("Thu, 01 Jan 1970 00:00:03 GMT", 1000), 2000);
  assertEquals(parseRetryAfterMs("invalid", 1000), undefined);
});

Deno.test("Cortex retry policy matches shared conformance scenarios", async (t) => {
  for (const scenario of retryConformanceCases) {
    await t.step(scenario.name, async () => {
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
          sleep: async (delay: number) => { trace.push(`sleep:${delay}`); now += delay; },
        });
        assertEquals(result, scenario.expected);
      } catch (error) {
        const expected = scenario.expected === "budget-error" ? "Provider retry budget exhausted" : scenario.expected === "permanent-error" ? "bad request" : "temporarily unavailable";
        assertEquals((error as Error).message, expected);
      }
      assertEquals(trace, [...scenario.expectedTrace]);
    });
  }
});

Deno.test("Cortex retry wait observes caller cancellation", async () => {
  const controller = new AbortController();
  const trace: string[] = [];
  await assertRejects(() => runWithRetry(async () => {
    trace.push("attempt");
    throw Object.assign(new Error("busy"), { status: 503 });
  }, {
    maxAttempts: 3, baseDelayMs: 100, maxDelayMs: 500, totalBudgetMs: 1000,
    signal: controller.signal,
    sleep: async (_delay: number, signal?: AbortSignal) => {
      trace.push("sleep");
      controller.abort(new Error("caller cancelled"));
      if (signal?.aborted) throw signal.reason;
    },
  }), Error, "caller cancelled");
  assertEquals(trace, ["attempt", "sleep"]);
});
