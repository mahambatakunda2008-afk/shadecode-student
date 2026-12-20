# Cortex Native Integration Plan

**Architecture decision:** Cortex is not required to be a web application. ShadeCode Student's Android and Windows clients are first-class product surfaces. The web client is also first-class, but it must not be a runtime dependency of either native client.

## Current repository evidence (2026-12-20)

- The repository contains an Android application project under `android/`, with Kotlin/Jetpack Compose documented in `android/README.md`. The README describes native authentication, Room storage, DataStore, WorkManager, offline lesson access, and native Cortex runtimes.
- The repository contains a `windows/ShadecodeStudent.sln` solution file. Its project entries point to `src\Shadecode.Student.Core\Shadecode.Student.Core.csproj` and `src\Shadecode.Student.App\Shadecode.Student.App.csproj`.
- Those referenced paths are not present in the current repository tree: `src/` contains the Next.js application directories (`app`, `components`, `context`, `contexts`, `hooks`, `lib`, `server`, etc.), and there is no `windows/src/` directory. Therefore the Windows solution currently has unresolved project references and is not evidence of a buildable Windows client.
- The dedicated `shadecode-cortex` repository currently contains a web preview and Cloudflare Pages adapter. That web preview is an integration prototype, not a requirement for native execution.
- The Student web API route `POST /api/cortex/chat` uses the existing `callAI` provider router. It requires an authenticated bearer token and server-side Supabase credentials. The Supabase service-role key must remain server-only.

### Android Cortex source audit

The Android tree contains `NativeCortex.kt`, `NativeCortexOrchestrator.kt`, `NativeCortexRouter.kt`, `NativeCloudCortex.kt`, and `NativeCortexInsights.kt`.

- The orchestrator currently exposes lesson generation: it attempts a ready GGUF model, then the on-device Gemini Nano adapter, then the authenticated Supabase Edge Function.
- `NativeCortex.kt` implements local lesson generation through ML Kit GenAI Prompt. It is not, by itself, a general-purpose chat implementation.
- `NativeCloudCortex.kt` calls the native lesson-generation Edge Function directly. It does not depend on the Next.js website.
- The router enumerates broader task types (including chat and explanation), but the inspected orchestrator path only demonstrates lesson generation. An enum entry is not proof that a feature is implemented.
- `NativeCortexInsights.kt` displays account insights and practice activity; it is not the general companion conversation interface.

**Conclusion:** Android already has meaningful native Cortex learning-generation components and a cloud-independent route for local lesson generation when a supported local model is available. Do not overstate this as full native companion-chat parity. General chat, shared memory/tool orchestration, and cross-platform contracts still need implementation and tests.

### Android offline companion-chat foundation

Android now has `NativeCortexChatPrompt.kt`, `NativeCortexChatOrchestrator.kt`, and an on-device reply method in `NativeCortex.kt`. The orchestrator tries an installed, supported GGUF model through the existing llama.cpp runtime, then the ML Kit GenAI Prompt adapter. It returns an explicitly local/offline execution result, or `null` when no supported local model can answer.

A native Compose conversation screen is now connected from the Student top bar. It supports the four teaching styles, bounded multi-turn context, a temporary in-memory transcript, explicit local-provider status, clear/close actions, and a visible unavailable state when no local model can answer. It does not persist the transcript and does not send messages to a server.

This is now a usable local-chat UI foundation, not complete cross-platform companion chat: there is no authenticated remote fallback or native companion-chat endpoint yet, and the screen has not been verified by the latest CI run at the time of this update. It deliberately does not pretend to have cloud capability when disconnected.

### Shared conversation contract implementation

The Cortex repository now defines versioned JSON Schemas for chat requests, responses and errors under `contracts/v1/`. Android now has a Kotlin implementation in `NativeCortexChatContract.kt`, with unit tests for request validation, role restrictions, request/response correlation, execution provenance and stable errors.

