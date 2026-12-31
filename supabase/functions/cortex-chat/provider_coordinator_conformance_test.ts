import { assertEquals } from "jsr:@std/assert@1";
import { runProviderCoordinator } from "./_shared/ai-core/provider-coordinator.ts";
import { providerCoordinatorConformanceCases } from "../../../tests/ai-core/provider-coordinator-cases.ts";

Deno.test("Cortex provider coordinator matches shared conformance scenarios", async (t) => {
  for (const scenario of providerCoordinatorConformanceCases) {
    await t.step(scenario.name, async () => {
      const order: string[] = [];
      const result = await runProviderCoordinator({
        orderedProviders: scenario.orderedProviders,
        runProvider: async (provider) => {
          order.push(provider);
          const outcome = scenario.outcomes[provider as keyof typeof scenario.outcomes];
          if (outcome === "reject") throw new Error("simulated provider failure");
          return outcome ?? null;
        },
      });
      assertEquals(JSON.stringify(order), JSON.stringify(scenario.expectedOrder));
      assertEquals(JSON.stringify(result), JSON.stringify(scenario.expected));
    });
  }
});
