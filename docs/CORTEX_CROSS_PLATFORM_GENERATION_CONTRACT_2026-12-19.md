# Cortex cross-client generation contract and convergence plan

**Baseline:** 2026-12-19  
**Status:** Contract audit complete; convergence implementation not yet complete.  
**Scope:** Lesson generation and learner memory/insights across Web and Android.

## 1. Verified current implementation

### Web lesson generation
- Entry point: `POST /api/cortex/generate-lesson`.
- Auth: Supabase server client `auth.getUser()`; request rate limiting through `aiEndpointLimiter`.
- Subject authorization: `resolveLearnerSubject`.
- Generation: `executeCortexText` in `src/lib/cortex/runtime/execution.ts`, delegating provider choice to the existing `callAI` runtime.
- Output shaping: `buildLessonContent`, templates, `validateLessonStructure`, and `checkCompleteness`.
- Quality threshold: validation score >= 85 and completeness >= 85.
- Persistence: inserts a per-user row into `generated_lessons`; failure returns `LESSON_PERSISTENCE_FAILED` rather than claiming the lesson was saved.
- Cache hits are revalidated and still persisted as a distinct learner lesson.

### Android lesson generation
- Client: `android/.../NativeCloudCortex.kt`.
- Entry point: authenticated Supabase Edge Function `POST /functions/v1/native-learn-generate`.
- Auth: bearer access token is verified by the Edge Function using Supabase Auth.
- Authorization: verifies learner profile subject and ownership of the selected subject row.
- Rate limiting: `consume_native_ai_generation_slot`.
- Context: verified curriculum records and learner evidence are loaded server-side.
- Provider chain: Edge Function-local Gemini -> Groq -> OpenRouter implementation.
- Output gate: Edge Function parser and quality checks; 8-14 substantive blocks.
- Persistence/recovery: the function returns a structured lesson; the Android caller must be traced through its save/recovery path before changing this contract.

### Learner memory
- Web entry point: authenticated `GET /api/cortex/memory`.
- Returns memory statistics plus learning and recommendation insights.
- A corresponding Android memory/insights operation was not established in this focused audit. This is an open parity item, not proof that no indirect UI exists.

## 2. Contract mismatch

The two generation paths differ in:
- Request shape and defaults: Web accepts `subject`, `subjectId`, `topic`, `level`, and `format`; Android sends `id`, `subjectId`, `subject`, `topic`, `level`, and `prompt`.
- Response shape: Web returns `success`, `lesson`, and `metadata`; Android receives a top-level lesson record with provider/model/curriculum status.
- Provider orchestration: Web uses the central `callAI` runtime; Android Edge Function has a separately maintained three-provider chain.
- Content validation and persistence: each path has distinct validation and persistence/recovery semantics.
- Memory/insights: Web route exists; equivalent native integration remains unverified.

This means provider availability, model selection, retry semantics, cache behaviour, quality thresholds and learner-visible failure handling can drift between clients.

## 3. Required target contract

Create a versioned, platform-neutral Cortex application contract. Web and every supported native client must invoke the same authenticated server-owned operation and receive equivalent outcomes.

### Lesson generation request (v1)
- `subjectId`: required learner-owned subject UUID.
- `topic`: required, 1-180 characters.
- `level`: `beginner | intermediate | advanced`.
- `format`: `explanation | practice | quiz`.
- `requestId`: client-generated UUID used for safe retry/idempotency.
- Optional intent/context fields must be explicitly allowlisted and bounded.

The server derives the authenticated user from the verified access token. It must not trust a client-supplied user ID, curriculum identity, mastery score, provider name or authorization claim.

### Lesson generation response (v1)
- `success`: boolean.
- `lesson`: canonical normalized lesson record when successful.
- `metadata`: cache status, processing time, quality score/completeness and request ID.
- `error` and stable `code` on failure.
- A success response must mean the lesson is durably saved or has a clearly defined durable recovery record. Never claim saved when persistence failed.

