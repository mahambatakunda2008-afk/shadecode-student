import { assertEquals } from "jsr:@std/assert@1";
import { runWithHardTimeout } from "./_shared/ai-core/attempt.ts";
import { hardTimeoutConformanceCases } from "../../../tests/ai-core/hard-timeout-cases.ts";

Deno.test("Cortex hard-timeout primitive matches shared conformance scenarios", async (t) => {
  for (const scenario of hardTimeoutConformanceCases) {
    await t.step(scenario.name, async () => {
      const operation = scenario.operation === "resolve"
        ? async () => "completed"
        : () => new Promise<string>(() => {});
      const result = await runWithHardTimeout(operation, scenario.timeoutMs, scenario.graceMs);
      assertEquals(JSON.stringify(result), JSON.stringify(scenario.expected));
    });
  }
});
