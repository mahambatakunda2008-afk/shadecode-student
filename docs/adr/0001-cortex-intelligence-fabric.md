# ADR 0001: One cross-platform Cortex Intelligence Fabric

- Status: Accepted for implementation planning
- Date: 2026-12-20
- Scope: Cortex companion chat across Web, Android, and Windows, with a path to unify other ShadeCode AI features.

## Context

The concrete source-code boundary and extraction hazards are recorded in [the provider-core extraction map](./0001-provider-core-extraction-map.md). This map is an implementation inventory, not evidence that extraction is complete.

Cortex must behave consistently across first-class Web, Android, and Windows clients. Native clients must not depend on the Student website being online. Provider credentials must remain server-side. Local inference is a separate execution path and must never be represented as a cloud response.

The current implementation has two materially different server-side AI paths:

1. The Student Next.js server uses `src/lib/ai.ts` through `callAI`. It includes provider fallback, time budgets, circuit breakers, telemetry, optional curriculum grounding, and provider-specific integrations. It also imports application-specific modules and relies on `process.env`, so it is not currently a portable module that can simply be imported into a Deno Edge Function.
2. Several Supabase Edge Functions use their own smaller provider paths. For example, `native-cortex-verify` calls the shared Gemini helper and then has local Groq/OpenRouter fallback logic. `native-learn-generate` also calls the Gemini helper. This is useful existing infrastructure, but it is not yet the same orchestration implementation as `callAI`.

The web companion endpoint, `POST /api/cortex/chat`, authenticates the user and calls `callAI`, but returns a legacy `{ reply, mode: "live" }` response. The versioned contract in `contracts/v1` requires request correlation and explicit execution provenance (`local`, `cloud`, or `cached`).

Creating another chat-only Gemini/Groq/OpenRouter chain would deepen the split and is explicitly not the desired architecture.

## Decision

Build one provider-neutral Intelligence Fabric behind a canonical authenticated service that all three clients can reach directly.

The first shared remote transport will be a dedicated Supabase Edge Function for Cortex companion chat, because native clients already use Supabase directly and the Edge Function can validate Supabase access tokens without routing through the Student website. This is a transport and deployment decision, not permission to create another provider router.

The provider orchestration itself must be a single reusable implementation. Before the canonical chat endpoint is considered production-ready, extract the provider execution policy from `src/lib/ai.ts` into a runtime-portable module that can run in the chosen Edge runtime. Keep application-specific adapters (curriculum retrieval, usage telemetry, rate limiting, and database access) outside that core. Do not copy the provider chain into the new function.

The current `callAI` implementation optionally routes first through Vercel AI Gateway when `AI_GATEWAY_API_KEY` is configured. Vercel AI Gateway must not become a required hosting, deployment, or runtime dependency for ShadeCode. The portable provider core must support direct provider adapters and continue to function with that Gateway disabled. Treat the Gateway adapter as a legacy optional compatibility path during extraction, and remove it from the production path before declaring the shared Intelligence Fabric independent of Vercel.

The shared provider core must own:
- provider/model registry and configuration;
- provider ordering, eligibility, fallback, and optional hedging;
- per-provider and whole-request time budgets;
- circuit-breaker behaviour and retry-after handling;
- bounded request/response sizes and cancellation;
- safe provider error normalization;
- provider/model execution metadata. The provider registry must not require Vercel AI Gateway; direct provider adapters remain independently usable.

The service adapters must own:
- Supabase bearer-token verification and user identity;
- per-user rate limits and abuse controls;
- user-scoped curriculum/context retrieval where explicitly enabled;
- usage accounting and privacy-safe telemetry;
- mapping to the versioned Cortex request/response/error contracts.

All provider secrets stay in server-side environment variables. Clients may send capability hints, but hints are advisory and never authorize access to tools, data, or privileged capabilities.

## Request and response behaviour

- Web, Android, and Windows use the same `contracts/v1` request and response shapes.
- Every request carries a UUID `requestId`; the service echoes it on success and failure.
- Every response identifies `mode` as `cloud` for this remote service. A local model must return `local` from the client-side local runtime, not from the cloud service.
- `cached` is reserved for a real, explicitly identified cache result. A normal provider response must not be labelled cached.
- No conversation persistence is introduced by this ADR. Any future persistence or memory feature requires a separate, explicit user-controlled design.
- The web Next.js route becomes a compatibility adapter during migration. It must not remain a separate provider execution path once the canonical service is adopted.
- Native clients call the canonical service directly; they do not call the Student website API.