### Memory/insights response (v1)
- `memory`: the existing Web memory statistics schema.
- `insights.learning` and `insights.recommendation`.
- User-scoped authorization and privacy rules remain server-enforced.
- Any offline copy is a timestamped, user-owned snapshot and must not be presented as current cloud state while disconnected.

## 4. Convergence architecture

1. Keep provider selection, credentials, quotas, circuit breakers, usage telemetry, privacy policy and fallback inside the existing shared Cortex AI runtime.
2. Extract or expose a shared server-side lesson-generation application service that owns subject authorization, curriculum grounding, evidence selection, prompt policy, quality validation, cache semantics and durable persistence.
3. Provide a stable authenticated transport for Web and Android. The transport may be a Supabase Edge Function or another supported backend entry point, but it must call the shared application logic rather than maintain a second provider router.
4. Keep the Web Next.js route as a thin adapter if needed; keep Android's Supabase transport independent of the hosted Next.js deployment.
5. Use a shared normalized response schema. Platform clients may adapt presentation, local persistence and background retry, but may not fork canonical lesson semantics.
6. Add request idempotency before enabling automatic retries. Replays must return the same durable result and must not create duplicate lesson rows.
7. Add memory/insights to Android through the same server-owned data contract, with offline snapshots clearly timestamped.
8. Keep admin, internal and service-role operations server-only.

## 5. Implementation sequence and acceptance criteria

- [x] Inspect the Web lesson route, Web memory route, Android generation client and native Edge Function.
- [x] Record the actual request/response/provider/persistence differences.
- [x] Trace Android generation call sites, save/recovery queue and generated lesson database mapping end-to-end.
- [ ] Define shared runtime module boundaries and verify they can run in the selected server environment.
- [x] Add a shared v1 request envelope and cross-transport request validation tests.\n- [ ] Add the complete normalized response/error schema and integration contract tests.
- [ ] Move both transports onto one authoritative generation application service and one provider orchestration path.
- [ ] Preserve the current quality gates or improve them; never silently lower them during migration.
- [ ] Add idempotent persistence/recovery and test timeout/retry/replay cases.
- [ ] Add Android memory/insights integration and equivalent loading/error/offline states.
- [ ] Verify same user, subject, topic, format and provider configuration produce equivalent capability on Web and Android.
- [ ] Run Web typecheck/lint/tests/build and Android unit/build/emulator checks.
- [ ] Update parity register only with evidence from tests and call-site verification.

## 6. Safety boundaries

- No provider API keys in Web bundles or native packages.
- No service-role key in clients.
- No client-supplied user identity or curriculum authority.
- No direct client writes that bypass existing ownership checks or canonical learning persistence.
- No production database migration or deployment is implied by this design note.
- Do not route Android through a hosted Next.js URL; native transport must remain independently reachable.
- iOS and desktop clients are not marked supported/implemented until their source and release targets exist and pass the same contract suite.


## 7. Android save/recovery call-site trace (2026-12-19)

The Android call sites in `MainActivity.kt` show:
- Lesson creation and regeneration call `NativeCloudCortex.generateLesson` on `Dispatchers.IO`.
- Regeneration preserves the existing lesson ID and progress, then queues a cloud-backed `lesson_create` operation.
- New generation queues a cloud-backed save operation and reports local/cloud sync state to the learner.
- `NativeApi.saveGeneratedLesson` requires stable UUID lesson and subject IDs, validates readable blocks, and writes the lesson through authenticated Supabase REST to `learn_lessons`.
- The save method deliberately omits progress so replay cannot reset learner progress.

This confirms Android has an offline/retry-aware persistence path. It must not be replaced by a naive direct write or by a Web-hosted route dependency.

### 7.1 Preliminary persistence comparison (superseded by section 9)