The Android client now consumes the local contract types for its in-memory chat flow. The web route now accepts the versioned v1 request contract and returns correlated responses with explicit cloud provenance, while retaining the legacy `{ reply, mode: "live" }` response for existing callers. It forces remote-only inference so a configured server-local Ollama instance cannot be mislabelled as cloud. This remains an interim Next.js adapter using `callAI`; it is not yet the canonical Supabase Edge service. Android still has no authenticated remote companion-chat transport. The strict teaching-style parser fix has passed Android unit tests. Emulator smoke run `50657062569` passed: debug APK built, native runtime architectures checked, and the app installed and launched on a Pixel 6 emulator. Android release workflow `50657131562` subsequently completed successfully: unit tests, instrumentation-test compilation, debug APK build, Pixel 6 emulator install/launch, signed release APK and Play Store AAB builds, signature/package metadata verification, uploads, and release checksums all passed.

## Architecture decisions

- `docs/adr/0001-cortex-intelligence-fabric.md` defines the single cross-platform provider orchestration and authenticated service migration. The canonical native transport is a Supabase Edge Function, but it must use the extracted shared provider core; a second chat-specific provider chain is prohibited.
- `docs/adr/0002-native-windows-client.md` selects Kotlin/JVM with Compose Multiplatform Desktop for the native Windows client. The existing `.sln` points to missing .NET projects and is stale; it will be retired only after the new Gradle desktop application is verified.

## Latest verification checkpoint (2026-12-20)

- Student CI on commit `9306f8c`: typecheck, lint, test and production build passed; database contract jobs passed (some optional jobs were skipped by workflow conditions).
- CodeQL on commit `9306f8c`: C/C++, JavaScript/TypeScript and Actions analyses passed.
- Android unit tests passed on the strict teaching-style parser fix commit `726e2d5`.
- Android emulator smoke run `50657062569`: debug APK built and installed/launched on a Pixel 6 emulator successfully.
- Android release run `50657131562`: completed successfully. Signed release APK and Play Store AAB were built, package metadata and signatures verified, both artifacts uploaded, and checksums generated/uploaded.
- These workflow results apply to their recorded commit SHAs. Documentation commits after those runs do not change Android source, but a fresh run against the final source commit is still required before release.

## Web contract migration checkpoint (2026-12-20)

- `POST /api/cortex/chat` accepts the versioned v1 request envelope (`contractVersion`, UUID `requestId`, one of the four supported teaching styles, bounded messages, optional boolean capability hints) and rejects unsupported properties.
- V1 success responses echo `requestId`, return `contractVersion: 1`, and identify the remote execution as `{ mode: "cloud", offline: false }`.
- V1 errors use stable error codes and retryability metadata when a valid request ID is available. Authenticated requests remain rate-limited and responses are `no-store`.
- Legacy request/response compatibility remains for existing web callers. Unknown teaching styles are rejected rather than silently converted to Guided.
- `callAI` now supports a `remoteOnly` option. The Cortex web route uses it so the response cannot be a server-local Ollama result mislabeled as cloud.
- Regression tests cover v1 success, request correlation, authentication errors, unsupported fields and unknown teaching styles. The CI run for the v1 changes is queued/running; do not mark these changes verified until that run passes.
- This is a contract migration, not the final service architecture: the route still invokes the Next.js `callAI` facade. The canonical authenticated Edge service and portable provider-core extraction remain outstanding.

## Target architecture

1. **Shared Cortex contracts:** Versioned, platform-neutral request/response types for conversations, teaching modes, tool requests/results, memory operations, capability declarations, and errors.
2. **Shared domain behaviour:** Teaching-style selection, prompt/context policy, memory consent rules, safety checks, tool authorization and orchestration. Keep this independent of React, Next.js, Compose UI, and Windows UI frameworks.
3. **Platform adapters:** Android and Windows implement local persistence, notifications, file access, connectivity, secure credential storage, and offline model adapters using their native APIs.
4. **Shared intelligence service:** When online inference is requested, clients call a trusted authenticated service that forwards to the existing ShadeCode Intelligence Fabric. Reuse existing provider selection, fallback, budgets, retries and telemetry. Never ship provider secrets or Supabase service-role credentials in client binaries.
5. **Web client:** Implements the same contracts and core workflows. Browser security constraints may require platform-specific alternatives, but not a deliberately inferior product.

