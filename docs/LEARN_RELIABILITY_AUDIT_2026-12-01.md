# Learn reliability and learning-quality audit

Audit date: 2026-12-01  
Scope: current `main` branch, Learn entry and lesson flows, generated lessons, lesson quizzes, canonical learning events, local recovery, and existing learning contracts.

## Executive summary

Learn has materially more infrastructure than a simple lesson generator. The current implementation includes:
- a resilient Learn entry path and local lesson recovery;
- asynchronous generation jobs and generated-lesson recovery;
- server-side lesson quality gates and curriculum-grounded prompting;
- user-scoped local lesson storage;
- server-issued quiz attempts, server-owned answer keys, idempotent answer claiming and atomic completion;
- canonical learning-event ingestion and topic-state projection;
- local quiz checkpoints for interrupted attempts.

This is a substantial foundation. It is not yet evidence that the entire learning experience is dependable or adaptive end-to-end. The most important remaining work is to prove the full learner journey, close offline capability gaps, and ensure every learning signal has clear authority and persistence semantics.

No code, database schema, production data, migration, or deployment was changed during this audit.

## Verified current architecture

### Learn entry and lesson list

- `src/app/(app)/learn/page.tsx` renders `ExperienceLearn`.
- `ExperienceLearn` reads the persisted Supabase session locally with `getSession()`, rather than requiring a network-backed `getUser()` before rendering the learning space.
- Once the session is available, it starts pending generated-lesson synchronization and renders `LearnPrefillGuard`.
- `LearnPrefillGuard` renders `LearnPageResilient`. It attempts to canonicalize the selected subject against the learner's enrolled subjects, but its profile lookup can fail and is intentionally not authoritative.
- `LearnPageResilient` is the active main Learn experience. `LearnPageClientV2.tsx` exists but is not the component currently mounted by the Learn route.
- `LearnPageResilient` reads user-scoped device lessons and lesson progress from `offlineStorage`, and coordinates generation jobs, local fallbacks, and pending lesson sync.

### Lesson generation and quality

- The generation API authenticates the learner, checks subject access, resolves lesson intent, and requests verified curriculum context where available.
- Generated lesson content is parsed and normalized, then passed through `lessonQualityFailures`; failed content is rejected/repaired rather than accepted solely because it is valid JSON.
- The lesson contract describes focused, deep, and broad-topic learning, with explicit instructional expectations such as prerequisites, explanation, worked examples, checkpoints, misconceptions, applications, synthesis, and next steps.
- The generator explicitly tells the model not to invent board-specific requirements when verified curriculum context is unavailable.
- Client-side generation has bounded cloud attempts and local/cached recovery paths. Generated lesson recovery records are owner-scoped.

### Quiz generation, persistence, and marking

The historical document `docs/known-gaps/quiz-results-not-persisted.md` is stale and contradicts the current main-branch implementation.

The current live lesson quiz page:
1. Requests a quiz from `POST /api/learn/quiz`.
2. The server loads the learner-owned lesson and validates subject access.
3. The server stores a quiz attempt in `lesson_quiz_attempts` before returning questions; the answer key is not returned to the client.
4. The client stores a user-scoped local checkpoint for interrupted attempts.
5. On final submission, the client calls `POST /api/learn/quiz/submit`.
6. The server authenticates the learner, claims the attempt and locks the submitted answer set.
7. The server verifies the stored questions and lesson ownership, then calls `complete_lesson_quiz_attempt`.
8. The database completion function is documented in the route as atomically grading against the server-owned answer key, recording eligible curriculum/Cortex evidence, invalidating recommendations, and finalizing the attempt. Replays return the saved result.
9. The client displays the server-verified result and clears the local checkpoint.

The quiz-generation endpoint also has a deterministic server-side engine fallback if AI generation is unavailable. This is useful for provider resilience, but because the learner must still call the server endpoint, it does not establish offline quiz generation.

### Learning events and learner state

- `POST /api/intelligence/events` authenticates from the server session and derives the user ID server-side.
- Client-supplied marks/correctness are explicitly not treated as authoritative mastery evidence.
- Events are normalized against the learner's resolved curriculum and written through `insert_canonical_cortex_event`.
- The server then attempts the canonical topic-state projection. A persisted event can return HTTP 202 with `projectionPending` if projection fails.
- The browser event helper has a localStorage retry queue for eligible events while offline. Queue writes are best-effort and bounded; this is not the same as a durable IndexedDB learning journal.
- The generic `src/lib/events/EventPipeline.ts` still contains TODO implementations for persistence, Cortex delivery, and analytics. It must not be mistaken for the canonical learning-event path described above.
- The performance service now reads quiz completion events from `cortex_events`; this also contradicts the old historical gap document.
- Topic learning state currently contains placeholder initial values before evidence exists. Consumers must preserve the distinction between an unobserved topic and measured mastery.