The initial comparison in this section used a separate Web generation endpoint, not the active Learn workflow. The active-path correction in section 9 establishes that both Web and Android Learn persist into `learn_lessons`. `generated_lessons` remains a separate archive for `/api/cortex/generate-lesson`. The preliminary reader/bridge checklist below should not be interpreted as a blocker to the active Learn workflow:
- all readers of both tables;
- sync triggers/projections and generated-lesson-to-learn-lesson mapping;
- progress, quiz-attempt and topic-mastery ownership;
- retention, RLS and duplicate/replay constraints.

Do not choose one table or add a migration until that dependency map is verified. The target should provide one canonical learner-facing lesson identity/progress model, with any generated-content cache or provenance table clearly separated from canonical lesson state.


## 8. Persistence schema evidence (2026-12-19)

Migration inspection confirms these are deliberately distinct schemas, not merely different names for the same table:

- `generated_lessons` uses a text primary key (the Web generator creates `lesson_<timestamp>_<random>` IDs), stores `content` and `metadata` JSONB, format and validation score, and has owner-scoped RLS for select/insert/delete.
- `learn_lessons` uses UUID primary keys, subject ownership, structured `blocks`, integer progress and update timestamps. It is part of the native sync contract.
- The sync mutation function supports `learn_lessons` content writes and separate progress-only updates. It protects ownership, revision conflicts and replay semantics, and explicitly prevents a progress-delete operation from deleting the parent lesson.
- The generated lesson sync migration does not sync the `generated_lessons` table. It manages `learn_lessons` records.

Therefore, a single canonical lesson model cannot be assumed from the existing schema. The safest immediate direction is to keep generated-content provenance/cache and canonical learner lesson/progress as explicitly separate concepts, then define a tested bridge only if product readers require one. The earlier proposal to converge persistence into one table is not approved by this evidence and must not be implemented without a full reader/dependency audit.


## 9. Active Learn workflow correction and verified dependency map (2026-12-19)

**This section supersedes the initial Web endpoint comparison in sections 1-3 where it describes `/api/cortex/generate-lesson` as the active Web Learn generation route.** That endpoint is a separate/legacy generation path writing to `generated_lessons`. The active Learn workspace is `LearnPrefillGuard` -> `LearnPageResilient` -> `lessonGenerationClient`.

### 9.1 Active Web generation and persistence
- Active UI: `src/app/(app)/learn/LearnPrefillGuard.tsx` renders `LearnPageResilient`.
- Generation client: `src/lib/cortex/lessonGenerationClient.ts`.
- Cloud generation uses the authenticated `POST /api/learn` with `generationMode: "section"`, stable `generationJobId` and lease identity; the server calls `executeCortexText` and owns section generation/repair.
- Final persistence uses the same authenticated `POST /api/learn` with `generationMode: "persist"`, the same job/lease identity and normalized `generatedLesson`.
- The server persists the UUID lesson into `learn_lessons`; the response confirms `id`, `title` and `blocks`.
- Durable generation state is separately managed through `/api/cortex/generation` and `cortex_generation_jobs`. Recovery reconciles a committed lesson against the job identity.
- Browser-local fallback and offline sync preserve the same generation job identity and content. Do not introduce a competing generic lesson mutation for this path.

### 9.2 Active Android generation and persistence
- Android calls the authenticated Supabase Edge Function `native-learn-generate` from `NativeCloudCortex.kt`.
- The Edge Function validates the bearer token, learner-owned subject, generation slot and curriculum context. It runs its own Gemini -> Groq -> OpenRouter chain and returns a structured lesson using the caller's stable UUID.
- Android then persists through `NativeApi.saveGeneratedLesson` / its pending-operation recovery queue into `learn_lessons`, using the same UUID-based lesson model and preserving progress on replay.
- Android does not currently use the Web `/api/learn` section-generation endpoint.