## Offline requirements

- App launch, local settings, local conversations and user-approved memory must work without network access.
- Offline capability must be explicit: local model, cached content, deterministic tools, or unavailable cloud feature. Never disguise a cached or local answer as a live cloud answer.
- Cloud sync and cloud inference are enhancements. Authentication may be required for account sync and remote services, but previously provisioned local data must remain accessible under the product's documented local-data policy.
- User memory is inspectable, editable, exportable and deletable. No silent conversation retention.
- No device may be silently enrolled in distributed inference or training. Any participation must be opt-in, revocable and resource-bounded.

## Implementation sequence

1. Stabilize and verify the authenticated web/API route without making it a native dependency.
2. Inventory the existing Android Cortex runtime and map it to the shared contracts. Preserve working native functionality.
3. Create a platform-neutral contract package and contract tests.
4. Adapt Android to those contracts and add offline behaviour tests.
5. Implement the Kotlin/JVM + Compose Desktop Windows application as defined in ADR 0002; replace the stale .NET solution only after the Gradle app is verified.
6. Implement Windows local storage and offline Cortex interfaces.
7. Bring web onto the same contracts and verify capability parity.
8. Run end-to-end, offline, account-isolation, permission, and recovery tests on each platform.

## Immediate blockers and release gates

- **Windows buildability:** The current .NET solution references two missing project files. The selected replacement is Kotlin/JVM + Compose Desktop; the desktop app does not yet exist and must be built and verified.
- **Android runtime inventory:** Confirm which Cortex capabilities are actually implemented in Kotlin source and which are currently only documented or delegated to remote services.
- **Service authentication:** Verify that the service validates the bearer token server-side. A client-provided user ID is never an identity proof.
- **End-to-end inference:** The CI test suite is not a live deployment test. Verify a real authenticated request through the deployed service before claiming the live path works.
- **Parity:** A feature is complete only when its supported behaviour and limitations are documented and tested across Web, Android and Windows.

## Definition of done

Cortex is not considered native-ready until Android and Windows launch independently of the website, preserve useful local functionality offline, use the shared versioned contracts, keep privileged secrets server-side, and pass platform-specific tests. A web deployment alone does not satisfy this definition.


## Provider-core extraction checkpoint (2026-12-20)

- The v1 chat route regression test initially failed because its assertion expected a literal backslash-n and the old raw transcript shape. The route's structured teaching-style prompt was correct; the test was corrected to assert the actual newline-delimited user turn. Commit: `a3aa62a`.
- Added `src/lib/ai-core/policy.ts`, a runtime-portable module containing Retry-After parsing and deterministic Groq model-chain construction. It has no Node, Next.js, Supabase, Student, or environment imports.
- `src/lib/ai.ts` now delegates these two policy primitives to the portable module while preserving the existing exported `groqModelChain` and `parseRetryAfterMs` compatibility surface.
- Added policy tests for delta-seconds, HTTP-date, invalid/expired values, default model order, and explicit model overrides.
- Commits: `83aa24e` (wire portable policy into existing router), `2383f5b` (portable policy module), `cff6335` (tests).
- This is the first small extraction seam only. Provider adapters, orchestration, deadlines, hedging, circuit-breaker state and telemetry are still inside the Student-specific `callAI` implementation. Do not call the provider core extracted or the canonical Edge service ready.
- The CI run on the v1 route-test fix commit `a3aa62a` is separate from the later policy-module commits. A fresh CI run for current head `cff6335` is queued as run `50659441006`; wait for its full typecheck/lint/test/build result before marking the latest source verified.
- Android release workflow `50657131562` is complete and successful. This proves the pipeline can produce verified signed artifacts; it is not yet a tagged public release and does not establish Web/Android/Windows feature parity.

## Portable provider-core extraction update (2026-12-20)

