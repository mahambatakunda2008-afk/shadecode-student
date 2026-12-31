export const circuitBreakerConformanceCases = [
  {
    name: "opens at the rolling failure threshold",
    options: { failureThreshold: 2, windowMs: 1_000, openMs: 500 },
    startAt: 100,
    steps: [
      { action: "failure", state: "closed" },
      { action: "failure", state: "open" },
      { action: "attempt", expected: false },
      { action: "advance", ms: 499 },
      { action: "attempt", expected: false },
    ],
  },
  {
    name: "allows one half-open probe and reopens on failure",
    options: { failureThreshold: 1, windowMs: 1_000, openMs: 250 },
    startAt: 0,
    steps: [
      { action: "failure", state: "open" },
      { action: "advance", ms: 250 },
      { action: "state", expected: "half-open" },
      { action: "attempt", expected: true },
      { action: "attempt", expected: false },
      { action: "failure", state: "open" },
    ],
  },
  {
    name: "closes and clears history after a successful probe",
    options: { failureThreshold: 1, windowMs: 1_000, openMs: 100 },
    startAt: 0,
    steps: [
      { action: "failure", state: "open" },
      { action: "advance", ms: 100 },
      { action: "attempt", expected: true },
      { action: "success", state: "closed" },
      { action: "attempt", expected: true },
    ],
  },
  {
    name: "forgets failures outside the rolling window",
    options: { failureThreshold: 2, windowMs: 100, openMs: 500 },
    startAt: 0,
    steps: [
      { action: "failure", state: "closed" },
      { action: "advance", ms: 101 },
      { action: "failure", state: "closed" },
      { action: "attempt", expected: true },
    ],
  },
  {
    name: "honours a provider cooldown longer than the default open duration",
    options: { failureThreshold: 3, windowMs: 1_000, openMs: 100 },
    startAt: 10,
    steps: [
      { action: "failure", cooldownMs: 400, state: "open" },
      { action: "advance", ms: 399 },
      { action: "attempt", expected: false },
      { action: "advance", ms: 1 },
      { action: "state", expected: "half-open" },
      { action: "attempt", expected: true },
    ],
  },
] as const;
