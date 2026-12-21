# Web local account erasure

Status: draft implementation on `feat/web-owner-scoped-erasure-primitives`, tracked by PR #723. Not merged and not wired to the account-deletion UI or request intake.

## Implemented primitives

- `OfflineSync.pauseForAccountErasure(ownerId)` verifies that the supplied owner matches the active authenticated account, blocks new sync passes for that owner, pauses its mutation queue, and waits for an in-flight sync pass to finish.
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
- A complete end-user flow still needs authenticated request/status UI, cross-tab coordination, review of every other local write path, and a documented retry/recovery experience.

## Validation

CI is required for typecheck, lint, tests, build, and offline navigation. This document describes branch implementation only; it is not evidence of a passing run or production deployment.
## Verification note (2026-12-21)

- The first CI run on the preceding commit exposed a TypeScript return-type error in `localFirstDB.clearUser`: its promise was declared as `Promise<void>` while the completion handler returned owner-scoped deletion counts.
- Corrected the method to return the declared count object from the IndexedDB transaction. Fix commit: `85cca383a80f3373fb90564af84c878c8780b105`.
- A fresh CI run for that fix has not yet appeared in the GitHub Actions run list. The fix is therefore not yet considered verified. The earlier typecheck and offline-navigation build failures must be cleared by a new run before this branch can be treated as validated.
