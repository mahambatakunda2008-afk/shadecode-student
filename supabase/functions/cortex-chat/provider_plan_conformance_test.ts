import { assertEquals } from "jsr:@std/assert@1";
import { buildProviderPlan } from "./_shared/ai-core/provider-plan.ts";
import { providerPlanConformanceCases } from "../../../tests/ai-core/provider-plan-cases.ts";

Deno.test("Cortex provider plan matches shared conformance scenarios", async (t) => {
  for (const scenario of providerPlanConformanceCases) {
    await t.step(scenario.name, () => {
      assertEquals(JSON.stringify(buildProviderPlan(scenario.input)), JSON.stringify(scenario.expected));
    });
  }
});
