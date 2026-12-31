# SIF-003: Cortex AI-core behavioural conformance

## Purpose

SIF-002 makes the Node implementation canonical and generates the Deno Edge Function mirror. SIF-003 verifies that both runtimes execute the same deterministic policy scenarios, rather than relying on source parity alone.

## Shared conformance coverage

The cases live under `tests/ai-core/` and are imported by both Vitest and Deno test runners.

| Core module | Shared scenarios | Node runner | Deno runner |
|---|---|---|---|
| Circuit breaker | Thresholds, rolling window, open/half-open probe, recovery, provider cooldown | `src/lib/ai-core/circuit-breaker.test.ts` | `supabase/functions/cortex-chat/circuit-breaker_conformance_test.ts` |
| Provider plan | Provider order, media restrictions, remote-only mode, chain budget, hedge policy | `src/lib/ai-core/provider-plan.conformance.test.ts` | `supabase/functions/cortex-chat/provider_plan_conformance_test.ts` |
| Provider coordinator | Ordered fallback, thrown-provider recovery, first-success stop, provider exhaustion | `src/lib/ai-core/provider-coordinator.conformance.test.ts` | `supabase/functions/cortex-chat/provider_coordinator_conformance_test.ts` |
| Provider budget | Remaining-chain caps, fair sharing, Gemini priority share, provider caps, invalid-input clamping | `src/lib/ai-core/budget.conformance.test.ts` | `supabase/functions/cortex-chat/provider_budget_conformance_test.ts` |
| Hard timeout | Completion, hard-timeout abort propagation, and caller cancellation | `src/lib/ai-core/attempt.conformance.test.ts` | `supabase/functions/cortex-chat/hard_timeout_conformance_test.ts` |
| Provider attempt | Policy and breaker skips, success, empty/unusable response, thrown request with cooldown, hard timeout, caller cancellation without breaker penalty | `src/lib/ai-core/provider-attempt.conformance.test.ts` | `supabase/functions/cortex-chat/provider_attempt_conformance_test.ts` |

## Commands

```sh
npm test -- src/lib/ai-core/circuit-breaker.test.ts src/lib/ai-core/provider-plan.conformance.test.ts
deno test supabase/functions/cortex-chat/circuit-breaker_conformance_test.ts
deno test supabase/functions/cortex-chat/provider_plan_conformance_test.ts
deno test supabase/functions/cortex-chat/provider_coordinator_conformance_test.ts
deno test supabase/functions/cortex-chat/provider_budget_conformance_test.ts
deno test supabase/functions/cortex-chat/hard_timeout_conformance_test.ts
deno test supabase/functions/cortex-chat/provider_attempt_conformance_test.ts
npm run check:cortex-ai-core-parity
```

## Boundaries

- Shared scenarios are deterministic and use injected clocks where time is involved.
- Node and Deno keep runtime-specific test adapters, but consume the same scenario definitions.
- These tests do not call external providers or require secrets.
- No provider-routing behaviour is changed by this milestone.
- Authentication and request-limit contracts remain outside this provider-core conformance slice. The Gemini, OpenAI-compatible chat-completion, and Cloudflare transport adapters now accept and forward the provider-attempt AbortSignal into RequestInit. Their Node tests verify forwarding and input immutability. CI explicitly runs these transport tests alongside the provider-attempt and hard-timeout suites. Remaining work: retry policies, normalized provider failure details, correlation/provenance, and end-to-end cancellation against real provider fetch implementations.
- No transcript persistence, training-data collection, or distributed participant compute/data collection is introduced.
- No production deployment or traffic switch is part of this work.

## Current status

Six modules now have shared Node/Vitest and Deno behavioural suites: circuit breaker, provider plan, provider coordinator, provider budget, hard timeout, and provider attempt. Hard-timeout coverage now proves the operation signal is aborted at timeout and caller cancellation is reported separately. Provider-attempt coverage proves caller cancellation does not count as a provider failure. The shared suite now contains 31 deterministic scenarios.

The provider-attempt and abort-propagation changes are newly added; their CI validation is pending. Earlier five-module validation passed in run https://github.com/mahambatakunda2008-afk/shadecode-student/actions/runs/52933722528. Do not treat the expanded suites as green until the latest branch run completes.
