import { assertEquals } from "jsr:@std/assert@1";
import { runWithHardTimeout } from "./_shared/ai-core/attempt.ts";
import { hardTimeoutConformanceCases } from "../../../tests/ai-core/hard-timeout-cases.ts";

Deno.test("Cortex hard-timeout primitive matches shared conformance scenarios", async (t) => {
  for (const scenario of hardTimeoutConformanceCases) {
    await t.step(scenario.name, async () => {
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
      assertEquals(result, scenario.expected);
      if ("expectedAborted" in scenario) assertEquals(aborted || external.signal.aborted, scenario.expectedAborted);
    });
  }
});
