# Shadecode Student — Master Execution Plan
**Date:** 2026-10-22  
**Status:** Strategic execution plan; implementation status must be verified against source, tests, and production.

> This plan extends the existing master roadmap. It does not replace it or authorize a rewrite. Existing code, verified production behaviour, and established architecture remain the sources of truth.

## 1. Product north star

**Help every learner make a better next learning decision, regardless of school, location, or connectivity.**

Shadecode Student is the current secondary/exam-focused learning experience in the wider Shadecode platform. It should not be reduced to a generic chatbot or a basic school administration portal.

The core loop is: **Observe → Understand → Recommend → Practise → Evaluate → Adapt → Remember.** Lessons, attempts, mistakes, exam outcomes, projects, revision, and feedback should become reliable evidence that improves the learner's next action. Do not claim learning improvement or mastery without evidence.

## 2. Strategic product layers

1. **Learning OS (current centre):** curriculum-aware learning, assessment, revision, Cortex insights, learner state, and offline capability.
2. **School OS (validated expansion):** teacher, parent, communication, attendance, results, assignments, and administration workflows where schools confirm the need.
3. **Education Network (later expansion):** study communities, mentors, scholarships, careers, tertiary discovery, and trusted educational partners.

These are connected directions, not a mandate to build three products at once. Strengthen the existing Learning OS first. Validate school and network features with real users before committing to them.

## 3. Non-negotiable principles

- Build on the existing Next.js, TypeScript, Supabase, Vercel, and Cortex foundations; do not replace working architecture without evidence.
- **AI is not just an API call.** Cortex should coordinate memory, deterministic tools, curriculum retrieval, local capability, cloud providers, reliability, and actual learning workflows.
- Keep deterministic calculations, authorization, mastery rules, and canonical learning state outside the authority of generative models.
- Never fabricate curriculum coverage, marks, mastery, citations, project evidence, or product capabilities.
- Protect student data. Enforce access in server-side authorization and database RLS; hiding UI elements is not security.
- Design for unreliable connectivity and constrained devices. Offline functionality must be tested, not merely advertised.
- Prefer reversible, observable changes. Avoid broad rewrites and unrelated feature work in one change.
- A task is not complete because code was generated. It is complete only when acceptance criteria are verified and release status is accurately recorded.

## 4. Execution order

### P0 — Establish product truth and remove critical failures
**Goal:** A learner can complete core workflows reliably.

1. Read the current master roadmap, capability registry, task tracker, project status, and relevant architecture documents before changing code.
2. Audit Learn and lesson generation end-to-end: request, generation, save/finalization, recovery, retry, duplicate prevention, and user-visible completion.
3. Audit Exam Simulation end-to-end: start, timer, answer persistence, submission, marking, results, and evidence integration.
4. Audit Math Checker and other high-use assessment workflows for correctness and clear failure states.
5. Verify authentication, session handling, authorization, RLS, subject access, and sensitive school/student data boundaries.
6. Check recent production deployments and runtime errors. Do not assume repository HEAD equals production.
7. Reproduce failures with targeted automated tests and browser verification; fix root causes before adding features.

**Acceptance criteria:** no known critical failure is marked fixed without a reproduction test or documented verification; retries do not silently duplicate or lose work; users receive honest, actionable status and recovery options.

### P1 — Make the learning loop coherent
**Goal:** Shadecode uses evidence to improve what the learner should do next.

1. Map the actual learner journey across lessons, practice, exams, mistakes, revision, and Cortex recommendations.
2. Verify canonical event identity, persistence, replay/idempotency, offline queue ownership, and conflict handling.
3. Reconcile learning state with the established topic_mastery store and current reducer semantics; do not introduce a competing source of truth.
4. Improve recommendations only where reliable evidence supports them.
5. Connect a learner's demonstrated weakness to targeted practice, then check whether the weakness improves.
6. Ensure generated content is curriculum-aware, useful, age-appropriate, and clear about uncertainty.
7. Keep local-first/offline behaviour and sync semantics explicit.

