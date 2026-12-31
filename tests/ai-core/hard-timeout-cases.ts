export const hardTimeoutConformanceCases = [
  {
    name: "returns a result that resolves within its time budget",
    operation: "resolve",
    timeoutMs: 100,
    graceMs: 0,
    expected: { timedOut: false, cancelled: false, value: "completed" },
  },
  {
    name: "returns a timeout result when the operation never settles",
    operation: "pending",
    timeoutMs: 5,
    graceMs: 0,
    expected: { timedOut: true, cancelled: false },
  },
  {
    name: "aborts the operation signal when its timeout expires",
    operation: "observe-abort",
    timeoutMs: 5,
    graceMs: 0,
    expected: { timedOut: true, cancelled: false },
    expectedAborted: true,
  },
  {
    name: "returns caller cancellation separately from timeout",
    operation: "caller-cancel",
    timeoutMs: 100,
    graceMs: 0,
    expected: { timedOut: false, cancelled: true },
    expectedAborted: true,
  },
] as const;
