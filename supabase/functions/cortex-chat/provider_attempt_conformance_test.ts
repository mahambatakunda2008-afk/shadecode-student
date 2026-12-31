import { assertEquals } from "jsr:@std/assert@1";
import { executeProviderAttempt } from "./_shared/ai-core/provider-attempt.ts";
import { providerAttemptConformanceCases } from "../../../tests/ai-core/provider-attempt-cases.ts";

Deno.test("Cortex provider-attempt matches shared conformance scenarios", async (t) => {
  for (const scenario of providerAttemptConformanceCases) {
    await t.step(scenario.name, async () => {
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
          recordFailure: (cooldownMs?: number) => trace.push(`breaker:failure:${cooldownMs ?? "default"}`),
        },
        getTimeoutMs: () => ("timeoutMs" in scenario ? scenario.timeoutMs : 50),
        graceMs: 0,
        signal: controller.signal,
        request: async (timeoutMs: number, _signal: AbortSignal) => {
          trace.push(`request:${timeoutMs}`);
          if (scenario.mode === "throw") throw new Error("provider exploded");
          if (scenario.mode === "timeout") return await new Promise<string>(() => {});
          if (scenario.mode === "empty") return null;
          return "answer";
        },
        isUsable: (value: string) => value === "answer",
        getCooldownMs: () => 900,
        onSkipped: () => trace.push("skipped"),
        onCancelled: () => trace.push("cancelled"),
        onSuccess: (value: string, startedAt: number) => trace.push(`success:${value}:${startedAt}`),
        onFailure: (error: unknown, startedAt: number) => {
          const message = error instanceof Error ? error.message : String(error);
          trace.push(`failure:${message}:${startedAt}`);
        },
        now: () => 1234,
      });
      assertEquals(result, scenario.expectedResult);
      assertEquals(trace, [...scenario.expectedTrace]);
    });
  }
});