## Migration sequence

1. **Baseline and safeguards:** preserve current `callAI` behaviour with characterization tests for provider order, timeouts, fallback, circuit breakers, usage metadata, and error handling. Record which application-specific behaviours are adapters rather than provider-core responsibilities.
2. **Extract the provider core:** move provider execution policy into one runtime-portable module. Keep `callAI` as a compatibility facade while existing Student features migrate. The extraction must not silently change provider order, budgets, or paid-provider eligibility.
3. **Canonical authenticated endpoint:** implement the Cortex chat Edge Function using the extracted core, the v1 contracts, Supabase user verification, request bounds, rate limiting, and request correlation. Do not ship a second provider chain.
4. **Web migration:** update `/api/cortex/chat` to validate/forward the v1 contract or become a thin compatibility adapter. Add tests for v1 response provenance and legacy compatibility.
5. **Android remote lane:** add authenticated transport to the canonical endpoint. Preserve local GGUF/ML Kit inference as a separate first-choice or user-selected local lane; if local inference is unavailable, use the canonical cloud service only when the user is authenticated and network access is available.
6. **Windows native client:** implement the same contract and authentication flow in the selected native Windows application. Do not use a WebView or the Student website as a hidden dependency.
7. **Unification:** migrate other AI features to the same provider core incrementally, with feature-specific grounding and validation adapters. Remove duplicated provider chains only after equivalent behaviour is verified.

## Security and privacy requirements

- Verify the access token server-side on every remote request. Never trust a client-supplied user ID.
- Keep service-role keys and provider keys off clients.
- Apply per-user rate limits and bounded input/output/time budgets.
- Treat conversation history as untrusted user content, not as system instructions.
- Do not persist chat transcripts by default.
- Do not enrol devices or user data in model training. Any future contribution must be explicit, revocable, bounded, and transparent.
- Return safe errors; never expose provider credentials, raw upstream payloads, or private telemetry.
- Set no-store response headers for authenticated chat.

## Consequences and trade-offs

**Benefits**
- One remote chat contract and one provider execution policy for all platforms.
- Android and Windows remain independent of the Student website.
- Local and cloud execution remain distinguishable.
- Provider credentials and orchestration stay server-side.
- Existing Next.js features can migrate gradually through a compatibility facade.

**Costs**
- Extracting `callAI` is a real refactor because it currently includes Next.js/application-specific dependencies.
- The canonical service adds a network hop for web until the web client calls it directly.
- Supabase Edge runtime limits and deployment behaviour must be tested against the extracted provider core.
- Existing specialist Edge Functions will remain temporarily divergent until each is migrated and verified.

## Exit criteria

This ADR is implemented for Cortex chat only when:
- one provider-core implementation is used by the canonical service;
- the canonical service works with Vercel AI Gateway credentials absent and does not depend on Vercel hosting;
- Web, Android, and Windows pass the same contract fixtures;
- remote requests authenticate and enforce user-level limits;
- provider/model and execution provenance are explicit;
- local Android responses remain available without network access and are never mislabelled as cloud;
- the web endpoint no longer owns a separate provider chain;
- tests cover malformed requests, unknown styles, unauthenticated access, rate limits, provider exhaustion, timeouts, request correlation, and no-store behaviour.

A successful web build alone does not satisfy these criteria.


### Provider registry implementation checkpoint

The first portable registry implementation now exists in `src/lib/ai-core/provider-registry.ts`. It defines the seven direct providers, their local/remote execution class, text/media capabilities, required credential-name metadata, endpoint requirement, paid-policy gate, and shared-budget participation. It accepts a server-owned, secret-free availability snapshot and converts it to the existing provider plan.

The registry also has a strict runtime parser for configuration snapshots. It rejects unknown provider IDs and malformed boolean policy flags. The Student Next.js adapter is currently the only environment reader; it passes availability booleans into the portable contract. Provider secret values are not part of the registry or configuration snapshot.

This is an intermediate internal TypeScript contract. It is not yet the final shared JSON fixture or cross-language contract for the Supabase Edge Function, Android, and Windows.