- CI run `50659373594` completed successfully for its recorded head: typecheck, lint, tests, production build, and the enabled database contract jobs passed. This run predates the circuit-breaker extraction below.
- Extracted the circuit-breaker state machine into `src/lib/ai-core/circuit-breaker.ts`. It is runtime-portable and has no Node, Next.js, Supabase, environment, or Student imports.
- `src/lib/aiCircuitBreaker.ts` remains as a compatibility facade for existing application imports and continues to export the exam-specific breaker. The main `src/lib/ai.ts` router now imports the portable implementation directly.
- This preserves the current closed/open/half-open behaviour, rolling failure window, single recovery probe, and provider-supplied cooldown handling. Existing circuit-breaker tests continue to exercise the compatibility surface; the new CI run must confirm both import paths typecheck and pass.
- Commits: `50c09e1` (portable state machine), `8ef62ff` (compatibility facade), `cb21ac8` (main router uses portable core).
- CI run `50660015292` was queued for the compatibility-facade commit when this checkpoint was written. Do not mark the new extraction verified until a run covering the final source head passes.
- Provider request adapters, orchestration, deadlines, hedging, and telemetry are still coupled to the Student app. The next extraction should characterize provider ordering and attempt lifecycle before moving that logic, rather than copy the 36 KB router wholesale.

## Provider-attempt lifecycle extraction update (2026-12-20)

- CI completed successfully for the previous circuit-breaker extraction checkpoint: run `50660035888` passed, and the Android workflow `50660035850` passed. These runs cover the circuit-breaker source and documentation checkpoint.
- Added `src/lib/ai-core/attempt.ts` with a portable `runWithHardTimeout` primitive. It races an operation against a hard deadline, returns an explicit timeout result, propagates provider errors, and always clears its timer. It uses only standard runtime timers and has no application or provider imports.
- Added focused tests for successful completion/timer cleanup, a never-settling operation, propagated errors, and invalid timeout values.
- Updated `src/lib/ai.ts` so its existing provider attempt wrapper delegates the hard race to the portable primitive. Breaker accounting, logging, provider-specific error handling and response-quality checks remain in the application layer for now.
- Commits: `8119d5c` (portable attempt primitive), `afdff04` (initial focused tests), `7c5fa6b` (router integration), `e5fd88e` (helper cleanup), `371e82c` (test import correction).
- This is deliberately not a full provider orchestrator extraction. Provider eligibility/order, budget allocation, Gemini/Groq hedging, Retry-After classification, provider adapters, telemetry and breaker lifecycle coordination remain in `src/lib/ai.ts`. The next safe step is to characterize and extract pure budget/eligibility policy while keeping provider transports and application telemetry behind adapters.
- CI for the final attempt-helper source commit must pass before calling this checkpoint verified.

## Provider budget-policy extraction update (2026-12-20)

- Extracted `calculateProviderTimeout` into `src/lib/ai-core/budget.ts`. The policy is deterministic and runtime-portable: the app supplies the remaining chain time, provider set, attempted providers, per-provider cap, hard-timeout grace, and Gemini phase share.
- The policy preserves the existing behaviour: non-shareable providers use the fixed cap; shareable providers receive a fair slice of remaining time; repeat model attempts reserve another slot; Gemini can receive its configured priority share; no attempt can exceed the remaining chain budget.
- Added focused tests for fixed caps, fair sharing, repeat attempts, Gemini priority, exhausted budgets and zero remaining time.
- `src/lib/ai.ts` now delegates its provider timeout calculation to the portable policy. Environment-based provider discovery, clock ownership and attempted-provider state remain in the app orchestrator.
- Commits: `09e694f` (portable budget policy), `85d987b` (policy tests), `e23ee71` (router integration).
- The attempt-helper CI for final source commit `371e82c` was queued at the time of this update. The budget-policy commits also require a fresh CI run. Do not mark either extraction verified until their tests, typecheck, lint and production build pass.

### Portable provider planning extraction (2026-12-20)

