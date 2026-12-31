import { describe, expect, it } from "vitest";
import { createCircuitBreaker } from "./circuit-breaker";
import { circuitBreakerConformanceCases } from "../../../tests/ai-core/circuit-breaker-cases";

describe("createCircuitBreaker shared conformance cases", () => {
  for (const scenario of circuitBreakerConformanceCases) {
    it(scenario.name, () => {
      let now = scenario.startAt;
      const breaker = createCircuitBreaker({
        ...scenario.options,
        now: () => now,
      });

      for (const step of scenario.steps) {
        if (step.action === "advance") now += step.ms;
        if (step.action === "failure") breaker.recordFailure("cooldownMs" in step ? step.cooldownMs : undefined);
        if (step.action === "success") breaker.recordSuccess();
        if (step.action === "attempt") expect(breaker.shouldAttempt()).toBe(step.expected);
        if (step.action === "state") expect(breaker.state()).toBe(step.expected);
        if ("state" in step) expect(breaker.state()).toBe(step.state);
      }
    });
  }
});
