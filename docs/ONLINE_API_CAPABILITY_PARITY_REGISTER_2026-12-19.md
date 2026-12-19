# Online API and capability parity register

**Baseline date:** 2026-12-19  
**Status:** Inventory baseline captured; endpoint-by-endpoint parity verification remains in progress.  
**Rule:** Every online API and connected capability must be available on Web and every supported native client.

## 1. Repository inventory baseline

A read-only GitHub tree inspection on 2026-12-19 found:

- **137** Next.js route handlers under `src/app/api/**/route.ts`.
- **43** public/internal Kotlin methods in Android's `NativeApi.kt`.
- **27** distinct Supabase REST, RPC and Edge Function endpoint roots referenced by that Android client.
- A dedicated native route family also exists in the Web repository under `src/app/api/native/**`.

These are source-code counts, not proof that all 137 routes are public learner capabilities, that all should be called by every role, or that parity is complete. Some routes are admin/internal/webhook-only and must remain restricted by role and server authorization. The inventory must classify purpose and access policy before client exposure.

## 2. Initial API surface classification

The Web route inventory spans these domains:

| Domain | Web route families observed | Parity requirement |
|---|---|---|
| Identity and learner context | account, onboarding, learner, profile/context | Same identity, session lifecycle and authorization |
| Cortex and AI | cortex, generation, intelligence, insights | Same server-owned provider chain, tools, memory and policy |
| Learning | learn, tutorials, library, curriculum, study | Equivalent lesson, practice and learning outcomes |
| Exams | exam-hub, exam-sim, challenge, results, papers | Equivalent paper access, attempt persistence, marking and results |
| Study management | study-plan, tasks, goals, achievements, sync | Consistent cross-device state and idempotent sync |
| Communications | WhatsApp, teacher, feedback, notifications | Role-safe communication and equivalent connected capability |
| Content and discovery | shadenet, careers, search, exports | Same applicable service access and privacy controls |
| Platform operations | admin, internal, webhooks, experiments | Server-only or role-restricted where appropriate; never expose merely to achieve superficial parity |
| Practical learning | comp-lab, virtual-lab, handwriting | Equivalent user outcome with platform-specific device adapters |

## 3. Android client evidence

The inspected `android/app/src/main/java/com/shadecode/student/NativeApi.kt` contains methods for:

- Authentication, session refresh, profile and subject loading.
- Lesson loading, generated lesson persistence and progress.
- Timetable and task workflows.
- Exam papers, syllabi, facets, exam generation and marking.
- Cortex AI health and Gemini connectivity probes.
- Focus completion and past-paper activity.
- Push-device registration and notification preferences/read state.
- School announcements and teacher-learner conversations.
- Online speech synthesis/transcription and pronunciation contribution/review.

It calls a mixture of Supabase Auth/REST/RPC/Edge Functions and application-specific native endpoints. This confirms meaningful native online functionality exists. It does **not** prove the Android client can invoke every applicable Web capability.

## 4. Required parity classification

Every route/function/RPC must be assigned one of these classes:

- **Shared learner capability:** must be available on Web and every supported native client.
- **Shared role-gated capability:** available on all clients that support the relevant role, with identical server authorization.
- **Platform adapter:** same product outcome through OS-specific APIs, such as notifications, speech, files, camera and background execution.
- **Server-only/internal:** must not be called directly by clients; expose a safe shared application operation if a client workflow needs it.
- **Deprecated/unused:** documented with replacement and removal owner; do not silently treat as shipped.

For each entry, record its Web integration, Android integration, iOS integration, desktop-native integration, auth/RLS policy, request/response contract, offline/sync behaviour, tests and verification date.

## 5. Work plan

- [x] Capture initial Web route count and Android API client surface.
- [ ] Enumerate every route, Edge Function and RPC with purpose and access classification.
- [ ] Map each shared learner capability to actual Web and Android call sites.
- [ ] Identify missing Android integrations and add them through the existing shared server-side contracts.
- [ ] Inventory and implement iOS-native integrations if/when iOS is a supported release target.
- [ ] Inventory and implement desktop-native integrations if/when desktop is a supported release target.
- [ ] Add cross-client contract tests for authentication, authorization, payloads, error semantics, quotas, retries, idempotency and data consistency.
- [ ] Add a CI parity gate so new APIs cannot ship without all supported clients being considered and tested.
- [ ] Reconcile this register with the product capability registry and master execution plan after each meaningful change.

## 6. Security and architecture constraints

