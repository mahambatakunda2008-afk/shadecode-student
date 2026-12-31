export const providerAttemptConformanceCases = [
  {
    name: "skips attempts rejected by policy without consulting the breaker",
    mode: "policy-skip",
    expectedResult: null,
    expectedTrace: ["policy:deny"],
  },
  {
    name: "skips an open breaker and reports the skip",
    mode: "breaker-skip",
    expectedResult: null,
    expectedTrace: ["policy:allow", "breaker:check", "skipped"],
  },
  {
    name: "records success and emits the success observation",
    mode: "success",
    expectedResult: "answer",
    expectedTrace: ["policy:allow", "breaker:check", "request:50", "breaker:success", "success:answer:1234"],
  },
  {
    name: "records empty and unusable responses as failures",
    mode: "empty",
    expectedResult: null,
    expectedTrace: ["policy:allow", "breaker:check", "request:50", "breaker:failure:default", "failure:Empty or unusable AI response:1234"],
  },
  {
    name: "normalizes thrown requests into failure and applies provider cooldown",
    mode: "throw",
    expectedResult: null,
    expectedTrace: ["policy:allow", "breaker:check", "request:50", "breaker:failure:900", "failure:provider exploded:1234"],
  },
  {
    name: "does not count caller cancellation as a provider failure",
    mode: "caller-cancel",
    expectedResult: null,
    expectedTrace: ["policy:allow", "breaker:check", "cancelled"],
  },
  {
    name: "bounds a provider request that never settles",
    mode: "timeout",
    timeoutMs: 1,
    expectedResult: null,
    expectedTrace: [
      "policy:allow",
      "breaker:check",
      "request:1",
      "breaker:failure:default",
      "failure:Hard timeout: provider did not respond within its 1ms budget:1234",
    ],
  },
] as const;