### 9.3 Corrected persistence conclusion
The active Web and Android Learn paths both converge on `learn_lessons`. This is the canonical learner-facing lesson/progress record used by:
- Web Learn list/detail reads in `src/app/api/learn/route.ts`.
- Web progress aggregation in `src/lib/student-intelligence/services/progress.ts`.
- Android lesson loading and revisioned native sync.
- Lesson completion -> canonical Cortex event bridge.
- Server-issued lesson quiz attempts, whose foreign key references `learn_lessons`.
- Lesson-library publication, which is triggered from eligible `learn_lessons` content/progress.

The `generated_lessons` table is a separate text-ID, JSON-content archive used by `/api/cortex/generate-lesson`. It is not the persistence target of the active Learn workspace and is not a prerequisite for the active Web/Android lesson flow. Do not merge it into `learn_lessons` or use it to infer a canonical bridge.

### 9.4 Actual parity defect and next safe implementation
The primary active-path defect is **duplicated generation orchestration and contract drift**, not separate canonical lesson tables:
- Web owns durable section jobs, lease heartbeats, checkpoint/recovery, verified curriculum grounding, learner evidence and a central `executeCortexText` provider runtime.
- Android's Edge Function independently implements Gemini/Groq/OpenRouter, native curriculum/evidence retrieval, parsing and quality checks, while Android owns its pending-save queue.
- Both save the same learner-facing lesson model, but the request/response schemas, provider policy, quality rules, retry/timeout behavior and durable job semantics are not equivalent.

Required convergence:
1. Keep the shared `learn_lessons` model and each platform's offline persistence/recovery semantics.
2. Define a versioned generation contract covering request intent, level/difficulty, exam board, verified curriculum context, learner evidence, stable request/job ID, progress/checkpoints, final normalized blocks, provider metadata and stable errors.
3. Reuse one server-owned provider orchestration and quality policy for both transports. Do not expose provider keys or require Android to call a hosted Next.js route.
4. Preserve Web durable section generation and Android native pending-save behavior; add a shared server-side job/recovery contract rather than flattening both into a one-shot request.
5. Add contract and integration tests before switching either production client.
6. Keep `/api/cortex/generate-lesson` documented as a separate endpoint until its callers and deprecation status are verified.

### 9.5 Cortex memory parity correction
The active Web Learn generator reads cross-device learner context from authenticated `GET /api/learn/memory?subject=...&topic=...` and records learner activity through `POST /api/learn/memory`. Android's inspected `NativeCortexInsights.kt` directly reads `cortex_insights` and `learner_brain_events`, but an equivalent native integration with the `/api/learn/memory` learner-context contract was not found in this inspection. This is a concrete candidate parity gap; do not confuse it with the separate `/api/cortex/memory` statistics/insights route.


## 10. Shared request contract implementation (2026-12-19)

Implemented on `main`:
- Shared pure-TypeScript validator: `supabase/functions/_shared/cortex-generation-contract.ts`.
- Web `POST /api/learn` imports and applies the validator for lesson requests.
- Android `native-learn-generate` imports and applies the same validator, requiring a stable native lesson UUID and a subject UUID.
- Web `lessonGenerationClient` sends `contractVersion: 1` on section, final-persist and pending-sync persistence requests.
- Android `NativeCloudCortex` sends `contractVersion: 1`.
- Shared fields normalize to one representation: request ID, subject ID (when supplied), subject, topic, prompt, difficulty, education level, goal and exam board.
- The validator aligns subject/topic limits with the active Web Learn schema and rejects unsupported versions, malformed IDs and unsupported difficulty values.
- Tests cover Web and Android request envelopes, validation failures, field bounds and version rejection. A source-level parity test checks both clients send v1 and both server transports invoke the shared validator.

**Scope boundary:** this is request-envelope parity only. It does not yet unify provider selection, curriculum/evidence retrieval, prompt construction, quality/repair policy, section checkpoints, rate limits or response/error semantics. Existing transport-specific recovery remains intact. CI must pass before this checkpoint is considered verified.