- Never expose provider API keys or privileged service-role credentials in Web bundles or native packages.
- Do not expose admin, webhook, internal job, or reviewer operations to learners merely to increase endpoint counts.
- Reuse the existing Cortex/provider orchestration; do not create per-platform AI routers.
- Preserve Supabase RLS and server-side role checks. A hidden button is not an authorization boundary.
- Prefer stable, versioned application contracts for workflows requiring business rules, provider orchestration or privileged access.
- Native local persistence and OS integration are adapters, not permission to fork canonical learning rules.
- Network loss must enter an explicit local queue/retry/recovery path where the operation is safely replayable.

## 7. Definition of done

A capability is complete only when the same authorized user can perform the same user-facing task on Web and every supported native client, with equivalent data, safety, provider availability/fallback semantics and recovery. If a platform is not implemented or not tested, mark it incomplete.

**Standing instruction: all APIs, providers and online capabilities everywhere: Web + all supported native clients.**


## 8. Follow-up platform and parity audit (2026-12-19)

A second read-only tree/source inspection refined the initial baseline:

- The Android client is a real Kotlin/Jetpack Compose application, not a WebView wrapper. Its README confirms its runtime uses Supabase Auth/PostgREST and authenticated Edge Functions, and explicitly states that not every web feature has reached native parity.
- The 43 methods in `NativeApi.kt` cover a meaningful subset: authentication/profile, subjects/lessons, timetable/tasks, focus/past-paper activity, exam catalogue and native Exam Sim, Cortex health, speech, notifications, school announcements and teacher-learner messaging.
- Android calls a mixture of direct Supabase Auth/REST/RPC/Edge Function endpoints. The 27 endpoint roots are not directly comparable one-to-one with the 137 Next.js route handlers because many are separate backend surfaces and several Web routes are internal/admin/webhook operations.
- No `ios/`, `macos/`, `electron/` or `src-tauri/` application source tree was found in the repository tree inspected.
- A `windows/ShadecodeStudent.sln` exists, but its referenced `windows/src/Shadecode.Student.Core` and `windows/src/Shadecode.Student.App` source/project files were not present in the inspected tree. The solution is therefore not evidence of a functioning Windows native client. A Windows calendar integration design document exists, but design documentation is not an implementation.

### 8.1 Verified status by client

| Client | Repository evidence | Current parity status |
|---|---|---|
| Web | Next.js application and 137 API route handlers | Existing full web surface; endpoint inventory/classification still required |
| Android | Kotlin/Compose app, 43 NativeApi methods, native service adapters and local stores | Significant native capability subset; complete Web parity not verified |
| Windows desktop | Solution file references missing project source directories; calendar integration design note only | Not verified / implementation not present in inspected tree |
| iOS | No iOS application source tree found | Not present in inspected repository |
| macOS / Linux desktop | No corresponding native application source tree found | Not present in inspected repository |

This table describes repository evidence only. It does not make assumptions about external or untracked local projects.

### 8.2 Highest-priority Android parity audit gaps

The following Web route families were present in the 137-route inventory but were not represented by an obvious corresponding method in the inspected `NativeApi.kt`. This is a **candidate gap list**, not a final declaration that every route should be exposed to learners. Each must be classified by role and user outcome:

- Curriculum and learning: curriculum profile/grounding/mastery heatmap; learning signals; research; verified content; tutorial browsing/publishing/review; library search/guide/editor/recovery/voting.
- Cortex: lesson/exam generation, marking, memory, student context, insights, verification/extraction/topic verification and intelligence workflows beyond the native health probe and native exam flows.
- Exam Hub: community submissions/review, saved papers, paper state, question search, source/syllabus catalogue and Cortex summaries.
- Study and assessment: study plan/progress, goals, achievements, challenge attempts/marking, learner baseline and assessment workflows.
- Learner tools: Virtual Lab analysis, handwriting, Shadenet document reading and web search, career following/state, exports and feedback.
- Communications: WhatsApp account linking/status and other role-safe communication workflows not covered by existing teacher-learner messaging methods.
- Account and sync: onboarding reset/completion and any sync operations not represented by the inspected native methods.

Do not add admin-only, webhook, internal processing or privileged reviewer operations to the learner client. Use shared role-safe service operations and enforce authorization server-side.

### 8.3 Immediate implementation sequence

