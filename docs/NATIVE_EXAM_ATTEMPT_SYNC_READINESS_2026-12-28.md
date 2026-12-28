# Native Exam Attempt Sync Readiness

Date: 2026-12-28
Audit branch: `feat/offline-integration-inventory`
Web CAS implementation: PR #757
Windows native foundation: PR #717, branch `feat/windows-kmp-foundation`

## Shared server contract

The web client now has a server-revision compare-and-swap (CAS) protocol exposed through `/api/exam-attempt-sync`. The database migration and SQL regression tests are committed in PR #757, but the migration has not been applied to any database. Native clients must not be described as cross-device synced until their adapters and database validation are complete.

## Android audit

The Android app is a Kotlin/Jetpack Compose client. Its local exam-attempt storage currently has these properties:

- `NativeExamAttemptEntity` stores one current attempt per account because `accountId` is its primary key.
- The Room database is currently version 10.
- `NativeExamAttemptStore` reads, writes and clears the local snapshot, but does not persist a server revision, CAS base revision, durable CAS operation ID, conflict snapshot, or cloud-sync status.
- `NativeApi` already has authenticated Supabase REST and Edge Function request infrastructure. The native client routes directly to Supabase and does not depend on a Next.js/Vercel runtime.

A correct Android adapter requires a Room schema migration that preserves existing attempts and history, followed by durable operation persistence, authenticated CAS calls, conflict recovery and tests. The one-attempt-per-account model also needs an explicit product decision before expanding to multiple simultaneous attempts.

## Windows audit: important branch distinction

The earlier source-tree check was performed on `feat/offline-integration-inventory`, where `windows/ShadecodeStudent.sln` references two missing C# project files. That finding is accurate for that branch, but it does **not** mean the Windows native application is absent from the repository.

The actual Windows client already exists on the separate native development line:

- PR #717: `feat/windows-kmp-foundation`, based on `main`.
- The implementation uses Kotlin Multiplatform and Compose Desktop, not the orphan C# solution.
- The Gradle root is `android/`; it includes `:app`, `:shared` and `:windowsApp`, with `:windowsApp` mapped to `windows/app`.
- The desktop client has its own JVM/Compose UI, learner-scoped SQLite persistence, authenticated Supabase session/API layer, DPAPI-protected refresh credentials and MSI/EXE packaging.
- Later Windows work is stacked on this foundation, including narration and installer validation PRs. Do not replace this work with a newly invented C# app.

The C# `windows/ShadecodeStudent.sln` on the offline-inventory branch is therefore an orphan/stale project reference, not the authoritative Windows architecture. Do not copy it into the Kotlin native line or use it as the basis for a new Windows app.

## Integration sequence

1. Keep PR #757 focused on the web CAS protocol and its database contract. Its branch currently does not contain the native Windows foundation.
2. Once the CAS migration and shared RPC contract are accepted and validated on a disposable database, create a dependent Windows CAS adapter change from the current Windows foundation head. Use the existing SQLite and authenticated Supabase infrastructure; do not call the Next.js route from the native desktop app.
3. Add Android Room fields and a versioned migration for server revision, base revision, durable operation ID, pending state and conflict snapshot. Keep the existing account-scoped boundary.
4. Add authenticated native RPC adapters that use the learner's access token and the same CAS functions as web. Persist each operation before sending; retry with the same operation ID; acknowledge only the exact snapshot sent; preserve both sides on conflict.
5. Add deterministic tests for first insert, idempotent retry, stale-base conflict, newer-local-edit-during-flight, account switching and submitted terminal state on both native platforms.
6. Validate the SQL migration and concurrency tests against a disposable database before enabling native sync. Do not apply it to production as a substitute.
7. Complete authenticated two-device end-to-end validation before describing cross-device sync as supported.

## Remaining release gates

- CAS migration passed the disposable PostgreSQL 17 migration and SQL contract workflow. Production application remains intentionally pending.
- Android native CAS adapter and Room migration not implemented.
- Windows native CAS adapter not implemented on the Kotlin/Compose Desktop foundation.
- The orphan C# solution references missing project files on the offline-inventory branch; it is not the selected Windows application architecture.
- Authenticated two-device validation not completed.
- Cross-device deletion remains unsupported; the existing local delete/tombstone path does not delete the cloud row.

## Verification notes

This is a source-tree and branch-architecture audit. It confirms that the native Windows foundation exists on a separate branch and that the offline-inventory branch contains an orphan C# solution reference. It does not claim that a new native CAS adapter was built, that the SQL migration was executed, or that either app passed physical-device acceptance.


### Disposable database validation (2026-12-28)
- Added `.github/workflows/exam-attempt-sync-cas.yml`, triggered by pushes to this feature branch and manual dispatch.
- Added `supabase/tests/fixtures/exam_attempt_sync_cas_schema.sql`, a minimal disposable authentication fixture. It does not load production data or credentials.
- The workflow applies `20261228020000_exam_attempt_server_revision_cas.sql` to PostgreSQL 17, then runs `supabase/tests/exam_attempt_sync_cas.test.sql`.
- SQL contract coverage includes revision-1 first write, exact retry idempotency, changed-payload idempotency-key rejection, stale-base conflict without overwrite, submitted terminal state, owner identity validation, account-scoped restore, and denial of direct authenticated table writes.
- GitHub Actions run `52211511881` passed the initial migration/test execution. Run `52211527967`, which includes the account-scoped restore assertion, also completed all contract steps successfully.
- This validates the SQL migration and contract in a disposable PostgreSQL environment. It does not replace a full Supabase preview environment, Supabase security/performance advisor review, production migration, native client integration, or authenticated two-device acceptance.
