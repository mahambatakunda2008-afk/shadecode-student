# Shadecode-owned platform architecture

## Decision

Build Shadecode as a portable product platform, not as a product that belongs to one hosting vendor.

The first implementation target remains a portable Node.js container for the existing Student application. This is a low-risk extraction of the current app, not a rewrite. Native Android, desktop and future iOS clients should be added as first-class clients of the same stable backend contracts, not as separate products with separate business logic.

The architecture must tolerate a hosting-provider outage and make database recovery practical. It must not introduce multi-database writes before consistency, failover and restore behavior are proven.

## Architecture shape

```text
 Web / PWA       Android       Desktop       Future iOS
      \             |             |              /
       +------------ HTTPS API / Auth ------------+
                            |
                 Shadecode application core
              (domain rules, permissions, workflows)
                            |
             +--------------+----------------+
             |              |                |
        PostgreSQL       Object store     Job workers
       canonical data   papers/media      AI, extraction,
       and identities   and attachments   sync, scheduled work
             |
       Backup pipeline
             |
       Encrypted off-provider backup storage
             |
       Restore drills + optional standby database
```

The application runtime, database, object storage, background jobs, DNS/CDN and backups are separate replaceable components. No single provider should own all of them.

## Data and database strategy

### One authoritative writer first

Use one canonical PostgreSQL primary for transactional application data. Keep migrations in the repository and use standard PostgreSQL types, constraints, indexes, SQL and migration tooling wherever practical.

Do not dual-write every user action to two independent databases. A network failure between writes can leave divergent records, and a successful response from one provider does not prove the other committed. PostgreSQL's own documentation describes the synchronization and consistency trade-offs between primary/standby, synchronous and asynchronous replication.

### Independent backups

Create encrypted, off-provider backups on a schedule:

- Daily logical database export as a portable baseline.
- More frequent incremental/WAL-based recovery only where the selected database host supports it and the operational cost is justified.
- Separate object-storage backup for uploaded papers, images, generated files and other binary assets. A database dump alone does not back up those objects.
- Backup manifests with timestamp, schema/migration version, checksum, size and completion status.
- Alerts on missed or failed backups.
- Automated restore verification into an isolated disposable database, followed by integrity checks.

A backup is not considered valid merely because an export command completed. It is valid only after a restore test succeeds.

### Secondary provider / standby

After independent backups and restore automation work, evaluate a second PostgreSQL provider as a warm standby or disaster-recovery target. Prefer PostgreSQL-native replication or a durable change-data-capture/outbox pipeline over application-level dual writes.

Document the recovery objectives before enabling standby:
- RPO: maximum acceptable amount of recent data that could be lost.
- RTO: maximum acceptable time to restore service.
- Promotion authority: who or what can promote the standby.
- Split-brain prevention: never allow two writable primaries for the same dataset.
- Reconciliation: how the system verifies the promoted database and handles replication lag.

Asynchronous replication can lose transactions that have not reached the standby at failover. Synchronous replication reduces that risk but adds latency and availability trade-offs. We should select the mode based on measured needs, not assume that two providers means zero data loss.

### Keep Supabase replaceable, not abruptly removed

The current app uses Supabase for more than Postgres: Auth, Storage, Realtime and Edge Functions are part of the platform. PostgreSQL data is portable, but those surrounding services need explicit replacements or compatibility adapters.

For the first migration, retain the current Supabase project and credentials. Make the application container portable first. Then inventory and isolate:
- Authentication and session/cookie handling.
- Database access and Row Level Security.
- Realtime subscriptions.
- File/object storage and signed URLs.
- Edge Functions and webhooks.
- Scheduled jobs and outbox processing.

Do not change production auth, RLS, signing keys, schemas or data during the hosting move.

## Native application strategy

Native apps are a product-channel decision, not a hosting-failover strategy.