## Confirmed gaps and risks

### P0: end-to-end durability and recovery verification

The code paths exist, but installed-PWA and Android force-close/restart/reconnect acceptance still needs real-device verification. The open offline reliability workstream is Issue #627. Do not claim Learn is fully offline or release-ready until those checks pass.

### P0: offline quiz experience is incomplete

A cached lesson may be readable offline, and an interrupted quiz attempt can be checkpointed locally. However, creating a new quiz currently calls the server quiz endpoint. The server-side deterministic fallback does not run when the device has no connection. The intended product contract should explicitly distinguish:
- cached lesson reading;
- continuing an already-issued/checkpointed quiz;
- generating a fresh quiz offline;
- verifying and durably recording a completed quiz offline, then syncing it safely.

These are separate capabilities and should be reported separately in the UI.

### P1: learning event retry queue needs durability scrutiny

The browser event queue uses localStorage, caps the queue at 200, and catches storage errors. This is weaker than the required acknowledged-write contract for canonical learner evidence. Audit whether important events can be acknowledged by the UI before they are durably stored, and define how they survive quota failures, account switches, and repeated reconnects. Do not create a competing event store; reconcile with the existing canonical event and local-first contracts.

### P1: curriculum verification and coverage must be evidence-based

The generation pipeline uses verified curriculum context when available, but absence of verified context is still possible. Learn must label syllabus alignment honestly and must not imply that a generated lesson fully covers a syllabus topic merely because it passes structural quality checks. The CoMP curriculum coverage should be checked against official syllabus identities, objective-level evidence, and current exam-year versions.

### P1: quality gates validate structure more readily than learning outcomes

Lesson parsing and quality checks can enforce block counts, content structure, and required sections. Those checks do not by themselves prove factual correctness, valid worked calculations, suitable difficulty, question quality, or that a learner can transfer knowledge. A separate content evaluation suite is needed, especially for Mathematics 9709, Physics 9702, and Computer Science 9618.

### P1: distinguish activity from competence

Lesson views, generated lesson count, time-on-page, and completion clicks must not independently establish mastery. Evidence should be tied to validated attempts, question/topic identity, marking provenance, recency, and repeated performance where appropriate. Missing or unverified evidence must remain explicitly unknown/insufficient.

### P2: legacy and overlapping implementations

- `LearnPageClientV2.tsx` exists but is not the active Learn page route. Avoid fixing or expanding the wrong entry point.
- `EventPipeline.ts` is a legacy/incomplete generic pipeline. Do not wire it into the canonical learning path without a deliberate architecture decision.
- `docs/known-gaps/quiz-results-not-persisted.md` needs a historical status note or replacement so future contributors do not act on an obsolete diagnosis.

## Recommended implementation order

1. **Complete the learner-journey test map.** Cover onboarding/profile resolution, Learn boot, subject selection, lesson retrieval/generation, reading, notes/progress, quiz generation, answer checkpoints, server verification, result history, Cortex evidence, and recommendations.
2. **Close the P0 durability proof.** Run the web/PWA and Android force-close, airplane-mode, reconnect, duplicate retry, account-switch, and storage-failure matrix. Track actual device evidence rather than code-only assertions.
3. **Define the offline Learn capability contract.** Implement and label cached reading, checkpoint continuation, fresh offline practice, and deferred verified submission as distinct capabilities.
4. **Strengthen the learning evidence contract.** Trace every Learn interaction to its canonical event and projection; make local queue persistence and acknowledgement honest and recoverable.
5. **Build a CoMP instructional evaluation suite.** Use curated, independently checked examples and assessment cases for syllabus accuracy, worked solutions, misconceptions, diagram correctness, marking, and transfer.
6. **Integrate Cortex learner context into Learn decisions.** Use verified topic evidence and explicit unavailable/insufficient states. Recommendations must include deterministic eligibility and a reason.
7. **Run end-to-end student acceptance tests.** Measure whether learners can explain, solve, transfer, retain, and recover, not merely whether pages render.

## Immediate next engineering slice

Start with a read-only trace and tests around the active Learn journey, especially:
- `LearnPageResilient` boot and local/cloud lesson merge;
- `offlineStorage` lesson/progress ownership and durability;
- quiz checkpoint recovery through `quizAttemptCheckpoint`;
- server-issued quiz attempt and atomic completion lifecycle;
- canonical learning-event queue, ingestion, and projection;
- explicit offline behavior when starting a new quiz from a cached lesson.

Do not add a new quiz-results table, mastery table, generic event queue, or parallel progress algorithm before proving that the existing canonical stores cannot meet the requirement. Do not run production migrations or mutate production data as part of this audit.
