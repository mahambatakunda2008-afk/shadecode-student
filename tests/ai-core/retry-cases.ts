import { ProviderRequestError } from "../../src/lib/ai-core/provider-error";

export const retryConformanceCases = [
  { name: "retries a transient provider failure then returns the successful value", mode: "transient-then-success", expected: "answer", expectedTrace: ["attempt:1", "sleep:100", "attempt:2"] },
  { name: "does not retry a permanent application failure", mode: "permanent", expected: "permanent-error", expectedTrace: ["attempt:1"] },
  { name: "stops at the configured maximum attempt count", mode: "max-attempts", expected: "transient-error", expectedTrace: ["attempt:1", "sleep:100", "attempt:2"] },
  { name: "honours Retry-After instead of local backoff", mode: "retry-after", expected: "answer", expectedTrace: ["attempt:1", "sleep:750", "attempt:2"] },
  { name: "does not start another attempt when the remaining budget cannot fit the delay", mode: "budget", expected: "budget-error", expectedTrace: ["attempt:1"] },
  { name: "does not retry a successful operation", mode: "success", expected: "answer", expectedTrace: ["attempt:1"] },
] as const;

export function makeRetryScenarioError(mode: string): Error {
  if (mode === "retry-after") return new ProviderRequestError("busy", 750);
  if (mode === "permanent") return new Error("bad request");
  return Object.assign(new Error("temporarily unavailable"), { status: 503 });
}