**Acceptance criteria:** key learning actions create trustworthy evidence; replay does not double-count; recommendations can be traced to real evidence; generated material is not presented as official curriculum content unless verified.

### P1 — Trustworthy product feedback and measurement
**Goal:** Learn from real usage rather than founder assumptions.

Track, with privacy minimization: first meaningful learning action completed; successful lesson and exam completion rates; week-one return rate and ongoing retention; failure rates by workflow and recovery outcome; use of core features; reported issues and time to resolution; AI/provider cost per completed workflow and per active learner; and learning outcomes only where measurement is valid and ethically collected.

Use aggregated reporting wherever possible. Do not sell personal student data or expose individual learning histories to advertisers, sponsors, or other schools. Avoid collecting sensitive information that is not required for the product.

### P2 — Adoption experiments
Run two complementary experiments rather than assuming one channel will win.

**Student-led path:** recruit a small group studying supported curricula; observe real tasks, not just opinions; identify one high-value recurring workflow; make onboarding and sharing easier without spam or coercion; ask for honest feedback and permission before using testimonials.

**School-led path:** interview schools about one concrete workflow, such as announcements, assignments, or progress communication; do not build a full school management suite before confirming the problem and buyer; pilot the smallest safe workflow with explicit school permission and access controls; measure time saved, reliability, adoption, and support burden. A pilot is validation, not proof of broad demand.

### P3 — Expand deliberately
Possible expansion order, subject to evidence: improve curriculum and assessment coverage; strengthen revision and next-best-action workflows; add teacher-created content and safe collaborative learning; pilot school communication/administration modules if requested by real schools; develop tertiary/Campus workflows where learners validate the need; explore scholarship, mentorship, and careers connections through verified partners.

Each new capability needs an owner, user problem, dependency map, privacy/safety review, acceptance criteria, and rollback path.

## 5. Architecture and provider policy

- Keep frontend AI calls routed through the established Cortex/server-side gateway.
- Select providers by task quality, latency, availability, privacy/terms, and measured cost, not provider count.
- Use deterministic code for deterministic tasks; use retrieval/cache for repeated curriculum questions when safe and correct.
- Fallbacks need explicit timeouts, bounded retries, error classification, and observability. A fallback is not guaranteed to be available or free.
- Do not send personal learner data to another provider unless data flows, provider terms, and safeguards have been reviewed.
- Add Cloudflare, Firebase, or other services only when a specific requirement justifies the extra operational surface.
- Keep API keys server-side and never commit secrets.
- Review current provider quotas and terms before making capacity promises. Free-tier limits can change.

## 6. Sustainable support and monetization

### Principle
**Keep the essential learning experience accessible. Invite voluntary support without making learners feel guilty or locking basic education behind payment.**

Add an optional **Support Shadecode** entry point when a safe, usable payment route is ready. This is a contribution request, not a subscription and not a requirement to use the product.

### First version: simple, transparent support

Explain what Shadecode is trying to make possible; that contributions are voluntary; what support may help fund (hosting, AI usage, connectivity-resilient development, and maintenance); that not contributing does not reduce academic standing or access to essential learning features; and whether a contribution is one-time or recurring, including any fees or currency conversion.

Offer a small set of optional contribution amounts plus a custom amount, but do not choose final amounts until payment rails, fees, and local affordability have been checked. Show a clear confirmation and provide a contact path for payment issues.

### Payment implementation gate

Before publishing a payment button:
1. Confirm which receiving accounts and payment providers the project can lawfully and practically use in Zimbabwe and target countries.
2. Verify current merchant eligibility, supported currencies, withdrawal/settlement rules, transaction fees, refunds, and account ownership requirements from official provider documentation.
3. Select the simplest dependable route. Depending on verified eligibility, this may be a hosted payment page, supported mobile-money/business payment method, bank transfer instructions, or a donation platform.
4. Never publish personal account details without an explicit owner decision and appropriate safeguards.
5. Never collect or store card details directly. Use a reputable hosted checkout/provider if card payments are supported.
6. If contributions are tracked in the app, verify payment server-side using provider webhooks or signed confirmation. Do not trust a browser redirect or user-uploaded screenshot as proof of payment.
7. Keep secrets server-side, prevent duplicate processing, log only necessary transaction metadata, and provide a refund/support policy.
8. Review tax, fundraising, consumer-protection, data-protection, and charity representations before claiming contributions are tax-deductible or presenting Shadecode as a registered charity.