## 11. Provider-runtime parity inventory (2026-12-19)

A direct source comparison of `src/lib/ai.ts` and `supabase/functions/native-learn-generate/index.ts` shows the remaining provider split:

| Capability | Web shared `callAI` runtime | Android generation Edge Function |
|---|---|---|
| Vercel AI Gateway | Configured provider, first cloud route | Not implemented |
| Gemini | Multiple configured keys/models, cooldown and bounded phase | Gemini helper |
| Groq | Configurable model chain, bounded provider phase and retry-after | One configured model |
| OpenRouter | Free router, retry-after handling | Free router |
| Cloudflare Workers AI | Configurable primary/fallback model and retry-after | Not implemented |
| Caimex | Configurable router/fallback models | Not implemented |
| OpenAI | Explicit opt-in only via `ALLOW_PAID_AI=true` | Not implemented |
| Ollama | Optional local/dev server path | Not implemented |
| Shared safeguards | Per-provider circuit breakers, bounded chain/provider budgets, usage telemetry, curriculum grounding integration and provider failure classification | Separate function-local timeouts and provider error categories; no equivalent shared breaker/telemetry policy established by this audit |

The provider list is not a requirement to enable every provider or spend money. The shared runtime must preserve $0-first defaults, optional paid-provider opt-in and server-side credentials. Provider parity means the same configured, policy-eligible provider capabilities are reachable through both client transports, not that every provider must always be active.

**Next runtime decision:** move the authoritative provider orchestration behind a backend-neutral server operation that both Web and Android can call. Do not simply copy more provider code into `native-learn-generate`; that would increase drift. Preserve the existing Web chain's reliability work and native independent transport. Before changing routing, map every consumer of `callAI`, because it serves more than lesson generation and includes optional multimodal paths.

## 12. CI verification and memory-contract distinction (2026-12-19)

The latest observed GitHub CI workflow completed successfully on commit `c3c1b02e2d2f2703d8d9ea18165f24d69dc0bc8d`. Its main validation job reports typecheck, lint, tests and Next.js build as successful. This provides repository CI evidence for the shared v1 request-contract implementation and the changes present on that commit.

The Android App workflow for the same commit is still pending. No Android build success is claimed from this checkpoint.

Keep these two Web memory APIs separate during convergence:

- `GET/POST /api/learn/memory`: private learner context for lesson generation plus learner activity event ingestion. It validates the requested subject against the learner's configured subjects.
- `GET /api/cortex/memory`: broader Cortex memory statistics and generated learning/recommendation insights.

The Android Cortex Insights screen currently reads selected `cortex_insights` and `learner_brain_events` records directly. That is not equivalent to either complete Web contract. The next memory milestone should first add a server-owned native transport for the Learn generation-context GET/POST contract, then separately assess the broader statistics/insights contract. Preserve offline snapshots with an explicit captured-at timestamp and user ownership; never present stale snapshots as live cloud state.

A scheduled exam-completion outbox workflow also failed in the observed run. Its workflow calls the internal Vercel endpoint with the repository `CRON_SECRET`; the run metadata available at this checkpoint does not identify the precise failure cause. Inspect the failing step log before changing repository secrets or production endpoint configuration.

## 13. Native learner-memory transport implementation (2026-12-19)

The Android client now has a native Supabase Edge Function transport for the active Web Learn memory contract:

- GET `native-learn-memory?subject=...&topic=...` returns private cross-device learner context.
- POST `native-learn-memory` accepts the same allow-listed lesson activity event types as Web, including stable event IDs for idempotent non-open events.
- Both operations verify the signed-in user, revalidate profile subject membership and use service-owned reads/writes scoped to that user.
- Native lesson generation fetches this context and sends it as a separate bounded field to `native-learn-generate`; it does not enlarge or bypass the v1 request prompt contract.
- The memory lookup is best-effort. If unavailable, native generation proceeds using its existing local memory/recovery behavior.

