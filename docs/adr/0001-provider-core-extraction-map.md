# Cortex Intelligence Fabric: provider-core extraction map

- Status: implementation inventory
- Date: 2026-12-20
- Source inspected: `src/lib/ai.ts` on the current `main` branch
- Parent decision: [ADR 0001](./0001-cortex-intelligence-fabric.md)

## Why this map exists

The existing `callAI` function is valuable production behaviour, but it is not a portable provider core. It currently combines provider execution policy with Student-specific curriculum retrieval, usage logging, environment access, and application defaults. A safe extraction must preserve the behaviour users already depend on while removing those application dependencies.

This document records the current seams before code is moved. It is not a claim that the provider core has already been extracted.

## Current dependency inventory

| Current concern | Current implementation | Destination |
|---|---|---|
| Curriculum grounding | `getVerifiedCurriculumPromptContext` and grounding safety notes | Student service adapter; pass a bounded, already-grounded prompt/context into the core |
| Usage telemetry | `logAIUsage` and Student feature/subfeature metadata | Student service adapter through a telemetry callback/interface |
| Environment/configuration | `process.env` reads throughout `src/lib/ai.ts` | Explicit validated provider configuration passed into the core |
| Circuit breakers | `providerBreakers` map and `createCircuitBreaker` | Core-owned policy/state, with an injectable clock/state store if cross-isolate persistence is later needed |
| HTTP and time budgets | `fetchWithTimeout`, chain deadline, per-provider deadline, hard timeout grace | Core-owned bounded execution |
| Provider protocol adapters | Gemini, Groq, OpenRouter, Cloudflare, OpenAI, Caimex, optional Ollama and Vercel AI Gateway | Separate provider adapters implementing one narrow interface |
| Student feature defaults | feature/subfeature, user ID, curriculum and paid-provider flags | Service adapter/configuration; user identity must not be inferred by the core |
| Response provenance | currently returned as plain text from `callAI` | Core result metadata: provider, model, elapsed time; service maps remote result to contract mode `cloud` |

## Observed provider execution behaviour to preserve or deliberately change

The inspected implementation currently has these behaviours:

1. Optional local Ollama is attempted first only when configured/preferred and when `remoteOnly` is false.
2. Vercel AI Gateway is attempted before direct Gemini when its API key exists. This is a legacy path and must not be required by the extracted core or canonical service.
3. Gemini uses configured keys and a small ordered model list. A Gemini phase may run concurrently with Groq after the hedge delay.
4. Groq can be started as a hedge against a slow Gemini response, then reused rather than called a second time.
5. OpenRouter and Cloudflare are later direct-provider fallbacks.
6. OpenAI is gated by the explicit paid-AI flag.
7. Caimex is an additional configured provider path.
8. Each provider attempt has a hard timeout race; circuit breakers skip unhealthy providers; Retry-After is interpreted for selected rate-limit/capacity errors.
9. Usage telemetry is best-effort and has its own short wait budget. A telemetry outage must not consume the user's full generation budget.
10. Multimodal requests are not sent to every provider. Provider capability eligibility is part of the routing policy and must remain explicit.

The exact order and eligibility rules must be captured in tests before the extraction changes them. The list above is a source-code inventory, not a recommendation that every provider remain enabled.

## Portable core boundary

The core should receive plain data and explicit dependencies. It must not import Student modules, read `process.env`, know Supabase user IDs, query curriculum tables, or write Student telemetry.

Suggested narrow interfaces:

- `ProviderConfig`: provider ID, enabled flag, model list, endpoint, credential supplied by the server adapter, capabilities, and bounded provider settings.
- `GenerationRequest`: bounded prompt/messages, output token limit, optional validated media parts, and request deadline.
- `ProviderAdapter`: provider ID, supported capabilities, and a generation method that accepts an abort signal and returns text plus model metadata.
- `ProviderPolicy`: ordered eligibility, per-provider budget, total deadline, hedge policy, retry-after policy, and circuit-breaker thresholds.
- `GenerationResult`: text, provider ID, model ID, elapsed time, and safe usage metadata.
- `GenerationFailure`: stable internal category and retryability; raw upstream bodies and secrets must never escape to clients.

The core should use standard Web APIs available in both supported runtimes (Fetch, AbortController, URL, timers, JSON) and avoid Node-only APIs. Runtime compatibility must be proven by both the existing Node/Next test suite and Deno typechecking/tests for the canonical Edge Function.

## Safe extraction sequence

1. Add characterization tests around current provider selection, provider eligibility, retry-after parsing, deadline enforcement, breaker skip/recovery, hedge winner selection, and telemetry failure isolation.
2. Extract pure policy/configuration helpers first. Keep `callAI` as the only production entry point while tests prove no behavioural drift.
3. Extract provider protocol adapters one at a time behind the narrow adapter interface. Do not copy/paste a second chain into Supabase.
4. Extract orchestration/deadline/breaker policy into the portable core and run the same fixtures in Node and Deno.
5. Keep curriculum retrieval, auth, rate limiting, user identity, telemetry persistence and feature-specific prompt construction in service adapters.
6. Disable Vercel AI Gateway in a test environment and prove direct provider operation. Remove the Gateway path from the production provider registry before claiming Vercel independence.
7. Only then connect the canonical authenticated Supabase Cortex chat function and migrate Web/Android/Windows clients.

## Risks and controls

- **Behaviour drift:** protect with characterization tests and compare provider/model metadata, not only generated text.
- **Runtime mismatch:** Deno and Node typechecking are necessary but insufficient; run an Edge Function integration test with mocked provider HTTP endpoints.
- **Secret leakage:** credentials are injected only server-side; errors and telemetry must redact them.
- **Unbounded work:** every adapter must honour abort signals, and the core must retain a hard race so a provider that ignores cancellation cannot hold the request open.
- **Serverless breaker volatility:** current breakers are instance-local. Do not claim global outage memory; a shared store is a later optimisation, not a prerequisite for safe extraction.
- **Provider availability changes:** model IDs, quotas and capabilities must be configuration-driven and tested; do not treat a provider's historical free tier as a guarantee.
- **Multimodal mismatch:** capability declarations must prevent media from reaching unsupported adapters.

## Completion checklist

- [ ] Characterization tests pass against the current implementation.
- [ ] Provider adapters no longer read environment variables directly.
- [ ] Core has no imports from Student, Next.js, Supabase, or Node-only packages.
- [ ] Same core tests pass under Node and Deno.
- [ ] Hard deadlines and abort behavior are tested with a deliberately non-cooperative fake provider.
- [ ] Provider/model metadata is returned internally and mapped to explicit client provenance.
- [ ] Canonical service passes auth, rate-limit, contract, and no-store tests.
- [ ] Vercel AI Gateway is not required and is absent from the production path.
