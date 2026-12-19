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
- [ ] Trace Android generation call sites, save/recovery queue and generated lesson database mapping end-to-end.
- [ ] Define shared runtime module boundaries and verify they can run in the selected server environment.
- [ ] Add versioned request/response schemas and contract tests.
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

### 7.1 Canonical persistence decision still required

The current Web generation route writes `generated_lessons`; Android sync writes `learn_lessons`. These are different persistence surfaces and may serve different downstream readers. Before merging them, inspect:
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
