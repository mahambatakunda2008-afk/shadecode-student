import { describe, expect, it } from "vitest";
import { runProviderCoordinator } from "./provider-coordinator";
import { providerCoordinatorConformanceCases } from "../../../tests/ai-core/provider-coordinator-cases";

describe("runProviderCoordinator shared conformance cases", () => {
  for (const scenario of providerCoordinatorConformanceCases) {
    it(scenario.name, async () => {
      const order: string[] = [];
      const result = await runProviderCoordinator({
        orderedProviders: scenario.orderedProviders,
        runProvider: async provider => {
          order.push(provider);
          const outcome = scenario.outcomes[provider as keyof typeof scenario.outcomes];
          if (outcome === "reject") throw new Error("simulated provider failure");
          return outcome ?? null;
        },
      });
      expect(order).toEqual(scenario.expectedOrder);
      expect(result).toEqual(scenario.expected);
    });
  }
});