The Edge context builder now includes the same categories of learner signals as Web: recent topic history, baseline snapshots, distinct verified quiz attempts and trends, repeated wrong-choice evidence, self-reported check-ins, section exposure and active-reading time. These remain provisional teaching signals, never proof of mastery.

Remaining before parity can be declared complete:
1. Run and pass Vitest/TypeScript/Android CI for the new source.
2. Wire Android lesson UI events to `recordLearnerMemoryEvent` with stable event IDs for replayable event types.
3. Add a timestamped, user-scoped cache for successful cloud context reads while preserving local-first behavior and stale-data labeling.
4. Verify the deployed Edge Function's response/error semantics against Web and deploy only through an explicitly approved release operation.
5. Add an integration test using an isolated Supabase fixture to prove cross-user isolation, subject denial and duplicate-event handling.

No remote function deployment, production database change or provider setting change was performed in this implementation step.

The Android lesson reader now records `lesson_opened` through the native memory transport after resolving the learner-owned subject name. It does not block lesson rendering and treats network failure as non-fatal. Other activity event types are accepted by the API client but await UI integration and offline queueing.

**Event-write reliability alignment:** the shared Web learner-memory writer now returns an explicit persistence result. Web returns HTTP 503 when idempotency lookup or storage fails, matching the native Edge Function's retryable failure behavior; duplicate event IDs remain accepted as idempotent replays.

Compatibility refinement: existing `rememberLearnerSignal` callers retain their original `Promise<void>` API; the Web memory route opts into a separate explicit-result helper for retryable POST semantics.

**Native UI follow-up:** the Android lesson reader now emits both `lesson_opened` and stable-ID `lesson_section_viewed` events. Section exposure is not treated as understanding. Check-in/active-reading duration instrumentation and offline event queueing remain open.


## 2026-12-19 — Offline-safe native memory activity
- Android caches the learner-owned subject label per account and subject for offline event attribution after an initial successful resolution.
- Lesson-open and section-view signals are queued locally in Room before network delivery.
- Event IDs are deterministic per account, lesson, event type and section, and conform to the server `le_[a-f0-9]{32}` idempotency contract.
- The existing connectivity-constrained sync worker delivers events through authenticated `native-learn-memory`, including token-refresh handling.
- These are exposure signals only. The app does not infer mastery from opening or viewing content.
- Remaining: check-in UI, active-reading duration, offline cloud-memory context cache, queue retention policy and integration tests.


### Local queue idempotency
Room's memory-event enqueue operation checks `(accountId, operationId)` transactionally before insertion. Reopening the same lesson therefore does not add duplicate local queue rows. The server's event ID remains the cross-device/retry idempotency boundary.


### Native check-in signal
The Android reader now allows learners to self-report `explain`, `apply`, or `review`. It stores `lesson_checkin` with the same bounded metadata vocabulary as Web, queues locally first, and syncs through the existing authenticated memory function. The UI identifies this as reflection rather than a score or mastery determination.


### Active-reading-time instrumentation
The Android reader now accumulates monotonic time only while its lifecycle is resumed. It flushes on pause/stop and section disposal, queues a bounded `lesson_reading_time` event, and excludes background time. Intervals shorter than five seconds are ignored; duration metadata is capped at 300 seconds. This remains an exposure signal, not proof of reading comprehension.


### Offline cloud-memory snapshot
The Android client caches authenticated memory context per learner account, subject and topic, capped at 1,800 characters and treated as stale after 30 days. Native on-device lesson generation consumes a fresh snapshot when offline. The local lesson cache key includes a SHA-256 memory fingerprint to avoid cross-snapshot reuse. Cloud generation refreshes the snapshot when it retrieves current context. Cached signals remain provisional and private.

The Android lesson reader also refreshes the snapshot on online lesson entry, independently of whether the learner chooses a local or cloud generation path.
