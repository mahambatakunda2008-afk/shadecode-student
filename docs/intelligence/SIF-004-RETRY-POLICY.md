# SIF-004: Bounded provider retry policy

## Behaviour
- Retries are bounded by `maxAttempts` and a total wall-clock `totalBudgetMs`.
- Known transient HTTP statuses are 408, 425, 429, 500, 502, 503 and 504. `ProviderRequestError` is also retryable and can carry an upstream `retryAfterMs`.
- Other application errors are not retried by default. Callers can inject a `shouldRetry` classifier.
- Backoff is capped exponential delay with optional symmetric jitter. Clock, random source and sleep are injectable for deterministic tests.
- Retry-After delay takes precedence over local backoff. The policy will not wait or start another attempt if the delay plus the configured minimum attempt allowance exceeds the remaining total budget.
- Caller cancellation is checked before each attempt and during the wait. Cancellation propagates and is not converted into a retry.
- The policy does not own provider routing, circuit breakers, transport, or request deadlines. The caller must set a total budget consistent with its enclosing provider-chain deadline.

## Shared conformance
The same scenario definitions are consumed by Vitest and Deno. They cover transient recovery, permanent failure, maximum attempts, Retry-After, exhausted budget, success short-circuit, and cancellation during backoff.

## Validation
Pending CI on the SIF-004 branch. No production provider-routing change or deployment is included.
