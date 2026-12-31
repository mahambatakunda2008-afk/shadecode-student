import { assertEquals } from "jsr:@std/assert@1";
import { calculateProviderTimeout } from "./_shared/ai-core/budget.ts";
import { providerBudgetConformanceCases } from "../../../tests/ai-core/provider-budget-cases.ts";

Deno.test("Cortex provider budget matches shared conformance scenarios", async (t) => {
  for (const scenario of providerBudgetConformanceCases) {
    await t.step(scenario.name, () => {
      assertEquals(calculateProviderTimeout(scenario.input), scenario.expected);
    });
  }
});
