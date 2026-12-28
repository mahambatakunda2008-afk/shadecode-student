# Offline Integration Inventory

Date: 2026-12-28
Status: source inventory plus web exam-attempt CAS client implementation; database and two-device runtime verification remain pending

## Verified baseline

The web application has several distinct offline mechanisms. They must be treated as separate layers rather than described as one universal offline system.

| Layer | Current evidence | Boundary |
|---|---|---|
| App shell and navigation | `public/sw.js` caches eligible HTML pages, Next.js RSC navigation payloads, static assets and warmed routes. | API requests and non-GET requests are deliberately not intercepted. A saved screen does not guarantee its feature data is locally available. |
| Downloaded lesson content | `src/lib/offline/storage.ts` stores owner-scoped lessons, notes, quizzes and progress in IndexedDB. | Content must be explicitly downloaded/warmed; storage ownership is enforced by user-scoped keys. |
| Local-first operation log | `src/lib/local-first/db.ts` and `store.ts` persist records, operations, metadata and conflicts in IndexedDB. | The existence of this general-purpose store does not mean every feature uses it. |
| Mutation transport | `src/lib/offline/mutationQueue.ts` persists owner-scoped, retryable mutations in a separate IndexedDB database. | Approved queue stores are allow-listed; retries are bounded and failed entries require attention/reset. |
| Automatic synchronization | `src/lib/offline/sync.ts` starts reconnect and periodic synchronization through `OfflineShell`. | Synchronization requires an authenticated online session; local work must remain usable when the relay is unavailable. |

## Verified synchronization lanes

The current `src/lib/offline/sync.ts` implementation establishes these lanes:

1. Local-first operation-log bridge for `task`, `subject` and `progress` entities.
2. Project mutation synchronization through the dedicated project sync adapter.
3. Retry of locally preserved generated lessons.
4. Revision-aware `/api/sync` relay for `tasks`, `subjects` and `learn_lessons`.
5. Separate queued exam-submission synchronization.
6. Separate server-revision CAS synchronization for Exam Sim attempts via `/api/exam-attempt-sync`. It has durable per-snapshot operation IDs, account-scoped cloud restore, exact-operation acknowledgement, and explicit conflict recovery. The database migration is committed but has not been applied to the connected project; native clients are not yet integrated.

The generic relay explicitly does not cover `study_state`, `study_session`, `education_profile` or `exam_attempt` entities. Exam submissions have their own queue and must not be conflated with general study-state synchronization.

## Important distinctions

- Service-worker caching is not a write queue.
- Downloaded lesson content is not the same thing as a learner's complete account data.
- A durable local mutation is not proof that its remote synchronization succeeded.
- An authenticated cloud session is not required to read already-owned local content, but current remote synchronization requires an authenticated session.
- Conflict handling must remain entity-aware. Do not apply generic last-write-wins to exam answers, XP, achievements or other event-derived records.
- Device-local records must remain isolated by owner; never infer ownership from an unverified cached account label.

## Next implementation priority

Complete a feature-by-feature read/write inventory before expanding the relay. For each candidate feature, record:

- its current read path and mutation path;
- whether the mutation is persisted locally before any network request;
- its owner and stable entity identity;
- its retry/idempotency behavior;
- its reconnect behavior;
- its server validation and conflict policy;
- the automated test proving cold restart and reconnect behavior.

Then select one bounded feature with a clear data contract and add its local-first adapter, durable queue integration, server-side validation and recovery tests together.

## Verification status

- PR #744's current head (`0a87ddb35632fd20fc81419d5ec8c61bd371086f`) has successful General CI and Offline navigation checks as reported by GitHub Actions.
- The PR remains draft and unmerged. This inventory branch is based on that PR head so follow-on validation retains the survey-interruption fix.
- Repository inspection is not a substitute for physical Android/Windows cold-start testing.
- This document records source-level findings; it does not claim that every feature is fully offline-first or that the platform is release-ready.

## Release gates still required

- Complete feature-level local read/write coverage inventory.
- Idempotent reconnect tests for each supported mutation type.
- Execute the exam-attempt CAS migration and SQL regression tests against a disposable database, then run database advisors.
- Two-device exam attempt tests for stale-base conflicts, idempotent retries, account switching and submitted terminal state.
- Native Android and Windows exam-attempt sync adapters.
- Cold-start testing after force-close and device restart on Android and Windows.
- Explicitly documented limitations for any feature that remains online-only.