If no verified online processor is practical, launch a transparent Support page with a verified direct-transfer option and clear manual confirmation instructions. Do not invent or assume a payment integration is available.

### Future funding options, not current commitments

- Voluntary one-time contributions and recurring supporter contributions.
- School or institutional partnerships.
- Sponsored access to learning tools or competitions.
- Education-focused grants and NGO partnerships.
- Teacher productivity tools or institutional licensing.
- Carefully vetted educational partners and opportunities.

Advertising, rewarded ads, marketplaces, and paid AI add-ons are later experiments, not prerequisites. Do not use targeted advertising based on sensitive student data. Any future advertising or sponsored placement must be clearly labelled, age-appropriate, privacy-preserving, and never influence academic outcomes.

### Supporter recognition

Optional thank-you messages or cosmetic supporter badges may be offered if appropriate. They must not confer academic advantages, alter marks, improve leaderboard standing, or pressure children to pay. No public donor name or amount should appear without explicit consent.

### Support metrics

Measure contribution conversion and retention only at an aggregate level. Report transparently what funds were used for where feasible. Never imply that a contribution guarantees a feature, result, or response time unless Shadecode can honour that promise.

## 7. UX and accessibility

- Improve the existing design rather than replacing it without evidence.
- Keep navigation understandable and task-focused.
- Use consistent, recognisable icons and labels; do not rely on ambiguous icons alone.
- Make loading, saving, completion, failure, and recovery states distinct.
- Support narrow screens, keyboard access, readable contrast, and low-bandwidth use.
- Avoid manipulative streaks, guilt-based support prompts, deceptive urgency, and interruption of learning with monetization.

## 8. Engineering completion and release gate

For each focused change: inspect the current implementation and related docs/tests; state the root cause or user problem; make the smallest coherent change; add/update regression tests; run relevant checks (npm run lint, npx tsc --noEmit, npm test, npm run build as applicable); browser-test critical flows and mobile layout when UI changes; review migrations and RLS separately; verify deployment readiness and actual production behaviour; update the master roadmap, capability registry, and relevant architecture docs; report what changed, evidence gathered, remaining risks, and exact verification status.

Do not merge or deploy merely to make a task appear complete. Keep changes focused and reversible.

## 9. Initial next actions

1. Read the current task tracker and project status to avoid duplicating completed work.
2. Inspect recent source changes and deployment status.
3. Prioritize the highest-impact active reliability issue in lesson generation or Exam Simulation based on current evidence.
4. Verify authentication/RLS and subject access in the same audit cycle, without mixing unrelated code changes into one patch.
5. Define baseline activation, completion, retention, and failure metrics.
6. Research and verify viable voluntary-support payment rails for the project's actual receiving-account eligibility before implementing checkout.
7. Only after those checks, build the smallest optional Support page/button and test the entire contribution confirmation flow.

## 10. Definition of success

The near-term goal is not the largest feature list or the highest registration count. It is a dependable product that learners return to because it helps them learn, with measurable outcomes, trustworthy data handling, a sustainable operating plan, and a clear path to school and institutional adoption.

**Build aggressively. Verify honestly. Keep learning accessible.**


## 11. Zero-cost infrastructure and AI capacity workstream (2026-12-19)

The cost-minimisation plan is maintained in [ZERO_COST_INFRASTRUCTURE_AND_AI_CAPACITY_PLAN_2026-12-19.md](ZERO_COST_INFRASTRUCTURE_AND_AI_CAPACITY_PLAN_2026-12-19.md). This is a proposed workstream, not an approved production migration.

