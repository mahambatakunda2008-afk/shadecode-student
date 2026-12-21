# Web local account erasure

Status: draft implementation on `feat/web-owner-scoped-erasure-primitives`, tracked by PR #723. Not merged and not wired to the account-deletion UI or request intake.

## Implemented primitives

- `OfflineSync.pauseForAccountErasure(ownerId)` verifies the active authenticated account, persists an origin-wide owner-keyed marker, and acquires a same-origin Web Lock. Sync and owner-scoped local writes use the same lock. After cleanup, `finishAccountErasure(ownerId)` releases the exclusive lock but retains the marker and in-page pause. Only the explicit safe-abort `resumeAfterAccountErasure(ownerId)` clears the marker. If Web Locks or durable storage are unavailable, erasure fails closed.
- `localFirstDB.clearUser(userId)` removes only records, operations, and conflicts selected through their exact `userId` indexes, in one IndexedDB transaction, and returns deletion counts.
- `mutationQueue.clearOwner(ownerId)` removes only rows selected through the exact `ownerId` index.
- `offlineStorage.clearUser(userId)` removes only rows from user-indexed stores and returns per-store counts.
- The service worker accepts `CLEAR_ACCOUNT_DATA`, removes private page, RSC, lesson-page, and lesson-asset caches while preserving the static app shell, and acknowledges success or failure.
- `eraseAccountLocalData(userId)` coordinates these operations, returns counts and failures, and does not claim completion when service-worker cleanup is unconfirmed.

## Safety boundaries

- The coordinator is not called by ordinary sign-out and is not exposed in the UI.
- It performs local-device cleanup only. It does not submit a server deletion request, freeze an account, delete server records, or activate a deletion worker.
- The authenticated owner check is mandatory before cleanup starts.
- Sync is paused before local cleanup. If cleanup is incomplete, the pause remains in place so the caller cannot silently resume syncing deleted data.
- The private cache buckets are origin-wide, not partitioned per account. Clearing them can remove offline page/lesson caches for other accounts on the same browser, while retaining the generic static app shell.
- No owner is inferred for legacy rows. Unowned offline records, local Project Studio records without an owner index, legacy recovery snapshots, unscoped Cortex memory, generic ownerless IndexedDB records, and browser-managed backups are preserved and reported as unresolved.
- Owner-scoped writes through the local-first database, offline content storage, and mutation-queue enqueue path now use the shared barrier. This does not cover ownerless Project Studio/recovery stores, unknown direct IndexedDB writers, other browser profiles/devices, or external application contexts. A complete end-user flow also needs authenticated request/status UI and a documented retry/recovery experience.

## Validation

CI is required for typecheck, lint, tests, build, and offline navigation. This document describes branch implementation only; it is not evidence of a passing run or production deployment.
## Verification note (2026-12-21)

- The first CI run on the preceding commit exposed a TypeScript return-type error in `localFirstDB.clearUser`: its promise was declared as `Promise<void>` while the completion handler returned owner-scoped deletion counts.
- Corrected the method to return the declared count object from the IndexedDB transaction. Fix commit: `85cca383a80f3373fb90564af84c878c8780b105`.
- The corrected branch subsequently passed the offline-navigation workflow on commit `85cca383a80f3373fb90564af84c878c8780b105`; the general CI workflow on that commit still failed and required further investigation.
- The cross-tab lock implementation, its source-contract tests, and this documentation update were committed afterward. Fresh CI and offline-navigation runs for the newer head are queued and remain pending; the current branch is not yet considered fully validated.


## Cross-tab coordination milestone (2026-12-21)

- Sync passes and account erasure now use the same per-account Web Lock name: `shadecode:offline-sync:<account-id>`.
- Before waiting for the exclusive lock, erasure writes an origin-wide, account-keyed localStorage barrier. Waiting tabs and newly opened tabs check this durable marker and refuse to start sync even after the lock is released. The erasure tab holds the exclusive lock until the caller explicitly resumes after a safe abort.
- The erasure path fails closed when the browser does not expose the Web Locks API. This avoids claiming cross-tab quiescence on browsers where this guarantee cannot be made.
- Added source-contract tests for lock acquisition, lock lifetime, durable marker persistence/removal, fail-closed behavior, and account revalidation.
- This does not yet stop independent local writes that bypass the sync engine, other browser profiles/devices, or external application contexts. Those remain explicit production blockers.

- The persistent marker remains in place after local cleanup and across page reloads. It is removed only by the explicit safe-abort resume path. If browser storage cannot read or write the marker, sync/erasure fails closed.


## Owner-scoped write barrier milestone (2026-12-21)

- Added `accountWriteBarrier.ts`: normal owner-scoped writes and sync passes use the same per-account Web Lock. The durable erasure marker is checked inside the lock, so a write queued behind erasure is rejected after the lock is released.
- Wrapped local-first record/operation/conflict writes, user-scoped offline lesson/note/quiz/task/subject writes and deletes, offline paper writes/deletes, mutation-queue enqueue/status updates, and the owner-indexed Cortex Verify v2 attempt queue. The coordinator now clears that queue and reports its deletion count. Canonical progress writes are guarded by the local-first database to avoid nested lock acquisition.
- Sync sets a module-scoped active-owner context while it holds the lock. This lets its own database/queue writes proceed without recursively requesting the same exclusive lock.
- Added behavioral tests for marker rejection, storage failure, exact owner validation, and sync's nested-write path. Added coordinator tests for releasing the lock while retaining the marker.
- This is same-origin coordination, not a cross-device guarantee. Ownerless project and recovery records remain untouched. Fresh CI/typecheck results are required before treating the branch as validated.


## Ownerless project-data audit

The following local project stores were inspected on 2026-12-21 and are intentionally not erased or gated by an account ID yet:

- `src/lib/offline/projectStore.ts` uses IndexedDB database `shadecode-student-local`, store `projects`, keyed only by project `id`. Its `StudentProject` records do not include an owner field.
- `src/lib/projects/localProjectRepository.ts` uses IndexedDB database `shadecode-student-projects`, store `project-records`, also keyed only by project `id`. Its `StudentProject` schema likewise has no owner field.
- `StudentProject` in `src/lib/projects/types.ts` has no authenticated owner identifier. Assigning the currently signed-in user during deletion would risk claiming legacy records that may have been created under another account or before sign-in.

These records need a separate ownership migration: establish trustworthy ownership at project creation/import, define how legacy ownerless projects are reviewed or retained, add owner indexes and owner-filtered reads/writes, then include exact-owner deletion. Until that is designed and verified, they remain unresolved and must not be reported as erased. Do not infer ownership from the active session or project ID.


## Cortex Verify queue audit

- The v2 `attempts_v2` store has a `userId` index. New attempt writes and owner-scoped deletes now use the shared account write barrier; local erasure clears only rows for the exact owner and reports the count.
- The legacy v1 `attempts` store is deliberately retained and is never assigned to the active account. Its owner cannot be established, so it remains unresolved.
- The separate `shadecode:cortex:learner-memory:v1` legacy localStorage key is also unscoped. It remains preserved pending the account-key migration path; do not clear it based solely on the currently active session.