- Keep the web/PWA client working.
- Build Android as a native-capable client when offline reliability, device storage, notifications, file access and background sync justify it.
- Consider desktop packaging after the API and offline data contracts stabilize.
- Do not fork business rules into each client.
- All clients use the same versioned API contracts and identity model.
- Local client storage is an encrypted cache / offline queue, not an independent source of truth.
- Every queued mutation needs an idempotency key, user ownership, conflict policy, retry policy and visible sync state.
- Preserve offline access to already-downloaded study materials and safe draft work; reconcile writes when connectivity returns.

A native app cannot rescue a backend that is down. Offline-first client behavior and independently hosted backend infrastructure solve different parts of the problem.

## Provider-neutral application boundaries

Introduce these boundaries incrementally, around real usage rather than a large speculative rewrite:

1. Domain services: learning, exams, papers, progress, tasks, messaging and school communication rules.
2. Repository interfaces: typed operations for domain data, with the current Supabase/Postgres implementation behind them.
3. Identity interface: current Supabase session adapter first; alternative identity provider only after a tested migration plan.
4. Object-storage interface: upload, download, signed access, metadata and deletion.
5. Job interface: durable enqueue, retry, idempotency, dead-letter handling and observability.
6. Provider configuration: environment-driven endpoints and secrets, validated at startup without exposing secret values.

Do not create a generic abstraction for every library. Abstract only provider boundaries that we may realistically replace.

## Operational resilience

- Container image built once and deployable to ARM64 and x86_64 where dependencies support it.
- Health endpoints distinguish process liveness from dependency readiness.
- Automated deployment from a tagged/approved commit, with health checks and rollback.
- Secrets injected at runtime, never committed or baked into images.
- TLS, firewall restrictions, least-privilege database roles and regular OS/runtime patching.
- Centralized structured logs, error reporting, CPU/memory/disk monitoring and uptime checks.
- Rate limits and abuse protection at the edge.
- Scheduled jobs run through a durable scheduler/worker, not a hosting-vendor-only cron feature.
- Export an infrastructure inventory and recovery runbook into the repository.

## Phased implementation

### Phase 1: Escape hatch (in progress)
- Build and smoke-test the existing Next.js app as a standalone Node container.
- Keep the current Supabase database and auth untouched.
- Test on a temporary host and hostname.
- Prove login, cookies, Learn, Cortex, Verify, Exam Sim, paper import, file storage, webhooks, scheduled jobs and PWA behavior.
- Keep Vercel and current DNS unchanged until the alternative is verified and explicitly approved.

### Phase 2: Data safety
- Inventory all tables, buckets, edge functions, cron jobs and external integrations.
- Create versioned backup/export scripts for Postgres and object storage.
- Store encrypted copies outside the database provider.
- Restore into an isolated environment and run data-integrity checks.
- Publish measured RPO/RTO and the restore procedure.

### Phase 3: Provider independence
- Add repository/service boundaries around Supabase-specific access.
- Move scheduled work into a portable worker.
- Remove optional hosting-specific telemetry packages where they are not needed, or make them optional.
- Test the same image and configuration on a second runtime.

### Phase 4: Disaster recovery
- Evaluate a second PostgreSQL provider or self-managed standby.
- Automate replication-lag monitoring and controlled promotion.
- Run a failover exercise and a reverse/rollback exercise.
- Only then describe the system as multi-provider resilient.

### Phase 5: Native clients
- Stabilize API contracts and offline queue semantics.
- Expand the Android client and evaluate desktop packaging.
- Keep one domain model and one authoritative server-side data model.

## Non-negotiable safety rules

- No production DNS cutover without explicit approval.
- No paid provider, billing account, upgrade or recurring service without explicit approval.
- No production database migration, destructive cleanup, credential rotation or provider switch as part of preparation.
- Never log service-role keys, provider secrets, access tokens or private user data.
- Never claim backup coverage until both database records and object files have been restored and verified.
- Keep a tested rollback path until the new hosting environment has proven stable.

## Technical references

- PostgreSQL continuous archiving and point-in-time recovery: https://www.postgresql.org/docs/current/continuous-archiving.html
- PostgreSQL high availability and replication trade-offs: https://www.postgresql.org/docs/current/high-availability.html
- Supabase database backups, including the distinction between database backups and Storage API objects: https://supabase.com/docs/guides/platform/backups