- [ ] Complete baseline actual 30-day MAU/DAU, page/API request, transfer, egress, provider quota and cache-hit metrics. Initial read-only Supabase/AI baseline captured 2026-12-19; see Section 12 of the zero-cost plan for measured figures and important caveats.
- [ ] Map every dynamic Next.js route to a compatible target runtime; retain Node-only routes where needed.
- [ ] Prototype the static site on Cloudflare Pages without DNS cutover.
- [ ] Compare Pages/Workers against the existing Cloud Run container pilot and production rollback baseline.
- [ ] Verify live provider quotas/terms in account dashboards; remove unverified fixed-quota assumptions.
- [x] Audit existing provider routing before adding new fallback code. Existing gateway/Gemini/Groq/OpenRouter/Cloudflare/Caimex chain, per-instance circuit breakers, hard request timeouts, usage logging and paid-AI opt-in were inspected on 2026-12-19.
- [ ] Implement curriculum-aware cache approval/version/invalidation, with no shared caching of personal learner data.
- [ ] Validate pre-generated revision packs against authoritative syllabus sources.
- [ ] Run synthetic 100/300/1,000 learner load profiles, including exam bursts and slow mobile networks.
- [ ] Produce cost-per-active-learner and upgrade-trigger evidence before approving any paid plan.
- [ ] Obtain explicit approval before DNS cutover, paid activation, database migration or production routing changes.

No exact student-count upgrade threshold can be responsibly stated until workload and provider usage are measured. Free-tier quotas are separate, mutable and not a pooled capacity guarantee.


## 12. Mandatory Web + all-native capability parity (2026-12-19)

Shadecode Student is one cross-platform product. All capabilities we build, including APIs, online services, AI/Cortex, provider integrations, data services, synchronisation, communications, content delivery and future connected services, must be available on Web and every supported native platform. Native is not a reduced edition and Web is not a privileged edition.

- [ ] Maintain a platform-by-platform capability registry for Web, Android, iOS, desktop and each future supported native target.
- [ ] Define shared, versioned API/service contracts before implementing client-specific feature flows.
- [ ] Expose all online services and AI/Cortex workflows to every client through the shared server-side architecture; keep provider secrets out of clients.
- [ ] Implement platform-appropriate adapters for storage, notifications, speech, files, background work and device integrations without dropping the shared user capability.
- [ ] Require Web plus all supported native clients in the acceptance criteria and tests for every new capability.
- [ ] Record genuine platform limitations and equivalent fallbacks explicitly; never mark a feature complete while a supported client is missing it.

The detailed binding architecture, parity gate and acceptance criteria are in [CROSS_PLATFORM_CAPABILITY_PARITY.md](CROSS_PLATFORM_CAPABILITY_PARITY.md). This requirement applies to all existing workstreams, not only future features.


## 13. Universal API and online-capability coverage (2026-12-19)

The user's explicit requirement is that **all APIs and all online capabilities are available everywhere: Web and all native clients**. This applies to the entire product, not just AI or features created after this date.

- [x] Capture the initial Web route and Android client inventory (137 Next.js route handlers, 43 Android NativeApi methods and 27 distinct Supabase REST/RPC/Edge Function endpoint roots). The full classified inventory remains open; see [ONLINE_API_CAPABILITY_PARITY_REGISTER_2026-12-19.md](ONLINE_API_CAPABILITY_PARITY_REGISTER_2026-12-19.md).
- [ ] Map each inventory entry to Web, Android, iOS and desktop-native call sites, recording not implemented or unverified states honestly. Initial follow-up audit confirms Android is a real Kotlin/Compose client with 43 NativeApi methods, but significant candidate Web capability gaps remain; no iOS app source was found, and the Windows solution references missing project source directories. Details and candidate gap families are in the online API parity register.
- [ ] Close parity gaps so every supported client can use every applicable online capability through the same versioned contract. Prioritize Android core learning/Cortex/Exam Hub/study-plan/assessment/Virtual Lab parity after route-to-UI and role classification.
- [ ] Verify consistent auth, RLS/authorization, privacy, validation, quotas, errors, retries, idempotency and canonical data across clients.
- [ ] Keep provider routing and credentials server-side; native clients must receive the same provider orchestration and fallbacks as Web.
- [ ] Add cross-client contract tests and make parity a release-blocking acceptance gate.
- [ ] Maintain platform-appropriate offline queues, storage, notifications, speech, files and background execution without dropping online capabilities.

