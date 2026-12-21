# Web local account erasure

Status: draft implementation on `feat/web-owner-scoped-erasure-primitives`, tracked by PR #723. Not merged and not wired to the account-deletion UI or request intake.

## Implemented primitives

- `OfflineSync.pauseForAccountErasure(ownerId)` verifies the active authenticated account and acquires a same-origin Web Lock scoped to that account. Every sync pass requests the same lock, so other tabs cannot begin syncing while erasure holds it. The erasure lock remains held until an explicit safe-abort resume; if Web Locks are unavailable, erasure fails closed.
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
- The cross-tab lock coordinates the offline sync engine only. Independent local write paths, other browser contexts that do not use this lock, and cross-device activity still require separate shutdown/ownership controls before production deletion. A complete end-user flow also needs authenticated request/status UI and a documented retry/recovery experience.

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