- Added `src/lib/ai-core/provider-plan.ts`, a runtime-portable policy that converts an explicit provider-configuration snapshot into the existing ordered provider list, the eligible shared-budget provider list, and the Gemini/Groq hedge pair.
- Added unit coverage for provider ordering, media restrictions, remote-only behaviour, budget-sharing eligibility, and the hedge pair.
- `src/lib/ai.ts` now builds this plan from server configuration and uses it to gate provider execution and populate the shared timeout-budget policy. Provider transports, authentication, environment access, telemetry, and orchestration remain in the application adapter; this extraction does not yet make the whole router Deno-ready.
- The existing Vercel AI Gateway remains an optional provider adapter, not a required hosting/runtime dependency. Direct providers remain configured independently.
- Verification status: source and tests are committed, but the workflow for this commit must pass before this extraction is marked CI-verified.

### Portable provider error extraction (2026-12-20)

- Added `src/lib/ai-core/provider-error.ts` with a runtime-portable `ProviderRequestError`. It preserves a safe error message and accepts only finite, positive retry delays.
- Added tests for error identity, message preservation, retry-delay rounding, and invalid-delay rejection.
- `src/lib/ai.ts` now imports the shared error type; Gemini, Groq, OpenRouter and Cloudflare retry handling continues to use the same `retryAfterMs` field.
- This removes another application-local type from the provider execution boundary. HTTP response parsing and provider-specific error interpretation remain adapter responsibilities.
- Verification status: committed; CI is pending.

### Portable provider hedging extraction (2026-12-20)

- Added `src/lib/ai-core/hedge.ts` with a runtime-portable two-attempt coordinator. It starts the primary immediately, starts the secondary only after the configured delay, and returns the first non-null result. If both attempts are unusable, it returns null.
- The helper does not own cancellation or transport timeouts; each provider attempt remains responsible for enforcing its hard timeout. The helper clears its delay timer on both normal and early-rejection paths.
- Added tests for primary wins, delayed secondary start, null results, rejected attempts, disabled secondary, invalid delays, and timer cleanup.
- `src/lib/ai.ts` now delegates the Gemini/Groq hedge to this shared helper. Existing sequential fallback remains in place when the primary completes before the hedge delay or when both hedged attempts fail.
- Verification status: committed; GitHub CI is pending. Existing end-to-end provider-chain tests remain the compatibility guard.

### Portable provider-attempt execution extraction (2026-12-20)

- Added `src/lib/ai-core/provider-attempt.ts` to coordinate one bounded provider attempt using injected transport, timeout policy, circuit breaker, retry-delay extraction, output validation and observability callbacks.
- The shared executor now owns the attempt lifecycle: budget gate, breaker gate, hard timeout, usable-output check, breaker success/failure recording and failure callback.
- The Next.js adapter still owns provider-specific HTTP calls, secrets, telemetry formatting and console logging. Those remain outside the portable core by design.
- `src/lib/ai.ts` now delegates its former `tryProvider` implementation to this executor. The existing provider chain continues to determine ordering and fallback.
- Added tests for successful output, empty output, hard timeout, Retry-After cooldown propagation, open-breaker skipping and exhausted-budget skipping. Empty-output telemetry retains the previous string-shaped error value to avoid changing existing analytics semantics.
- Verification status: source and tests committed; CI has not yet reported a result for this extraction.

## Portable chat-completions protocol extraction

- Added `src/lib/ai-core/chat-completions.ts` as a dependency-free protocol helper for providers that expose OpenAI-compatible chat completions.
- `buildChatCompletionsBody` builds the shared model/messages/max-token shape and supports optional reasoning-effort and provider fallback-model fields without embedding credentials or network transport.
- `readChatCompletionText` validates the common response envelope and reads either standard string content or text-part arrays.
- The existing application router now uses these helpers for Groq, OpenRouter, OpenAI and Caimex request/response handling. Provider URLs, authentication headers, retry rules, model selection and provider-specific errors remain in the application adapter.
- Tests cover the common request shape, optional fields, standard content, multipart text content and malformed responses.
- This is a protocol extraction, not yet a complete portable provider registry or canonical service. Gemini's distinct generateContent protocol, HTTP transport, secrets, grounding, telemetry and authentication remain outside this helper.

## Portable Gemini content protocol extraction

