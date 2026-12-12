# Cortex Local-First Architecture

Status: implementation plan for the `infra/netlify-staging` branch; file-backed SQLite/OPFS is under a staged technical spike  
Scope: Shadecode Student / Cortex OS  
Principle: the learner's device is the primary data plane. Network services are optional capabilities, not prerequisites for core study workflows.

## Existing foundation

The current application already has:
- IndexedDB-backed `shadecode-local-first` records, operations, metadata and conflicts.
- IndexedDB-backed offline lessons, notes, quizzes, progress, tasks and subjects.
- A local operation log with device IDs, per-device sequence numbers and Lamport clocks.
- A retryable mutation queue and authenticated sync relay.
- Local learner identity and profile caching.
- Export/import bundle primitives, including encrypted bundle types.

Do not introduce a parallel database or replace these systems without a migration plan.

## Target architecture

### 1. Local data plane
- The current structured data foundation is IndexedDB. The proposed target is a SQLite database file in OPFS, subject to the technical spike and acceptance tests in [ADR: File-backed local workspace](./adr-file-backed-local-workspace.md). Do not switch the canonical store until the spike proves browser compatibility, worker lifecycle, multi-tab safety, performance and migration correctness.
- OPFS is browser-private storage, not a user-visible folder. User-controlled backups and exports remain a separate feature.
- Cache Storage / service worker caches are for app shell and downloadable static assets, not the source of truth for editable student records.
- localStorage is restricted to tiny bootstrap preferences and non-sensitive pointers. Migrate profile and other durable structured records into the chosen canonical local database.
- Use explicit repository APIs. UI components must not write directly to storage engines.
- Every write must be committed locally before any network request is attempted.

### 2. Domain records
The canonical local database must support user/device-scoped records for:
- learner profile and preferences;
- subjects, curriculum and study plans;
- notes, bookmarks and learning resources;
- lesson content, progress and checkpoints;
- quizzes, assessment attempts and exam simulations;
- tasks, timetable, focus sessions and goals;
- achievements, insights and learning history;
- pending submissions and sync metadata.

Each record has a stable ID, owner scope, schema version, update timestamp, device ID and sync revision. Keep domain-specific validation at repository boundaries.

### 3. Reliable persistence
- Save answers and edits incrementally, with debouncing only for high-frequency text input.
- Use atomic database transactions for a record and its corresponding operation-log entry, regardless of the selected storage engine.
- Handle quota errors, blocked upgrades, unavailable storage and private-browsing restrictions without losing the in-memory working state.
- Request persistent storage where supported, but never assume the browser grants it.
- Expose storage health and estimated usage to the app without alarming users during normal operation.

### 4. Sync as an optional transport
- Core reading, writing, studying, practice and review must work without authentication or network.
- Sync is opt-in/available when a learner signs in and a remote service is configured.
- Keep the local operation log as the source for outbound changes.
- Use idempotency keys, revision checks, retry backoff and explicit conflict records.
- A missing provider must disable sync gracefully, not break app rendering or local writes.
- Never treat a local device identity as proof of remote account ownership.
- Never silently discard local records after sign-out or account changes.

### 5. Portability and recovery
- Provide a versioned export/import format for a learner's workspace.
- Support encrypted exports using a user-held passphrase.
- Validate bundle ownership, schema version and record integrity before import.
- Import must be transactional or safely resumable, and must never overwrite another learner's data.
- Explain that device-local data can still be lost if browser storage is cleared or the device is lost. Offer export and optional remote backup.

### 6. Provider boundaries
Supabase or another provider may supply account authentication, optional backup/sync, shared school resources and server-authoritative workflows. It must not be required for local study workflows.
AI providers remain separate from learner data persistence. Cortex must continue to work in traditional mode when AI providers are unavailable.

## Implementation sequence

1. **Audit and baseline:** inventory every durable student-data write/read, identify localStorage, IndexedDB, direct Supabase dependencies and existing migrations. Add tests before changing behavior.
2. **Storage core:** complete the SQLite/OPFS technical spike. If it passes, consolidate access behind typed repositories and migrate additively from existing IndexedDB databases. If it fails, retain IndexedDB as canonical and improve its repository, transaction, quota and storage-health layers.
3. **Data coverage:** migrate profile/preferences and remaining durable learning records into canonical local repositories. Preserve existing data through additive migrations.
4. **Offline correctness:** verify that each core workflow can create, edit, close, reopen and recover data with network disabled and no Supabase configuration.
5. **Sync isolation:** make sync initialization/provider access lazy. Missing credentials must not throw during app startup, prerender or local-only usage.
6. **Portability:** harden export/import and add encrypted workspace backup/restore tests.
7. **Verification:** test multi-user isolation on shared devices, interrupted writes, schema upgrades, quota failures, duplicate sync, conflicts, offline restarts and browser reloads.

## Non-negotiable safety rules

- Staging branch only until the full test matrix passes.
- No destructive database migrations or clearing legacy stores.
- No production credentials in staging.
- No user data deletion on sign-out, missing session or provider outage.
- No claim that browser storage is permanent or equivalent to a user-controlled filesystem.
- No paid service requirement for the core local-first experience.

## Definition of done

A learner can open Shadecode Student, create and edit notes, complete lessons and assessments, save progress, close the browser, reopen the app and continue with the network disabled and no remote provider configured. Their data remains isolated from other device users, exportable, and recoverable through a documented backup path. Optional sync can later reconcile changes without losing local work.
