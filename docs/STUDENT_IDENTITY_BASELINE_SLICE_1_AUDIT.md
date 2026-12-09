# Student Identity & Baseline: Slice 1 Audit

Audit date: 2026-12-09
Repository: `mahambatakunda2008-afk/shadecode-student`
Status: code-path audit complete; no production database or schema changes made.

## Executive decision

Extend the existing canonical `profiles` record and verified assessment/evidence pipelines. Do not introduce a second learner table, a separate diagnostic question bank, or a session-keyed student identity.

The first baseline should be offered after the existing onboarding flow and must be skippable. It should only update Cortex from trustworthy, scored evidence with a known subject and, where applicable, an exact verified curriculum identity.

## Identity and profile findings

### Canonical profile write path

`src/app/api/onboarding/complete/route.ts`:

- Verifies the Supabase user server-side with `supabase.auth.getUser()`.
- Writes the stable `user.id` to `profiles.id` using an upsert.
- Persists display name, study level, subjects, study preferences, education stage, curriculum board, qualification, syllabus code/year, language, and exact curriculum subject identities.
- Also writes compatibility data to `user_profiles`, and tertiary programme context to `academic_contexts`.
- Sets an onboarding cookie and the client writes a local-storage onboarding hint.

The cookie and local-storage flag are hints/navigation state, not identity. The stable account identity is the verified Supabase user ID and canonical profile row. Keep this distinction explicit.

### Important consumer mismatch

`src/app/api/learner/context/route.ts` currently reads `user_profiles`, `academic_contexts`, `subjects`, and selected user metadata. It does **not** read the canonical `profiles` row written by onboarding.

It then requires a board, qualification and subjects before returning context. The canonical onboarding write stores board/qualification in `profiles`, not necessarily user metadata; the current resolver can therefore report `ACADEMIC_CONTEXT_INCOMPLETE` for a learner whose canonical profile is actually present and saved.

This is a real integration defect to address in Slice 2: make the learner context resolver read the canonical profile first, use compatibility tables only for fields they own, and treat unknown optional curriculum fields as unknown rather than as failed identity. Do not weaken authentication or accept a client-supplied user ID.

### Existing learner context contract

`src/lib/learner/context.ts` already defines a normalized context with user ID, stage, board, qualification, syllabus, school, subjects, locale/timezone and onboarding status. `normalizeLearnerContext` has defaults for missing stage and board, so callers must not mistake those defaults for verified declarations.

Exact curriculum identities are stored per subject in `profiles.curriculum_subjects` (migration `20260909210001_add_exact_curriculum_profile.sql`). The migration explicitly prohibits inferring exact syllabus identity from subject or board alone.

## Assessment and evidence findings

### Existing authoritative assessment paths

1. `learner_curriculum_assessment_attempts` stores scored attempts against a verified `curriculum_versions` row and objective keys. Its recording function checks authenticated user equality, verified curriculum status and objective presence.
2. `record_curriculum_assessment_result_idempotent` adds replay-safe attempt identity. The later hardening migration revokes direct authenticated execution of the underlying functions, so new baseline writes must reuse the trusted server-verified path rather than calling the older RPC directly.
3. `lesson_quiz_attempts` stores issued server-owned question sets and completed answer/result state. Answer keys are private to service role. `POST /api/learn/quiz/submit` verifies the bearer token, checks ownership of the attempt, lesson and subject, then calls the atomic completion RPC. This is a useful pattern for durable, replay-safe diagnostic attempts.
4. `topic_mastery`, `learner_curriculum_objective_progress`, `cortex_events`, and `src/lib/cortex/learningState.ts` already support topic-level evidence and uncertainty.

### What cannot yet serve as a general baseline source

- The existing assessment audit (`docs/ASSESSMENT_INTELLIGENCE_AUDIT.md`, 2026-08-16) reports 58 past papers mapped to syllabi but **zero** rows in `exam_questions` at that audit date. The paper corpus is not yet a usable question-level diagnostic bank.
- Existing lesson quizzes are tied to generated lessons and their topics. They can provide evidence when their question/marking quality and curriculum mapping are verified, but they are not automatically a broad subject diagnostic.
- A curriculum assessment requires a verified curriculum version and verified objective keys. Where those are unavailable, the system must not claim exact syllabus alignment or write objective mastery.