- Added `src/lib/ai-core/gemini-content.ts` for Google's distinct `generateContent` request and response envelope.
- The request builder keeps the existing 40-image cap, page labels, token limit, temperature and opt-in JSON response behavior.
- The response parser joins all text parts and preserves prompt-level, safety and recitation block signals for the application adapter to turn into provider failures.
- The router still owns API-key rotation, HTTP transport, timeout handling, model availability tracking, retry/circuit-breaker behavior and telemetry.
- Unit tests cover text-only requests, bounded labelled media, JSON mode, multi-part responses and blocked/missing content.
- The OpenAI-compatible and Gemini protocol helpers are portable protocol modules, not a complete provider runtime. Authentication, provider registry and service orchestration remain to be extracted.

## Shared OpenAI-compatible transport extraction

- Added `src/lib/ai-core/chat-completion-transport.ts` as an injectable HTTP adapter around the common chat-completions protocol.
- It accepts the endpoint, request headers/body, timeout transport and provider-specific error policy as inputs; it does not read environment variables or own credentials.
- It handles non-success responses, optional bounded error details, configured Retry-After statuses and common response parsing.
- Groq, OpenRouter, OpenAI and Caimex now use this adapter from the existing application router. Their endpoint URLs, credentials, model selection, custom headers, model fallback settings and retry status rules remain provider-specific at the call site.
- Tests cover injected transport arguments, successful response parsing, provider-labelled HTTP errors, bounded details and Retry-After normalization.
- This extraction reduces duplicated HTTP mechanics, but the router still owns provider selection, environment configuration, grounding, telemetry, chain budgeting and provider-specific policy. It is not yet the canonical cross-platform provider runtime.

## Portable Cloudflare Workers AI adapter extraction

- Added `src/lib/ai-core/cloudflare-ai.ts` to own the Cloudflare Workers AI request body, authenticated request, response parsing and bounded upstream error detail.
- Credentials, endpoint, prompt, token limit, timeout transport and Retry-After parsing are injected. The adapter does not read environment variables or depend on Next.js.
- The application router now delegates Cloudflare requests to this adapter while retaining model selection, account configuration, provider budgeting, circuit-breaker execution and telemetry.
- Tests cover request construction, authentication header, successful output, malformed success responses, upstream error details and Retry-After.
- The portable provider layer now has shared OpenAI-compatible transport plus dedicated Gemini and Cloudflare protocol adapters. Ollama, Gateway and the overall provider registry/orchestration are still application-owned.

## Portable Gemini HTTP adapter extraction

- Added `src/lib/ai-core/gemini-transport.ts` to execute Gemini `generateContent` requests using injected credentials, timeout transport and retry-after parsing.
- It owns the HTTP request, bounded upstream error detail, 503 cooldown normalization and response/safety parsing.
- The application router retains Gemini API-key rotation, model selection, model-outage memory, timeout-abort policy, provider breaker scope, budget and telemetry.
- Tests cover authenticated URL construction, multi-part text output, 503 default cooldown, upstream Retry-After and safety-block handling.
- The Gemini protocol builder/parser and HTTP adapter are now separated from the application router. The router remains the owner of provider orchestration and environment configuration.


## Portable Ollama transport extraction (2026-12-20)

- Added `src/lib/ai-core/ollama-transport.ts`, an environment-independent Ollama `/api/chat` adapter. The caller supplies the endpoint, model, prompt, token limit, timeout and fetch implementation; the adapter owns only request serialization, HTTP status handling and response parsing.
- Added focused tests for request shape, HTTP failure handling and malformed/missing response content.
- Updated `src/lib/ai.ts` to delegate its existing local Ollama attempt to the portable adapter. Provider ordering, local-versus-remote policy, breaker state, the 3.5-second cap, overall budget and telemetry remain in the application router.
- This is a transport extraction, not a claim that Ollama is available on every native device. Android and Windows still need their own local model runtimes and platform adapters.
- Commits: adapter `6b358ffe26a7d02a3cea7754d888f07a5f0056f5`; tests `dc4e0ef810b3124fcf809f1c8069eb0e1fdd119b`; router integration `03b1b64839c738df53199e7fa103a8610674bb14`.
- Verification: the new tests and router integration have been committed, but the latest GitHub Actions run is queued. Do not treat this extraction as CI-verified until that run completes successfully.


