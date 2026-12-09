# Student baseline assessment: Slice 4B verified attempt creation

Date: 2026-12-09

## Delivered

- Added `POST /api/learner/baseline/attempt` as a server-authenticated attempt creation/resume endpoint.
- The only admitted pilot is the exact Cambridge International AS & A Level Physics 9702 syllabus version 2025-2027. The request must explicitly identify the learner-owned Physics subject row and `cambridge-9702`; no board or syllabus is inferred from the subject name.
- The endpoint independently checks that the learner owns the subject row and that exactly one verified curriculum version exists for the exact board, qualification, subject, syllabus ID, and syllabus version.
- It loads verified topic knowledge rows from that exact curriculum version and passes them through the existing strict allow-list coverage gate.
- It builds deterministic multiple-choice items from the existing Physics engine. Each admitted item must report the exact mapped generator topic. A fuzzy token match to a neighboring topic is not sufficient.
- The server stores the complete immutable item snapshot, including answer key and explanation, while the response strips answer keys and explanations.
- Repeated start requests resume the latest in-progress attempt for that learner, subject, and exact curriculum version rather than creating duplicate attempts.
- Added topic provenance to the engine quiz contract and a test asserting that quiz items retain a real Physics generator topic.

## Bounded scope

This is not a whole-subject diagnostic. The engine's topic coverage is incomplete. The endpoint starts only if at least eight questions survive the exact topic filter and verified knowledge gate. It does not create a whole-subject percentage or label unsampled topics as weak. Coverage metadata is returned to the client.

## Remaining work

- Wire a student-facing optional/skippable baseline entry point. It must not block Learn, Verify, or other app areas.
- Add the IndexedDB local checkpoint queue and reconnect replay. The answer endpoint exists, but offline capture is not yet connected.
- Add atomic completion/grading and Cortex evidence projection. Do not emit topic mastery until the completed attempt is graded against its server-owned item snapshot and each item's exact verified topic mapping.
- Add integration tests for endpoint ownership, version identity, item-set privacy, resume behavior, insufficient coverage, and completion.
- Apply and verify the migrations in the target Supabase project before enabling the UI.
- CI and deployment outcomes must be checked independently; a Vercel build-rate-limit failure is not a code verification result.

## Operational safety

No AI-generated items are used for this pilot. No answer keys are returned to the learner before completion. If the exact verified curriculum or sufficient exact-topic generator coverage is missing, the endpoint refuses to start and does not create a partial attempt.

## Production curriculum verification (2026-12-09)

The active production database contains exactly one verified `cambridge-9702` Physics curriculum version: ID `a90d1b2c-4a7e-4122-8509-881ab7561b9e`, board `cambridge`, qualification `cambridge-as-a-level`, version `2025-2027`. It contains 101 verified topic rows overall and all 10 exact pilot topic keys pass the verified mapping/authority filter. The endpoint's exact version filters match the live row.
