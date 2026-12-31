import { describe, expect, it } from "vitest";
import { buildProviderPlan } from "./provider-plan";
import { providerPlanConformanceCases } from "../../../tests/ai-core/provider-plan-cases";

describe("buildProviderPlan shared conformance cases", () => {
  for (const scenario of providerPlanConformanceCases) {
    it(scenario.name, () => {
      expect(buildProviderPlan(scenario.input)).toEqual(scenario.expected);
    });
  }
});