## Vercel AI Gateway removal checkpoint (2026-12-20)

- Removed the Vercel AI Gateway provider from the production `callAI` execution path and from the portable provider plan. The router now proceeds through the configured direct providers, retaining existing provider-specific fallback, budget, breaker and telemetry behaviour.
- Removed the Gateway-only response parser import and Gateway credential/model environment reads from the production router. Existing direct provider adapters remain responsible for their own authenticated upstream requests.
- Updated provider-plan tests to assert the direct-provider order without a Vercel Gateway slot.
- This removes the production inference dependency on `ai-gateway.vercel.sh`; it does not by itself migrate hosting or prove that every direct provider is configured in a deployment.
- Verification is pending the GitHub Actions run for these commits. Keep any obsolete Gateway secrets out of future deployment configuration; do not delete deployment secrets automatically as part of code migration.


## Portable provider registry and configuration contract (2026-12-20)

- Added `src/lib/ai-core/provider-registry.ts` with a static provider catalogue for Ollama, Gemini, Groq, OpenRouter, Cloudflare, OpenAI and Caimex.
- The registry records execution location (local/remote), supported capabilities (text/media), credential variable names (names only, never values), endpoint requirements, paid-provider policy and shared-budget participation.
- Added a secret-free `ProviderConfiguration` snapshot and `buildProviderPlanFromConfig`. It converts runtime availability flags and request policy into the existing portable provider plan.
- Updated `src/lib/ai-core/provider-plan.ts` to consume the shared `ProviderId` type. Updated `src/lib/ai.ts` so environment reads remain in the Next.js adapter and only boolean availability information crosses into the portable registry.
- Added tests for registry completeness, local endpoint requirements, remote credential requirements, paid-provider gating, existing provider order, media restrictions, remote-only policy and shared-budget eligibility.
- This is an internal TypeScript contract, not yet the final cross-language JSON contract used by Kotlin/Windows/Deno. The next step is to add runtime-safe validation and fixtures shared by the canonical Edge Function and clients.
- Commits: registry `d999f719e73443960c06a0dad295266d56fae776`; provider plan `934f58397aa66ddd6f2da4edb270e64d1c7d404e`; tests `848945b1ce23647c923e2ee77305556017931aae`; application adapter `72565ddc5abeb5544238241f22273e3c5ad24034`.
- Verification: awaiting GitHub Actions. These changes are committed but not yet CI-verified.


- Follow-up hardening: provider eligibility now consults registry capability and paid-policy metadata, while shared-budget membership is filtered from the registry's declared participation flag. This reduces the risk that registry descriptions and provider-plan behaviour drift apart. Commit: `06d0f48edb766757ac32cba717b106839268b575`.
- Runtime validation rejects unknown provider IDs and malformed availability/policy values. The provider-registry test suite was repaired after its first generated edit placed a test inside the base fixture; the corrected suite is committed as `8efa5551a70608eb038549931545e022c2d50b85`.

## Portable provider coordinator checkpoint (2026-12-20)

