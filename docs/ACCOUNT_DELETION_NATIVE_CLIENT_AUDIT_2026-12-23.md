# Native account-erasure audit (2026-12-23)

Scope: read-only inspection of the Android client and the Windows client structure on `main`. This document records implementation gaps; it does not authorise deletion of production data or device data.

## Android findings

### Local database isolation

- `NativeDatabase.get(context, accountId)` derives a SHA-256 account-specific database filename (`shadecode_student_<digest>.db`).
- The Room database contains learner progress, pending sync rows, exam attempts/history and practice attempts. The subjects and lessons tables do not carry an account column because the database file itself is the account boundary.
- The legacy shared database is deliberately left untouched because historical rows cannot safely be attributed to an account.
- A correct account-erasure path must close and evict only the exact account's Room instance before deleting that account's database file. It must never delete the legacy shared database or another account's database.

### DataStore account records

The `shadecode_native` preferences store contains account-specific keys for:

- cached profile, notifications and notification preferences;
- cached tasks and timetable;
- learner subject-name snapshots;
- pending native sync operations;
- lab notebook;
- delivered-device-notification IDs.

Learner-memory context is stored under a SHA-256-derived key based on account, subject and topic. The key itself does not reveal the account. The current erasure branch now adds a per-account owner index for new writes and exposes a cleanup method that removes only the exact indexed key names. Old hashed records created before the index existed remain unindexed; they are counted and preserved because their owner cannot be reconstructed safely.

The access token, refresh token, user ID and email are global keys in this DataStore because the app currently has one active session. They may only be cleared as part of erasing the matching active account, not as a broad preference-store wipe.

### Sign-out is not account erasure

- `NativeStore.clearSession()` intentionally removes credentials only and preserves cached academic data and offline queues.
- The root sign-out callback separately cancels account notification sync and reminders, then clears the session. It does not erase Room or account-specific DataStore records.
- `SessionStore` defines a second DataStore named `shadecode_session`; its usage must be traced before deletion work so no duplicate or legacy credentials survive.

### Worker and notification fencing

- `NativeSyncWorker` uses one global unique-work name (`shadecode-native-sync`) and checks the active session's account before processing each queued operation.
- Notification sync has account-specific unique work names and can be cancelled for one account.
- Reminder work can be cancelled by account tag.
- A safe erasure coordinator must establish a durable local erasure barrier before cancelling work and clearing storage. Merely cancelling WorkManager is insufficient because an in-flight screen or enqueue path could schedule work again. The coordinator must wait for active work to stop, cancel the global sync lane (the app has one active session), cancel the target account's notification/reminder work, clear only target-owned DataStore keys, close/delete the target Room database, and clear the matching session last or under a guarded transaction. It must verify each step and report unresolved legacy stores.

## Windows findings

The repository's `windows/ShadecodeStudent.sln` references:

- `windows/src/Shadecode.Student.Core/Shadecode.Student.Core.csproj`
- `windows/src/Shadecode.Student.App/Shadecode.Student.App.csproj`

Neither referenced project directory or source file exists in the current `main` tree. The only other Windows file is the calendar/time integration plan. Consequently, a Windows account-erasure implementation cannot yet be inspected or tested in this repository snapshot. The Windows client scaffold and its local storage/session architecture are prerequisites.

## Required implementation gates

1. Define a server-side account deletion request/status contract shared by Web and native clients. Client-side local wiping must not be presented as server-side account deletion.
2. Complete the Android local-erasure coordinator and wire it to the owner-indexed learner-memory cleanup method; legacy unindexed records remain unresolved.
3. Implement an Android local erasure coordinator with durable write/sync fencing, account-scoped WorkManager cancellation, verified DataStore cleanup, exact Room database closure/deletion, and a matching-account session check.
4. Add Android tests for two accounts (erase A, preserve B), in-flight sync and enqueue races, worker restart, failed deletion verification, and legacy database/key preservation.
5. Restore or create the Windows application/core project structure before implementing equivalent Windows local-data erasure and tests.
6. Do not claim cross-platform erasure complete until Web, Android and Windows each report verified local cleanup and the backend lifecycle independently confirms server-side cleanup.


## 2026-12-26 Android preference-erasure primitive

A non-destructive, exact-owner preference cleanup primitive has been added to `NativeStore`:

- `clearAccountScopedPreferencesAfterFence(accountId)` removes only known `shadecode_native` preference keys whose names encode the exact account ID.
- It includes cached profile, notification data/preferences, tasks, timetable, pending native sync operations, learner subject-name snapshots, lab notebook entries, delivered-notification IDs and the explicit learner-memory owner index.
- It removes learner-memory blobs only when their exact key names are present in that account's owner index. Unindexed legacy hashed memory keys are counted and preserved.
- The legacy unscoped profile snapshot is removed only when its embedded profile ID exactly matches the requested account.
- Global credentials are cleared only when the stored active `user_id` matches the target account. Another account's active session is not touched.
- Pure ownership-boundary tests cover exact account matching, account-prefix collisions and blank-owner rejection.

**Critical boundary:** this is a preference-store primitive, not a complete Android erasure coordinator. Its caller must first establish a durable write/sync fence and stop in-flight account workers. It does not close or delete the account-specific Room database, cancel WorkManager jobs, clear the separate `shadecode_session` DataStore, remove unindexed legacy records, or request server deletion. It is not yet wired to a UI or called by sign-out. Instrumented DataStore verification and two-account lifecycle tests remain required.