1. Finish classifying the Web route inventory into learner, role-gated, platform-adapter and server-only classes.
2. Trace each candidate gap to the actual Web UI call site and request/response contract.
3. Prioritize core learner workflows that should be usable on Android: Cortex generation/marking/memory/insights, full learning/library/tutorial flows, Exam Hub, study plan/progress, assessments and Virtual Lab.
4. For each workflow, reuse an existing safe application API where possible. If Android requires a new endpoint, add the server contract once and connect both Web and Android to it.
5. Add contract tests that exercise the same endpoint schema, authorization and result semantics for Web and Android.
6. Treat Windows/iOS as future native targets until real application source, build workflows and release targets exist. When activated, the complete shared capability catalogue applies from the beginning.

No production database, provider, DNS or deployment settings were changed in this audit.


## 9. Cortex generation and memory contract audit (2026-12-19)

A focused source inspection compared `src/app/api/cortex/generate-lesson/route.ts`, `src/app/api/cortex/memory/route.ts`, Android `NativeCloudCortex.kt`, and `supabase/functions/native-learn-generate/index.ts`.

Verified differences:
- Web lesson generation uses the shared `executeCortexText` -> `callAI` runtime, `buildLessonContent`, shared lesson validators, cache and a per-user `generated_lessons` insert.
- Android lesson generation uses a separate Edge Function-local Gemini -> Groq -> OpenRouter chain, native-specific curriculum/evidence retrieval and a separate 8-14 block quality gate.
- Web request/response schemas differ from Android's Edge Function schema.
- Web memory/insights is available at authenticated `GET /api/cortex/memory`; a corresponding Android integration was not established in this focused inspection.
- The Android generation caller's full save/recovery call-site chain still needs tracing before migration.

This is a verified architectural split, not proof that Android generation is nonfunctional. It is a parity and maintainability risk because provider availability, quality rules, persistence and failure semantics can drift.

**Contract/convergence specification:** [CORTEX_CROSS_PLATFORM_GENERATION_CONTRACT_2026-12-19.md](CORTEX_CROSS_PLATFORM_GENERATION_CONTRACT_2026-12-19.md)

Implementation status:
- [x] Inspect Web lesson generation and memory routes.
- [x] Inspect Android generation transport and native Edge Function.
- [x] Document concrete contract and provider-orchestration mismatch.
- [ ] Trace Android generation call sites, local persistence and recovery queue end-to-end.
- [ ] Implement one shared server-owned lesson-generation application service and provider runtime for both transports.
- [ ] Add shared request/response schemas, idempotency and cross-client contract tests.
- [ ] Add Android memory/insights integration and verify offline snapshot semantics.

No production deployment, provider configuration or database migration was changed by this checkpoint.


### 9.1 Android generation persistence/recovery trace

Follow-up call-site inspection in `MainActivity.kt` and `NativeApi.kt` confirmed:
- Native lesson generation is invoked on an IO dispatcher.
- Creation/regeneration use the pending-operation queue for cloud-backed lesson saves.
- Regeneration preserves the existing lesson ID and progress.
- `saveGeneratedLesson` validates stable lesson/subject UUIDs and readable content, then writes to `learn_lessons` without overwriting progress.
- Web generation currently writes to `generated_lessons`.

The two clients therefore have different persistence surfaces. The convergence work must first map readers, triggers/projections, RLS, progress and duplicate/replay constraints for both tables. Do not merge the tables or replace the native recovery queue based on naming assumptions.


### 9.2 Persistence schema dependency finding

Migration review confirms `generated_lessons` and `learn_lessons` are distinct by design:
- `generated_lessons`: text IDs, generated `content`/`metadata`, format and validation score; owner-scoped RLS.
- `learn_lessons`: UUID IDs, subject relationship, structured blocks and progress; part of native revisioned sync.
- The sync mutation function handles `learn_lessons`, including separate progress-only updates and replay/conflict protection. It does not sync `generated_lessons`.

Do not merge these tables based on superficial naming. Keep generated-content provenance and canonical learner lesson/progress as separate concepts unless a complete reader audit justifies a bridge or migration.


## 10. Corrected active Learn generation audit (2026-12-19)

A deeper call-site trace corrected the initial endpoint assumption:
- The active Web Learn page is `LearnPrefillGuard` -> `LearnPageResilient` -> `lessonGenerationClient`.
- Active Web generation calls authenticated `POST /api/learn` for durable sections and final persistence, with stable generation job ID/lease/checkpoints; final persistence writes UUID records to `learn_lessons`.
- Android calls authenticated Supabase Edge Function `native-learn-generate`, then persists through the native pending-operation queue to the same `learn_lessons` model.
- `generated_lessons` is used by the separate `/api/cortex/generate-lesson` route. It is not the active Learn workspace persistence target.
- `learn_lessons` also feeds Web Learn list/detail/progress, Android lesson reads/sync, completion-to-Cortex events, lesson quiz attempts and lesson-library publication.

