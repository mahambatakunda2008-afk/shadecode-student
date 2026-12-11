# Shadecode Student infrastructure inventory

Audit date: 2026-12-11
Scope: read-only inspection of the current `shadecode-student` Supabase project and the repository's main branch. No production data or configuration was changed.

## Executive summary

Shadecode Student already has meaningful local-first and offline foundations, but it does not yet have a verified provider-independent platform backup.

The current architecture has several distinct data planes:

1. Supabase PostgreSQL is the canonical shared application database.
2. Supabase Auth provides account identity and sessions.
3. Supabase Storage holds past-paper files and provides a private encrypted-bundle relay.
4. Browser IndexedDB holds offline lessons, papers, local-first records, operations and conflicts.
5. GitHub Actions calls the deployed application to process the exam-completion outbox.
6. The app has no Supabase Edge Functions deployed in the Student project at the time of this audit.

These surfaces must be inventoried and recovered separately. A PostgreSQL dump alone does not restore the Storage objects, browser-only work, Auth configuration, secrets, webhook integrations or scheduled jobs.

## Supabase project facts

- Project: `shadecode-student`
- Project ref: `zczdtffwzkctkxwmvalb`
- Region: `eu-west-1`
- Database engine: PostgreSQL 17.6.1
- Project status at audit: `ACTIVE_HEALTHY`

Read-only catalog inspection returned:

| Surface | Observed count / status |
|---|---:|
| Tables in `public` | 121 |
| Public tables with RLS enabled | 121 |
| Public RLS policies | 232 |
| Public functions | 71 |
| Public SECURITY DEFINER functions | 31 |
| Public triggers | 32 |
| Supabase Edge Functions in Student project | 0 |

All 121 public base tables had row-level security enabled in the catalog query. This does not prove every policy is correct or that every function is safe; the 31 SECURITY DEFINER functions need a deliberate privilege and ownership review before any independent Postgres restore is treated as equivalent.

The installed extensions observed by the read-only SQL manifest are: `pg_stat_statements` 1.11, `pgcrypto` 1.3, `plpgsql` 1.0, `supabase_vault` 0.3.1, `uuid-ossp` 1.1 and `wrappers` 0.6.0. Only installed extensions should be treated as migration requirements; the Supabase extension catalogue also lists available-but-not-installed extensions. The read-only manifest query in `scripts/backup/infrastructure-inventory.sql` was executed successfully against the live Student project and returns the table/RLS, policy, function, trigger, extension and Storage inventory without reading application row contents.

## Storage inventory

Buckets observed:

| Bucket | Visibility | Objects observed |
|---|---|---:|
| `past-papers` | Private | 58 |
| `community-uploads-pending` | Private | 0 |
| `shadecode-backups` | Private | 0 |
| `teacher-media` | Private | 0 |

The 58 objects in `past-papers` total approximately 40.46 MB according to Storage object metadata. This is live product content and must be included in any migration/backup verification. Bucket configuration, object metadata, paths and access policies also need to be preserved.

The other three buckets currently had no rows in `storage.objects` during this audit. Do not infer that a bucket can be deleted; bucket configuration and code references remain part of the application contract.

## Existing local-first backup system

Relevant code:
- `src/lib/local-first/backup.ts`
- `src/lib/local-first/crypto.ts`
- `src/lib/local-first/store.ts`
- `src/lib/local-first/db.ts`
- `src/lib/local-first/types.ts`
- `supabase/migrations/20260813063357_create_local_first_backups.sql`

Observed behavior:

- The client exports a versioned local-first sync bundle containing user-scoped records and operations.
- The bundle is encrypted client-side using AES-256-GCM.
- The encryption key is derived from a user-provided passphrase with PBKDF2-SHA-256 and 250,000 iterations.
- Salt and IV are randomly generated for each encryption.
- The resulting opaque bundle is uploaded to the private `shadecode-backups` bucket at `<user-id>/latest.scsync`.
- Storage RLS policies scope upload, read, update and delete to the authenticated user's folder.
- The client can also download a `.scsync` file for a user-managed backup.

This is a valuable personal-data portability and recovery mechanism. It is not a full platform backup:
- It exports the local-first client data model, not all 121 public database tables.
- It does not back up Supabase Auth users, identities, sessions or provider configuration.
- It does not back up the `past-papers` object bucket or other application file objects.
- It does not capture database functions, triggers, RLS policies, grants, extensions, secrets, edge functions or scheduled jobs.
- The cloud backup bucket had no stored objects at audit time, so the existence of the feature must not be mistaken for proof that user backups currently exist.

