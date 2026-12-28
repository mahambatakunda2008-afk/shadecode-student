# Native Exam Attempt Sync Readiness

Date: 2026-12-28
Branch: `feat/offline-integration-inventory`
Related work: PR #757, server-revision CAS sync

## Current verified state

### Shared server contract

The web client now has a server-revision compare-and-swap (CAS) protocol exposed through `/api/exam-attempt-sync`. The database migration and SQL regression tests are committed, but the migration has not been applied to any database. The native clients must not be described as cross-device synced until their adapters and database validation are complete.

### Android

The Android app is a real Kotlin/Jetpack Compose client. Its local exam-attempt storage currently has these properties:

- `NativeExamAttemptEntity` stores one current attempt per account because `accountId` is its primary key.
- The Room database is currently version 10.
- `NativeExamAttemptStore` reads, writes and clears the local snapshot, but does not persist a server revision, CAS base revision, durable CAS operation ID, conflict snapshot, or cloud-sync status.
- `NativeApi` already has authenticated Supabase REST and Edge Function request infrastructure. The native client routes directly to Supabase and does not depend on a Next.js/Vercel runtime.

A correct Android adapter therefore requires more than adding a network call. The local schema must first support the shared CAS metadata and conflict recovery without losing existing attempts. The one-attempt-per-account model also needs an explicit product decision before expanding to multiple simultaneous attempts. Any migration must preserve current exam history and account isolation.

### Windows

The current `windows/ShadecodeStudent.sln` references:

- `src\\Shadecode.Student.Core\\Shadecode.Student.Core.csproj`
- `src\\Shadecode.Student.App\\Shadecode.Student.App.csproj`

However, the complete Git tree under `windows/` currently contains only `CALENDAR_AND_TIME_INTEGRATION.md` and `ShadecodeStudent.sln`. Neither referenced project directory nor either project file exists in this branch. GitHub code search also returned no matching `Shadecode.Student.Core` project source in this repository.

This is a broken native Windows foundation, not merely a missing CAS adapter. Implementing sync into nonexistent project files would require inventing the Windows application architecture and dependencies. Restore or establish the actual Windows app/core projects first, then integrate the shared contract.

## Recommended implementation sequence

1. Restore or create the Windows native solution projects as a separately reviewed foundation task. Confirm target framework, app model, package identity, local storage, authentication and test strategy before writing the sync adapter.
2. Add Android Room fields and migration for server revision, base revision, operation ID, pending state and conflict snapshot. Keep the existing account-scoped database boundary.
3. Add an Android authenticated Supabase RPC adapter that calls the same CAS functions as the web client. Persist the operation before sending; retry with the same operation ID; acknowledge only the exact sent snapshot; preserve both sides on conflict.
4. Add deterministic Android unit/instrumentation tests for first insert, idempotent retry, stale-base conflict, newer-local-edit-during-flight, account switching and submitted terminal state.
5. Add equivalent Windows persistence, API and tests after its project structure exists.
6. Validate the SQL migration and concurrency tests against a disposable database before enabling any native sync. Do not apply the migration to production as a substitute.
7. Complete two-device end-to-end validation before describing cross-device sync as supported.

## Release gates that remain

- CAS SQL migration not applied or executed against a disposable database.
- Android native CAS adapter not implemented.
- Windows project files are missing from the current branch.
- Windows native CAS adapter not implemented.
- Two-device authenticated end-to-end validation not completed.
- Cross-device deletion remains unsupported; the existing local delete/tombstone path does not delete the cloud row.

## Verification notes

The findings above were checked against the repository tree and source files on the stated branch. This document records a source-tree audit only. It does not claim that either native app was built, run on a device, or tested in an emulator.