**Supersedes the earlier preliminary note in section 9** that treated the separate `/api/cortex/generate-lesson` path and `generated_lessons` as the active Web Learn path.

The actual active-path gap is duplicated generation orchestration and contract drift:
- Web: shared `executeCortexText`, durable section generation, leases/checkpoints, verified curriculum context, learner evidence and quality/repair policy.
- Android: separate Gemini -> Groq -> OpenRouter Edge Function pipeline, native curriculum/evidence retrieval, independent parsing/quality gate and native pending-save queue.

Memory parity:
- Web active generation reads/writes learner context through `/api/learn/memory`.
- Android's inspected insights screen reads `cortex_insights` and `learner_brain_events` directly; equivalent learner-context GET/POST integration was not established.
- This is distinct from `/api/cortex/memory`, which serves broader memory statistics/insights.

No production code or database was changed by this correction. See [Cortex contract and corrected workflow map](CORTEX_CROSS_PLATFORM_GENERATION_CONTRACT_2026-12-19.md).


## 11. Cortex shared request-contract implementation checkpoint (2026-12-19)

Implemented:
- Added pure-TypeScript v1 request normalizer at `supabase/functions/_shared/cortex-generation-contract.ts`.
- Integrated the same validator into Web `POST /api/learn` and Android `native-learn-generate`.
- Web Learn sends `contractVersion: 1` for section, persist and pending-sync persistence requests.
- Android `NativeCloudCortex` sends `contractVersion: 1`; its Edge Function requires a stable request UUID and subject UUID.
- Shared validation covers subject/topic bounds, UUID shape, difficulty and explicit unsupported-version rejection.
- Added unit tests for both request envelopes and a source-level assertion that both clients send v1 and both transports call the shared validator.

This is a narrow request-envelope convergence milestone. It does not yet establish parity for response payloads, provider chain, quality policy, curriculum retrieval, learner evidence, rate limits, generation jobs/checkpoints or failure semantics.

CI runs triggered by the implementation are still pending at this checkpoint; do not mark the code milestone fully verified until CI and Android workflows finish successfully.

See [Cortex contract and workflow map](CORTEX_CROSS_PLATFORM_GENERATION_CONTRACT_2026-12-19.md).


### 11.1 Provider runtime comparison

Source comparison confirms the active Web runtime supports Vercel AI Gateway, Gemini, Groq, OpenRouter, Cloudflare Workers AI, Caimex, optional paid OpenAI (explicit opt-in) and optional local Ollama. It also owns shared provider budgets, circuit breakers, Retry-After handling, telemetry and curriculum-grounding integration.

The Android `native-learn-generate` Edge Function currently implements Gemini, Groq and OpenRouter independently, with its own timeout/error handling. It does not yet expose the full configured Web provider set or equivalent shared reliability controls.

The parity target is one server-owned provider policy with the same configured, policy-eligible capabilities for Web and native transports. Do not copy the provider router into another function. Preserve zero-cost defaults and paid-provider opt-in. See the provider-runtime inventory in the [Cortex contract](CORTEX_CROSS_PLATFORM_GENERATION_CONTRACT_2026-12-19.md).

## 12. CI and memory-parity verification checkpoint (2026-12-19)

Latest observed repository workflows for commit `c3c1b02e2d2f2703d8d9ea18165f24d69dc0bc8d`:

- [x] GitHub CI completed successfully, including typecheck, lint, tests and Next.js build.
- [ ] Android App workflow remains pending; native build/release verification is not complete.
- [ ] Scheduled exam-completion outbox workflow failed in its processing step. The workflow source requires the repository `CRON_SECRET` and calls the internal Vercel endpoint; the available run metadata does not establish whether the failure was a missing secret, endpoint response or network issue. Inspect the step log before changing secrets or endpoint configuration.
- [x] Confirmed the two learner-memory contracts are distinct: `GET/POST /api/learn/memory` provides generation context and activity events; `GET /api/cortex/memory` returns broader memory statistics and insights.
- [x] Confirmed Android's current Cortex Insights screen directly reads `cortex_insights` and `learner_brain_events`; it is not yet wired to the Web Learn generation-context GET/POST contract.

