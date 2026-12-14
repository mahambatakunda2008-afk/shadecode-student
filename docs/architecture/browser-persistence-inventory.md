# Browser persistence inventory and migration boundary

- Date: 2026-12-13
- Branch: `infra/netlify-staging`
- Status: Inventory complete; additive workspace mirrors and encrypted backup implemented; legacy IndexedDB migration not started

## Executive finding

Shadecode Student does not currently have one browser database. It has at least three independent IndexedDB databases, localStorage identity/device keys, Cache Storage/service-worker assets, and the experimental SQLite/OPFS prototype. Replacing one database would not make the product local-first and could silently strand or lose student data.

The safe path remains a storage facade and repository-by-repository migration. Additive workspace-owned copies now exist for the Learn draft, lesson notes, lesson progress, and quiz checkpoints/results. Existing IndexedDB databases and account-owned sync remain in place until each domain has an idempotent import, parity checks, backup/restore, and browser acceptance tests.

## Inventory

### 1. `shadecode-local-first` (IndexedDB, version 4)

Source: `src/lib/local-first/db.ts`

Object stores:
- `records`: generic domain records, indexed by `userId`, `entity`, `updatedAt`.
- `operations`: mutation log, indexed by `userId`, Lamport clock, timestamp, device, sequence.
- `meta`: device ID, Lamport clock, per-device sequence metadata.
- `conflicts`: conflict records, indexed by `userId`, entity, creation time.

The `LocalFirstStore` facade supports records, progress, operation queues, conflicts, and version-2 sync bundles. Writes through `mutateRecord` require a non-empty `userId` described as authenticated. This is a blocker for provider-independent guest mutations.

Identity hazard: `getLocalLearnerId()` returns the remembered account ID when signed in and a device-prefixed ID otherwise. That mixes account identity and local workspace identity in one API. Existing tests encode this behavior, so the replacement must include deliberate compatibility and migration work.

### 2. `shadecode-offline` (IndexedDB, version 9)

Source: `src/lib/offline/storage.ts`

Object stores include:
- `lessons`, `notes`, `quizzes`, `progress`, `tasks`, `subjects` (legacy or compatibility stores).
- `lessonsByUser`, `notesByUser`, `quizzesByUser`, `progressByUser`, `tasksByUser`, `subjectsByUser` (owner-scoped stores).

The upgrade path copies records with a verifiable owner from legacy stores into user-scoped stores. Ownerless legacy lesson records are retained but not exposed to authenticated users. Progress delegates to `shadecode-local-first`; notes, quizzes, lessons, tasks, and subjects remain in this database.

Guest-mode blockers: notes, quizzes, tasks, and subjects currently require an authenticated `userId`; lesson ownership uses an `ownerUserId` string but does not establish a separate workspace identity.

### 3. `shadecode-student` (IndexedDB, version 1)

Source: `src/lib/offline/indexedDb.ts`

Object stores:
- `records`
- `mutations`

The helper functions write and read records by bare ID. The shown record shape has no owner/workspace field. This database requires a usage audit before any migration because the simple helpers do not enforce shared-device isolation themselves.

### 4. Other browser persistence

- localStorage keys include `shadecode:active-user-id`, `shadecode:device-learner-id`, and `shadecode:device-id`.
- Service Worker / Cache Storage stores offline app assets and should remain a separate cache concern, not be copied wholesale into the learner database.
- Downloaded papers/assets may use additional storage paths. Their ownership, size, cleanup, and backup requirements must be inventoried separately before migration.

### 5. Experimental `sqlite-wasm` / OPFS

Sources: `src/lib/storage/sqlite.worker.ts`, `sqliteWorkspace.ts`, `sqliteSchema.ts`.

The prototype has a versioned generic `workspace_records` table and `workspace_meta`. Schema version 2 uses `(owner_id, id)` as its primary key and transactionally migrates the version-one table. It is used by additive workspace mirrors for the Learn draft, notes, lesson progress, and quiz checkpoints/results, but it has not replaced their existing account/device repositories. Chromium/OPFS persistence, same-ID cross-workspace isolation, transactional import/rollback, and lock recovery passed in CI run `49276631796`.

## Required identity model

Do not reuse the existing overloaded `userId` as the permanent owner key for local storage.

- `deviceId`: installation/browser-profile identity for sequencing.
- `workspaceId`: stable local partition key, generated locally.
- `learnerProfileId`: selected learner profile inside the local app.
- `accountId`: authenticated remote identity, used only for cloud authorization.

Local reads and writes are scoped by workspace. Cloud sync is separately authorized by verified account credentials. A client-supplied workspace or device ID must never authorize remote access.

## Migration sequence

1. Complete browser OPFS persistence, lock retry/recovery, transaction rollback, quota, corruption, and browser restart tests.
2. Implement typed `StorageDriver` / repository contracts without changing existing data paths.
3. Implement explicit workspace identity and selection, while preserving existing account-keyed namespaces.
4. Add a local-only guest write path to repositories, not a broad fallback that guesses the current user.
5. Migrate one domain at a time, beginning with a small low-risk record type. Use idempotent copy, source/destination counts, hashes or field-level comparisons, and rollback.
6. Keep offline lesson content and large paper/assets on an appropriate blob/cache storage path; SQLite should index metadata and transactional learner state, not automatically absorb large binary assets.
7. Workspace record export/import is implemented as an encrypted `.scbackup` file. It includes workspace-scoped localStorage recovery copies for Learn drafts, lesson progress, and quiz checkpoints/results, but not legacy IndexedDB stores, account/cloud records, operation history, or downloaded binary attachments. Expand backup coverage before retiring any legacy store.
8. After parity tests, use SQLite/OPFS where supported and retain IndexedDB as a tested fallback. Native clients can use a normal SQLite file in app-private storage.
9. Only remove legacy stores after every supported client has verified backup, migration, rollback, and recovery.

## Must-pass acceptance tests

- Guest can create, read, update, and delete local learning records with no Supabase environment variables and no internet.
- Two learner workspaces on the same browser cannot read or mutate one another's records, notes, quizzes, tasks, subjects, progress, operations, conflicts, or backups.
- Reload, browser restart, app update, and worker crash do not silently lose acknowledged writes.
- Lock contention shows a recoverable state; retry creates a fresh worker after the other tab releases the lock.
- Quota exhaustion and OPFS unavailability fall back safely without data loss.
- Workspace backup/import round-trips SQLite workspace records and recognized workspace-scoped localStorage recovery copies; SQLite batch import is atomic and rejects non-empty destinations. Legacy IndexedDB, operation-history, and attachment export remain unimplemented.
- Sign-out preserves local data; account switching never silently changes local ownership.
- Server sync always verifies account authorization independently of local IDs.

## Domain-by-domain migration plan

See [workspace-migration-matrix.md](./workspace-migration-matrix.md) for the source-to-workspace disposition, per-domain migration gates, and the non-destructive implementation order.

## Current safety boundary

SQLite is used only by additive workspace mirrors; legacy repositories and account-owned sync remain authoritative for their existing paths. No legacy IndexedDB store has been deleted, rewritten, or bulk-migrated. The backup does not yet cover legacy IndexedDB, operation history, or downloaded assets. Do not treat the passing Chromium tests as proof that the whole application is provider-independent.
