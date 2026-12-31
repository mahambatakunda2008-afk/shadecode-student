import { describe, expect, it } from "vitest";
import { executeProviderAttempt } from "./provider-attempt";
import { providerAttemptConformanceCases } from "../../../tests/ai-core/provider-attempt-cases";

describe("executeProviderAttempt shared conformance cases", () => {
  for (const scenario of providerAttemptConformanceCases) {
    it(scenario.name, async () => {
      const trace: string[] = [];
      const controller = new AbortController();
      if (scenario.mode === "caller-cancel") controller.abort("caller requested cancellation");
      const result = await executeProviderAttempt({
        canAttempt: () => {
          trace.push(scenario.mode === "policy-skip" ? "policy:deny" : "policy:allow");
          return scenario.mode !== "policy-skip";
        },
        breaker: {
          shouldAttempt: () => {
            trace.push("breaker:check");
            return scenario.mode !== "breaker-skip";
          },
          recordSuccess: () => trace.push("breaker:success"),
          recordFailure: cooldownMs => trace.push(`breaker:failure:${cooldownMs ?? "default"}`),
        },
        getTimeoutMs: () => ("timeoutMs" in scenario ? scenario.timeoutMs : 50),
        graceMs: 0,
        signal: controller.signal,
        request: async (timeoutMs, _signal) => {
          trace.push(`request:${timeoutMs}`);
          if (scenario.mode === "throw") throw new Error("provider exploded");
          if (scenario.mode === "timeout") return await new Promise<string>(() => {});
          if (scenario.mode === "empty") return null;
          return "answer";
        },
        isUsable: value => value === "answer",
        getCooldownMs: () => 900,
        onSkipped: () => trace.push("skipped"),
        onCancelled: () => trace.push("cancelled"),
        onSuccess: (value, startedAt) => trace.push(`success:${value}:${startedAt}`),
        onFailure: (error, startedAt) => {
          const message = error instanceof Error ? error.message : String(error);
          trace.push(`failure:${message}:${startedAt}`);
        },
        now: () => 1234,
      });
      expect(result).toBe(scenario.expectedResult);
      expect(trace).toEqual(scenario.expectedTrace);
    });
  }
});