The shared request-envelope implementation is covered by the green CI run. This does not establish Android build success, complete API parity, provider-runtime parity or release readiness. Do not mark those items complete until their own checks pass.

## 13. Native Learn memory transport implementation (2026-12-19)

Implemented on `main`:

- [x] Added authenticated Supabase Edge Function `native-learn-memory` with private GET context and POST activity-event operations.
- [x] Enabled the platform JWT gate in `supabase/config.toml`; the function also verifies the request-scoped signed-in user and rejects anonymous sessions.
- [x] Revalidates the learner's configured profile subjects and resolves the learner-owned subject row before reading or writing memory.
- [x] Restricts event writes to the same four lesson activity types accepted by Web, bounds request size and metadata, and uses the same `le_[a-f0-9]{32}` event identity convention for idempotent replay.
- [x] Uses the same `learner_brain_events` table and topic-key normalization, including baseline, checkpoint, self-check, section-view and reading-time signals.
- [x] Added Android `NativeApi.loadLearnerMemoryContext` and `recordLearnerMemoryEvent` methods.
- [x] Wired native lesson generation to fetch cross-device memory and pass it separately from the v1 request prompt. Memory lookup is best-effort and cannot block generation.
- [x] Added source-level parity tests for authentication, subject authorization, event allow-list, idempotency, bounded requests and Android generation wiring.

**Scope boundary:** native GET context and POST activity transport are implemented in source, but not yet verified by CI or deployed to Supabase. No production function deployment or database mutation was performed. The Android UI activity call sites still need to emit the appropriate lesson-open/check-in/section/read-time events. Offline local learner memory remains the recovery path; a timestamped cache of cloud memory is not yet implemented. Verify exact live Web/Edge response parity and function deployment before marking this API release-ready.

**Follow-up implementation:** the Android lesson reader now emits a `lesson_opened` signal after resolving the learner-owned subject name. This is explicitly an exposure signal, not evidence of understanding. Check-in, section-view and active-reading write methods are available but their corresponding native UI events are not yet wired; offline event queueing is also still open.

**Event-write reliability alignment:** the shared Web learner-memory writer now returns an explicit persistence result. Web returns HTTP 503 when idempotency lookup or storage fails, matching the native Edge Function's retryable failure behavior; duplicate event IDs remain accepted as idempotent replays.

Compatibility refinement: existing `rememberLearnerSignal` callers retain their original `Promise<void>` API; the Web memory route opts into a separate explicit-result helper for retryable POST semantics.

**Native UI follow-up:** the Android lesson reader now emits both `lesson_opened` and stable-ID `lesson_section_viewed` events. Section exposure is not treated as understanding. Check-in/active-reading duration instrumentation and offline event queueing remain open.


## 2026-12-19 — Native learner-memory offline delivery
Android lesson-open and section-view events now enter the existing account-scoped Room pending-sync queue before delivery. Stable event identities make retries and repeated views idempotent at the server. The worker sends events only while the matching learner account is active and connectivity is available. This closes the prior dropped-event gap after a subject label has been cached. Offline cloud-context snapshots, check-in events and active-reading-time instrumentation remain open.


### Queue hardening follow-up
The Android Room queue now performs a transactional account-scoped existence check before inserting a deterministic learner-memory event. This prevents repeated reader opens from growing duplicate local queue rows. Android instrumentation coverage verifies duplicate suppression and separate learner databases.


### Native self-check-in
Android lesson readers now expose three explicit self-report options (explain, apply, review). The event is saved to the local account-scoped queue before background delivery, matching the Web memory event vocabulary. These reflections remain distinct from independently verified quiz evidence.


### Foreground reading-time parity
Android now queues `lesson_reading_time` events using monotonic elapsed time only during the foreground lifecycle. Pause/stop and section changes flush the interval; background time is excluded. Durations under five seconds are ignored and each event is capped at 300 seconds, matching the Web event contract.


### Offline learner-context snapshot
Android stores bounded private learner-memory snapshots per account/subject/topic for up to 30 days. The native orchestrator passes a fresh snapshot into on-device generation, so offline lessons can use previously synchronized learning signals. Local lesson cache keys include a SHA-256 context fingerprint. Cloud generation refreshes the cache after a successful context read.

Online lesson-reader entry refreshes the private snapshot in the background; this keeps local-model learners' offline context current even when cloud lesson generation is not selected.