**Current evidence:** the repository contains a substantial Android native API client and a Web/Next.js API surface. Their complete endpoint-by-endpoint parity has not yet been verified. This is an active audit and implementation milestone, not a claim that parity is already complete. iOS and desktop-native targets must be included whenever they are declared supported; do not label them complete based on Android evidence.

See [CROSS_PLATFORM_CAPABILITY_PARITY.md](CROSS_PLATFORM_CAPABILITY_PARITY.md) for the mandatory architecture and [ONLINE_API_CAPABILITY_PARITY_REGISTER_2026-12-19.md](ONLINE_API_CAPABILITY_PARITY_REGISTER_2026-12-19.md) for the measured starting inventory and audit work plan.


### 13.1 Platform audit checkpoint (2026-12-19)

- [x] Confirmed Android is a native Kotlin/Jetpack Compose application, not a WebView shell.
- [x] Recorded Android API surface and confirmed that its current README explicitly acknowledges incomplete parity with Web.
- [x] Confirmed no iOS app source tree in the inspected repository.
- [x] Confirmed the Windows solution file references project source directories that were not present in the inspected repository tree; Windows native implementation is not verified.
- [x] Added candidate Android parity gap families to the [online API register](ONLINE_API_CAPABILITY_PARITY_REGISTER_2026-12-19.md).
- [ ] Trace candidate Web routes to UI workflows and classify learner/role-gated/server-only before implementation.
- [ ] Implement and test shared-contract parity for the highest-priority learner capabilities.


### 13.2 Cortex cross-platform generation checkpoint (2026-12-19)

- [x] Inspected Web lesson generation, Web Cortex memory/insights, Android lesson generation client and native Edge Function.
- [x] Recorded the separate Web and Android provider pipelines, request/response schemas, quality gates and persistence differences.
- [x] Added a versioned convergence specification: [Cortex cross-platform generation contract](CORTEX_CROSS_PLATFORM_GENERATION_CONTRACT_2026-12-19.md).
- [ ] Trace Android generation call sites and local save/recovery semantics before changing its transport.
- [ ] Converge Web and Android on one server-owned lesson-generation application service and provider orchestration.
- [ ] Add shared contract tests, idempotent persistence/recovery and Android memory/insights parity.

The split pipeline is a verified parity risk. No generation flow was replaced and no production database/provider/deployment settings were changed during this checkpoint.


### 13.3 Native generation recovery trace (2026-12-19)

- [x] Traced Android generation/regeneration call sites in `MainActivity.kt`.
- [x] Confirmed cloud-backed save operations use the native pending-operation queue.
- [x] Confirmed stable UUID validation and progress-preserving writes in `NativeApi.saveGeneratedLesson`.
- [x] Identified distinct Web `generated_lessons` and Android `learn_lessons` persistence surfaces.
- [ ] Map both tables' readers, triggers/projections, RLS and progress/attempt dependencies before selecting a canonical model.
- [ ] Preserve native offline recovery and idempotency during shared-service migration.


### 13.4 Lesson persistence schema finding (2026-12-19)

- [x] Inspected the creation/RLS migrations for `generated_lessons` and `learn_lessons`.
- [x] Inspected the revisioned sync mutation migration and confirmed it operates on `learn_lessons`, not `generated_lessons`.
- [x] Confirmed distinct identifiers, content shapes and progress responsibilities.
- [ ] Complete the reader/dependency audit before designing any cross-table bridge.


### 13.5 Corrected active Learn generation dependency map (2026-12-19)

