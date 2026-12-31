import { describe, expect, it } from "vitest";
import { runWithHardTimeout } from "./attempt";
import { hardTimeoutConformanceCases } from "../../../tests/ai-core/hard-timeout-cases";

describe("runWithHardTimeout shared conformance cases", () => {
  for (const scenario of hardTimeoutConformanceCases) {
    it(scenario.name, async () => {
      const operation = scenario.operation === "resolve"
        ? async () => "completed"
        : () => new Promise<string>(() => {});
      const result = await runWithHardTimeout(operation, scenario.timeoutMs, scenario.graceMs);
      expect(result).toEqual(scenario.expected);
    });
  }
});