### Existing model semantics

- `src/lib/cortex/learningState.ts` deliberately starts at placeholder mastery 50 with exposure 0 and uncertainty 80. Its first real observation establishes the evidence baseline. Do not display the placeholder 50 as a measured student score.
- `src/lib/intelligence/learnerTopicState.ts` preserves zero-attempt topics as `unobserved`, requires repeated evidence for stronger labels, and exposes evidence strength/rationale.
- `src/lib/studyspace/evidence.ts` and `profile.ts` aggregate WorkObject evidence by subject and topic. This is useful for ongoing personalization but is not, by itself, a curriculum-verified diagnostic scoring engine.
- The Cortex context audit dated 2026-12-01 warns against promoting client-supplied or unverified exam payloads into mastery evidence and distinguishes unavailable context from genuinely empty evidence.

## Offline and durability findings

- The quiz attempt table is server-persisted, but the current submit route requires a bearer token to verify identity and finalize the result. Offline answer capture/retry must therefore be handled by the client work/attempt persistence layer until connectivity returns; do not silently discard the local answer set.
- The existing StudySpace learning loop requires deterministic evidence identifiers, retryable server writes, and no loss of completed work after request failure.
- Baseline attempt state needs explicit durable states such as `not_started`, `in_progress`, `completed`, and `abandoned` (or equivalent). A skipped diagnostic is not a failed diagnostic.
- Do not use the onboarding cookie, local-storage onboarding hint, browser session ID, or access-token lifetime as the diagnostic's durable identity or attempt identity.

## Risks to resolve before implementation

| Risk | Required response |
|---|---|
| Canonical profile is not read by learner context route | Fix resolver in Slice 2 and add route/contract tests. |
| Legacy `user_profiles` and `profiles` overlap | Keep `profiles` canonical for academic identity; retain compatibility writes only where current consumers require them. |
| Some learners have no exact verified syllabus | Allow general diagnostics only when supported; mark curriculum alignment unknown and do not write verified objective mastery. |
| `exam_questions` corpus was empty in the prior audit | Do not build baseline on past-paper question extraction until corpus is actually populated and validated. |
| Existing lesson quiz content may not cover a whole subject | Use only as eligible topic evidence, not as a complete baseline. |
| Offline attempt submission can fail | Persist local answers and replay idempotently; never lose work on network failure. |
| Existing placeholder mastery can be misread | Keep exposure and uncertainty in all model consumers; never show placeholder values as scores. |

## Implementation sequence after audit

### Slice 2: canonical learner context

- Read `profiles` by the server-verified `user.id` in `/api/learner/context`.
- Map canonical `study_level`, `education_stage`, `curriculum_board`, `qualification`, `syllabus_code`, `syllabus_year`, `display_name`, `language`, `subjects`, and `curriculum_subjects`.
- Keep tertiary programme/institution fields from `academic_contexts`.
- Use `user_profiles` only for compatibility fields not represented canonically.
- Do not require a board, qualification or exact syllabus for a learner profile to exist.
- Distinguish missing optional academic details from authentication failure and actual profile-load failure.
- Add tests for profile present with unknown board, canonical board/qualification, no subjects yet, tertiary context, and cross-user isolation.

### Slice 3: baseline attempt contract

- Reuse server-verified question and marking sources.
- Create no new question bank until the trusted source coverage is established.
- Define a durable per-user/per-subject attempt with deterministic ID, exact curriculum identity when available, state, provenance, answers, score and timestamps.
- Ensure idempotent completion and retry; keep private answer keys server-side.
- Permit pause, resume, skip and later return.

### Slice 4: evidence projection

- Feed only verified scored observations into the existing topic/objective state reducers.
- Keep subject and syllabus boundaries.
- Preserve uncertainty and evidence provenance.
- Do not infer a misconception from a wrong answer unless marking metadata supports it.

## Exit criteria for Slice 1

- [x] Canonical profile write path identified.
- [x] Stable identity source identified.
- [x] Current learner-context consumer mismatch identified.
- [x] Existing assessment sources and trust boundaries identified.
- [x] Existing topic-state uncertainty semantics identified.
- [x] Offline/idempotency constraints identified.
- [x] No duplicate learner or question-bank schema proposed.

Next: implement Slice 2, the canonical learner-context resolver, with tests before adding a diagnostic UI.
