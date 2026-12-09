# Student baseline assessment: Slice 4E optional student experience

Date: 2026-12-09

## Delivered

- Added an optional dashboard invitation for learners whose exact saved curriculum identity matches Cambridge International AS & A Level Physics 9702 (2025-2027).
- Added `/baseline` with a short, topic-snapshot assessment experience.
- The UI starts or resumes the server-owned attempt, checkpoints every answer locally before trying network sync, shows a subtle connection/sync state, and refuses completion until every response is saved remotely.
- The UI explains that the snapshot is optional, is not a full-syllabus grade, and does not block Learn.
- Completed results are saved in the device-local attempt snapshot and restored on reload.
- The local checkpoint module supports owner-scoped attempt listing and merges pending local answers over a server snapshot.

## Pilot scope

The dashboard invitation is intentionally limited to an exact saved curriculum identity for the first 9702 Physics pilot. Learners with other curricula do not see an ineligible invitation; they can continue using the app normally while further verified coverage is built.

## Verification status

- Production Supabase schema and exact 9702 curriculum identity are verified.
- End-to-end learner execution has not yet been run using a real authenticated student account.
- GitHub CI is queued for the latest implementation commit; typecheck, lint, tests, and build are not yet confirmed for the newest UI and local-store changes.
- Vercel has repeatedly reported a build-rate-limit failure, so deployment is not confirmed.
