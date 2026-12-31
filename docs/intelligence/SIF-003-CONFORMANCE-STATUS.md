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
| Hard timeout | Completion within budget and non-settling operation timeout | `src/lib/ai-core/attempt.conformance.test.ts` | `supabase/functions/cortex-chat/hard_timeout_conformance_test.ts` |

## Commands

```sh
npm test -- src/lib/ai-core/circuit-breaker.test.ts src/lib/ai-core/provider-plan.conformance.test.ts
deno test supabase/functions/cortex-chat/circuit-breaker_conformance_test.ts
deno test supabase/functions/cortex-chat/provider_plan_conformance_test.ts
deno test supabase/functions/cortex-chat/provider_coordinator_conformance_test.ts
deno test supabase/functions/cortex-chat/provider_budget_conformance_test.ts
deno test supabase/functions/cortex-chat/hard_timeout_conformance_test.ts
npm run check:cortex-ai-core-parity
```

## Boundaries

- Shared scenarios are deterministic and use injected clocks where time is involved.
- Node and Deno keep runtime-specific test adapters, but consume the same scenario definitions.
- These tests do not call external providers or require secrets.
- No provider-routing behaviour is changed by this milestone.
- Authentication, request limits, transport-level abort propagation, retry policies, and correlation/provenance still require additional dedicated contract coverage.
- No transcript persistence, training-data collection, or distributed participant compute/data collection is introduced.
- No production deployment or traffic switch is part of this work.

## Current status

Circuit-breaker, provider-plan, and provider-coordinator conformance cases are implemented. The shared cases passed in Deno, and Node typecheck, lint, Vitest, and production build passed in the latest full CI run: https://github.com/mahambatakunda2008-afk/shadecode-student/actions/runs/52932958924.