Do not remove or replace this feature during the infrastructure migration. It serves a different recovery purpose from server-side database and object-store backups.

## Offline/device data surfaces

The repository has multiple IndexedDB databases/stores:

- `shadecode-local-first`: canonical local records, operation log, metadata and conflicts.
- `shadecode-offline`: cached lessons, notes, quizzes, progress, tasks and subjects.
- `shadecode-offline-papers`: user-scoped paper metadata and PDF blobs, with SHA-256 integrity checks.

These are device-local copies and queues. They are not automatically included in server-side backups. The migration must preserve their current synchronization semantics and must not treat local caches as a second canonical database.

## Authentication and database portability

The app uses:
- `@supabase/ssr` for browser and server session integration.
- `@supabase/supabase-js` for database and storage access.
- A server-only service-role client for privileged server routes.
- A protected-route proxy that verifies Supabase claims.

PostgreSQL table portability is only one part of the move. Auth is a separate product surface. Before replacing Supabase Auth, we need a migration plan for user IDs, password/identity migration constraints, OAuth providers, email delivery, session revocation, JWT signing and cookie behavior. Existing user IDs must remain stable unless there is an explicitly tested identity mapping.

Keep the current Supabase Auth and database intact during the first hosting migration. Do not rotate signing keys or change RLS as part of the runtime move.

## Background jobs and integrations

- Student project currently lists no Supabase Edge Functions.
- `.github/workflows/process-exam-outbox.yml` schedules a request every 15 minutes to `/api/internal/process-exam-outbox` on the deployed application, authenticated by the GitHub Actions secret `CRON_SECRET`.
- The API route, GitHub Actions schedule, secret, retry behavior and idempotency contract must all be moved or retained together.
- Other integrations (AI providers, email, WhatsApp and GitHub) require a separate environment-variable and webhook inventory before cutover.

The separate Shadecode public-site Supabase project is not part of the Student migration. It currently has two active Edge Functions:
- `ambassador-whatsapp-webhook`
- `ambassador-applications`

Do not conflate the public Shadecode project's Supabase resources with the Student project's resources.

## Migration requirements derived from this audit

### Required backup coverage

1. PostgreSQL schema and data, including public tables, relevant non-public schemas, functions, triggers, policies, grants and installed extensions.
2. Supabase Auth identity data and configuration, subject to supported export/import constraints.
3. Storage bucket definitions, policies, object paths, object bytes and object metadata.
4. Secrets and environment-variable names/owners, stored in a separate secret manager, never in the backup repository or image.
5. Scheduled workflows, webhook endpoints, retry/idempotency behavior and external integration configuration.
6. User-level encrypted `.scsync` backups and local-first/offline client compatibility.

### Required restore proof

- Restore PostgreSQL into an isolated target and verify migration/schema versions, table counts, function/trigger presence, RLS enabled state and grants.
- Verify critical domain invariants and selected aggregate counts without exposing personal records.
- Restore all Storage objects and compare object counts, byte totals and checksums.
- Test login, session refresh, protected routes, logout and account recovery.
- Test paper listing/download, offline paper access and local-first backup import/export.
- Test exam completion outbox processing and ensure idempotency prevents duplicate results.
- Test AI, email and WhatsApp integrations using safe test credentials and test endpoints.
- Run a controlled failover and rollback exercise before any production cutover.

## Next engineering sequence

1. Finish the standalone Node container build and smoke test on the migration branch.
2. Build a machine-readable infrastructure manifest (tables, functions, triggers, installed extensions, buckets, workflows, environment-variable names and integrations).
3. Design a repeatable encrypted Postgres backup/export pipeline and separate Storage-object backup pipeline.
4. Restore both into an isolated target and verify them.
5. Only after restore proof, evaluate a second PostgreSQL provider or standby replication.
6. Keep one authoritative writer. Do not dual-write application transactions to independent databases.
7. Keep production DNS, database, Auth and storage unchanged until the user explicitly approves a cutover.

## Safety

This audit was read-only. It did not create a backup, copy production objects, alter RLS, change project settings, or modify any user data. The current inventory is a point-in-time snapshot and must be refreshed before a production migration.