- [x] Traced active Web route: LearnPrefillGuard -> LearnPageResilient -> lessonGenerationClient -> `POST /api/learn` section/persist modes.
- [x] Confirmed active Web and Android generation both persist canonical learner lessons into `learn_lessons`.
- [x] Confirmed `generated_lessons` belongs to a separate `/api/cortex/generate-lesson` endpoint, not the active Learn workspace.
- [x] Mapped key `learn_lessons` consumers: Learn list/detail, progress, Android sync, completion Cortex events, lesson quiz attempts and lesson-library publication.
- [x] Corrected the earlier preliminary endpoint/persistence assumption in the Cortex contract and parity register.
- [ ] Unify the active Web and Android generation application/provider contract without routing Android through hosted Next.js.
- [ ] Add equivalent Android learner-context GET/POST operations for `/api/learn/memory`.
- [ ] Preserve durable Web checkpoints and Android native pending-save recovery while sharing orchestration/quality policy.


### 13.6 Shared Cortex request-contract implementation (2026-12-19)

- [x] Added a runtime-neutral v1 lesson-generation request validator shared by Next.js and Supabase Edge Functions.
- [x] Applied it to active Web `POST /api/learn` lesson requests and Android `native-learn-generate`.
- [x] Updated Web section/persist/pending-sync requests and Android generation requests to send `contractVersion: 1`.
- [x] Added request-shape, UUID, bounds, difficulty and version-rejection tests.
- [ ] Verify TypeScript, lint, Vitest, Next build and Android workflows on the resulting commits.
- [ ] Unify provider orchestration and generation quality policy without routing Android through hosted Next.js.
- [ ] Align response/error schemas, curriculum/evidence retrieval and durable job/checkpoint semantics.
- [ ] Implement Android learner-context memory GET/POST parity with offline-safe snapshots.

This milestone is request-envelope parity only. Provider/runtime parity remains incomplete.


### 13.7 Provider-runtime parity finding (2026-12-19)

- [x] Compared the Web `callAI` provider chain with Android `native-learn-generate`.
- [x] Recorded provider availability and reliability-control differences in the Cortex contract.
- [ ] Trace all `callAI` consumers and identify a backend-neutral shared provider operation that preserves multimodal/feature requirements.
- [ ] Migrate active Web and Android lesson generation to that shared operation without creating a second provider router or routing native through hosted Next.js.

### 13.8 Cortex contract CI and memory parity verification (2026-12-19)

- [x] Verified the latest repository CI run on `c3c1b02e2d2f2703d8d9ea18165f24d69dc0bc8d`: typecheck, lint, tests and Next.js build succeeded.
- [ ] Wait for and verify the Android App workflow for the same commit; it was still pending at the latest inspection.
- [x] Distinguished Learn generation-context memory (`/api/learn/memory`) from broader Cortex statistics/insights (`/api/cortex/memory`).
- [x] Confirmed Android Cortex Insights currently reads selected memory/event tables directly and does not yet implement the full Learn generation-context GET/POST contract.
- [ ] Add a server-owned native transport for Learn memory GET/POST, reusing the same subject authorization and learner-memory semantics as Web.
- [ ] Add timestamped, user-scoped offline snapshots and safe replay for memory activity events.
- [ ] Separately map the broader Cortex statistics/insights response before declaring that API available natively.
- [ ] Diagnose the scheduled exam-completion outbox workflow failure from its step log before changing secrets or production configuration.

The green Web CI run verifies repository checks only. Android release readiness, complete memory parity, provider parity and the scheduled outbox remain open.

### 13.9 Native Learn memory transport implementation (2026-12-19)

