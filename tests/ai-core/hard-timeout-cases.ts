export const hardTimeoutConformanceCases = [
  {
    name: "returns a result that resolves within its time budget",
    operation: "resolve",
    timeoutMs: 100,
    graceMs: 0,
    expected: { timedOut: false, value: "completed" },
  },
  {
    name: "returns a timeout result when the operation never settles",
    operation: "pending",
    timeoutMs: 5,
    graceMs: 0,
    expected: { timedOut: true },
  },
] as const;
