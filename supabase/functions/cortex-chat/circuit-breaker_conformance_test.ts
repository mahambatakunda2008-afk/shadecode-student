import { assertEquals } from "jsr:@std/assert@1";
import { createCircuitBreaker } from "./_shared/ai-core/circuit-breaker.ts";
import { circuitBreakerConformanceCases } from "../../../tests/ai-core/circuit-breaker-cases.ts";

Deno.test("Cortex circuit breaker matches shared conformance scenarios", async (t) => {
  for (const scenario of circuitBreakerConformanceCases) {
    await t.step(scenario.name, () => {
      let now = scenario.startAt;
      const breaker = createCircuitBreaker({
        ...scenario.options,
        now: () => now,
      });

      for (const step of scenario.steps) {
        if (step.action === "advance") now += step.ms;
        if (step.action === "failure") breaker.recordFailure("cooldownMs" in step ? step.cooldownMs : undefined);
        if (step.action === "success") breaker.recordSuccess();
        if (step.action === "attempt") assertEquals(breaker.shouldAttempt(), step.expected);
        if (step.action === "state") assertEquals(breaker.state(), step.expected);
        if ("state" in step) assertEquals(breaker.state(), step.state);
      }
    });
  }
});