- Added `src/lib/ai-core/provider-coordinator.ts`, a runtime-portable execution coordinator that consumes an ordered provider plan and injected provider runners. It executes providers before the hedge pair sequentially, coordinates the configured delayed hedge pair, then proceeds through remaining providers in plan order.
- The coordinator returns the winning provider ID, result value and attempted-provider sequence. It owns no credentials, environment access, transport, telemetry, breaker state or provider-specific model retries.
- Added tests for sequential fallback, local-provider priority, delayed hedge-pair execution, successful local short-circuit, rejected provider callbacks and exhausted chains.
- Integrated the coordinator into the existing `callAI` router for the Gemini/Groq hedge. The current router still owns local Ollama execution and the later OpenRouter, Cloudflare, OpenAI and Caimex fallback phases. This is a staged orchestration extraction, not yet a full migration of the complete provider chain.
- Commits: coordinator `41b6923f`, tests `8f31a35c`, tuple typing fix `c7a39e5e`, router integration `3532045a`.
- Follow-up correctness fix: when the primary provider returns an unusable result before the hedge delay, the coordinator now gives the secondary provider its normal sequential fallback turn instead of silently skipping it. Commit: `7f6515e5`.
- The router now passes the full ordered provider plan, including Ollama and every configured cloud fallback, to the portable coordinator. Provider-specific model retries and transport remain injected in the app adapter. This replaces the former hand-written top-level sequence. A follow-up fixed the Cloudflare model-path regex and added a regression test for a fast Gemini failure followed by Groq's sequential fallback. Commits: full-chain integration `68bf1c7d`, regex fix `aac5b7e3`, fallback regression test `1fd3a1e2`.
- Verification: GitHub Actions must complete for the latest router integration and tests before this checkpoint is marked verified. Do not infer success from a queued or pending run.

## Portable Cortex chat contract extraction (2026-12-20)

- Added `src/lib/ai-core/cortex-chat-contract.ts` as a runtime-portable v1 request parser and prompt builder. It validates the versioned envelope, UUID request ID, exact teaching-style enum, 1–24 user/assistant messages, per-message size, final-user turn, and allow-listed boolean capability hints.
- The prompt builder labels transcript roles and explicitly treats transcript content as untrusted conversation data. It does not persist messages or treat client capability hints as authority.
- Added focused Vitest coverage for valid parsing, unknown fields, invalid IDs/styles, invalid message roles/content/turn order, malformed capability hints, and prompt safety framing.
- The existing Next.js Cortex chat route now imports the shared prompt builder and teaching-style list. Existing legacy request/response compatibility is retained; its validation remains in the route pending the canonical Edge Function migration.
- Commits: module `ed63547050bd3c7d77b3aabf656333110172245a`, tests `11a30b59099fff15404c279fb7de32ded9a3ee7b`, route integration `1b7d54b1c9df214b998db573021eeb097ae62d13`, legacy style validation fix `697608649048a66024108e2f948e3d7864c9ce62`.
- Verification is pending GitHub Actions. The CI and Android workflow runs from the preceding coordinator checkpoint remain queued/pending; no success is inferred.

## Canonical Cortex chat Edge Function scaffold (2026-12-20)

- Added `supabase/functions/cortex-chat/index.ts`, a dedicated authenticated remote chat endpoint. Supabase JWT verification is enabled in `supabase/config.toml`; the handler also resolves the bearer token with Supabase Auth before processing a request.
- The function uses the shared v1 parser and prompt builder, applies the existing service-role-only `consume_native_ai_generation_slot` RPC, and calls the shared provider registry, plan, coordinator, budget, attempt, breaker and transport modules. It does not implement a second provider chain.
- Remote providers supported by this adapter: Gemini (configured key rotation), Groq, OpenRouter, Cloudflare Workers AI, OpenAI (only when the server-side `ALLOW_PAID_AI=true` policy is set), and Caimex (when endpoint and key are configured). Ollama is intentionally excluded because this endpoint is remote-only; local Ollama remains a client/device execution option.
- Provider secrets remain in Supabase Edge Function environment variables. Client capability hints do not control provider eligibility. Responses include request correlation, cloud provenance, winning provider and attempted-provider metadata. Conversation messages are not written to a database.
- Provider circuit-breaker state is held in a warm Edge Function isolate only. It is opportunistic protection, not durable distributed state; the persistent user rate limit is enforced separately by the database RPC.
- **Not yet deployed or runtime-verified.** This commit only adds the function source and enables its JWT gate. Required next checks: Deno typecheck, local Supabase function serve/integration tests, configure secrets, deploy the function, then migrate Web and Android clients. Do not point clients at it until those checks pass.
- Commits: function `7d76dda99382bad4228e03e4771d4bb560bae08b`, isolate-scoped breaker correction `914b2b863212d2f29711efcb6e774bfd4e4ce4e6`, JWT config `161b4d6554ca45301bd13735ccc4fa9ae8e2eeb7`.
