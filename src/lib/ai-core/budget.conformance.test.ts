import { describe, expect, it } from "vitest";
import { calculateProviderTimeout } from "./budget";
import { providerBudgetConformanceCases } from "../../../tests/ai-core/provider-budget-cases";

describe("calculateProviderTimeout shared conformance cases", () => {
  for (const scenario of providerBudgetConformanceCases) {
    it(scenario.name, () => {
      expect(calculateProviderTimeout(scenario.input)).toBe(scenario.expected);
    });
  }
});
