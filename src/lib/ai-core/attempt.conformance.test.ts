import { describe, expect, it } from "vitest";
import { runWithHardTimeout } from "./attempt";
import { hardTimeoutConformanceCases } from "../../../tests/ai-core/hard-timeout-cases";

describe("runWithHardTimeout shared conformance cases", () => {
  for (const scenario of hardTimeoutConformanceCases) {
    it(scenario.name, async () => {
      const external = new AbortController();
      if (scenario.operation === "caller-cancel") external.abort("caller requested cancellation");
      let aborted = false;
      const operation = (signal: AbortSignal) => {
        if (scenario.operation === "resolve") return Promise.resolve("completed");
        if (scenario.operation === "observe-abort") {
          return new Promise<string>(resolve => signal.addEventListener("abort", () => {
            aborted = signal.aborted;
            resolve("aborted");
          }, { once: true }));
        }
        return new Promise<string>(() => {});
      };
      const result = await runWithHardTimeout(
        operation,
        scenario.timeoutMs,
        scenario.graceMs,
        scenario.operation === "caller-cancel" ? external.signal : undefined,
      );
      expect(result).toEqual(scenario.expected);
      if ("expectedAborted" in scenario) expect(aborted || external.signal.aborted).toBe(scenario.expectedAborted);
    });
  }
});