- [x] Added authenticated `native-learn-memory` Supabase Edge Function with GET context and POST lesson-activity operations.
- [x] Added server-side signed-in user verification, learner-subject authorization, request-size bounds and an allow-listed event schema.
- [x] Added idempotency checks for stable non-open activity event IDs.
- [x] Added Android NativeApi methods for learner context reads and activity writes.
- [x] Wired native lesson generation to use cross-device memory when available without making generation depend on the memory service.
- [x] Added source-level contract tests for the native transport and generation integration.
- [ ] Verify CI, including Android build, on the new implementation.
- [ ] Wire native lesson screens to emit open/check-in/section/read-time events.
- [ ] Add timestamped cloud-memory snapshots with safe offline behavior.
- [ ] Run isolated Supabase integration tests for cross-user isolation, subject authorization and idempotency.
- [ ] Deploy the Edge Function only after CI and explicit release approval.

This is an implementation checkpoint, not a release-complete parity claim. No production Edge Function deployment or database mutation was performed.

**13.9 follow-up:** Android's lesson reader now records a best-effort `lesson_opened` event through the native Edge Function after resolving the learner-owned subject name. Check-in/section/read-time UI wiring and offline event queueing remain incomplete.

**13.9 follow-up:** aligned Web and native learner-memory POST acceptance semantics. Storage/idempotency failures now return a retryable 503 on both transports; duplicate stable event IDs remain accepted without a second insert.

Compatibility refinement: existing `rememberLearnerSignal` callers retain their original `Promise<void>` contract. The Web memory route uses the new explicit-result helper to return retryable failures consistently with native.

**13.9 follow-up:** Android's lesson reader now also emits a stable-ID `lesson_section_viewed` signal for the active block. It is treated as exposure only; no mastery inference is made. Check-in and active-reading duration events still await UI instrumentation, and events created while offline are not yet queued.


## 2026-12-19 — Native learner-memory offline delivery
- Cached learner-owned subject labels per account and subject after successful online resolution.
- Lesson-open and section-view events are written to the existing Room pending-sync queue before network delivery.
- Stable deterministic event IDs make retries and repeated views idempotent at the server.
- Extended the network-constrained sync worker to deliver queued memory events and refresh expired sessions safely.
- These are exposure signals only, not mastery evidence. Check-in and active-reading-time instrumentation remain open.
- Source and unit-test changes committed; Android CI/build must be checked independently. No Edge Function deployment or production database change.


## 2026-12-19 — Idempotent local memory-event queue
- Room now checks the account-scoped operation identity inside a transaction before inserting a queued event.
- Reopening or recomposing the same lesson reader no longer accumulates duplicate local queue rows for the same deterministic event ID.
- Added Android instrumentation coverage for duplicate suppression and account isolation.
- Server-side event idempotency remains the final protection across retries and devices.


## 2026-12-19 — Native lesson self-check-in
- Added learner-controlled reflection choices: can explain, can apply, or needs review.
- Reflections are queued locally before delivery and use unique event IDs, preserving multiple check-ins over time.
- UI copy explicitly treats these as self-reports, not quiz evidence or automatic mastery judgements.
- Reflection queueing is available after the subject label has been resolved/cached. Android verification remains pending.


## 2026-12-19 — Foreground active-reading signals
- Android now measures elapsed time only while the lesson reader's lifecycle is resumed/foregrounded.
- Timing is flushed on pause, stop, section change and disposal; background time is excluded.
- Events below five seconds are ignored and each event is bounded to 300 seconds to match the Web/native memory contract.
- Added duration-boundary unit tests. Signals describe reading exposure, not comprehension or mastery.


## 2026-12-19 — Offline learner-memory context snapshots
- Cloud learner context is cached locally by learner account, subject and topic, with a 30-day freshness limit and an 1,800-character bound.
- The native orchestrator supplies a fresh cached snapshot to the on-device Gemini Nano and GGUF lesson prompts when offline.
- Context-aware local lesson cache keys include a SHA-256 memory fingerprint so a result generated from a different memory snapshot is not reused.
- Added Android instrumentation coverage for account/topic separation and stale timestamp rejection.
- Cloud generation refreshes the local snapshot after retrieving current context.

- Online lesson-reader entry also refreshes the account/subject/topic snapshot in the background, so successful local-model use does not depend on falling back to cloud generation to refresh memory.
