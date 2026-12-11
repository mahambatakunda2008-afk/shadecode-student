# Provider-independent backend architecture

Status: target architecture, staged implementation. No production services or data have been moved.

## Core decision

Shadecode should own its application contracts and data portability, not duplicate every transaction across unrelated vendors.

A native Android/iOS/desktop client, the web client and future desktop applications should all use the same authenticated application API. They should not contain database credentials or independently write to several database providers.

The backend should have one authoritative writer for each data domain. Redundancy comes from database-native replication and independently verified backups, not application-level dual writes.

## Target shape

```text
Web app       Android app       Desktop app
    \              |                /
     \             |               /
      ---- Authenticated Shadecode API ----
                    |
          Domain/service contracts
                    |
       +------------+-------------+
       |            |             |
    Identity     Learning       Files
     adapter     data adapter   adapter
       |            |             |
    Auth/OIDC    PostgreSQL    S3-compatible
       |            |          object storage
       +------------+-------------+
                    |
             Durable job worker
                    |
        Backup, restore and replication
        to independent failure domains
```

This is a target boundary, not a claim that the current repository already has all these adapters. The current app is still materially coupled to Supabase clients, Auth, Storage and database RPCs.

## Domain boundaries

### Identity and sessions

Contract responsibilities:
- Sign up, sign in, sign out, refresh and recover sessions.
- Resolve a stable Shadecode user ID.
- Verify identity and authorization on the server.
- Preserve user IDs when migrating providers.
- Support OAuth/email verification and secure cookie/token rotation.

The first adapter remains Supabase Auth. A later OIDC-compatible provider can be evaluated. Do not replace Auth until stable subject mapping, password recovery, MFA, OAuth redirect and session revocation have all been tested.

### Learning and application data

Contract responsibilities:
- User profile and academic context.
- Courses, lessons, quiz attempts and exam submissions.
- Cortex memory, events, projections and recommendation state.
- Teacher content, reviews and invitations.
- Durable outbox and idempotent jobs.

PostgreSQL remains the canonical data model. A provider-neutral PostgreSQL connection is a better portability seam than abstracting every query into a lowest-common-denominator database interface. Keep PostgreSQL-specific constraints, transactions, RLS and functions where they provide correctness.

The first database adapter can continue using Supabase's PostgREST/RPC surface. A second adapter can connect directly to PostgreSQL or expose a compatible API after its behavior is proven. Do not create two independently writable copies.

### Files and object storage

Contract responsibilities:
- Private/public bucket metadata and access policy.
- Signed upload and download.
- Content type, size and ownership checks.
- Object checksums, versioning and retention.
- Export/import and restore.

Keep a small Storage service boundary so the app can later use Supabase Storage or an S3-compatible provider without teaching each screen about provider-specific credentials. Preserve the existing private bucket policies and signed-upload behavior.

### Realtime and offline

Realtime should be an optional delivery channel, not the source of truth. Durable state belongs in PostgreSQL; clients can recover through ordinary API reads and idempotent sync. The current local-first/offline path remains valuable even when the network provider is unavailable.

### Background jobs

Outbox processing, curriculum ingestion, cleanup and scheduled tasks must run in a durable worker/scheduler layer. The worker must support leases, idempotency, retries, dead-letter visibility and monitoring. It must not depend on a particular web host's cron product.

### Rate limiting

Move global limits to a shared atomic service, preferably a PostgreSQL RPC initially because the application already depends on PostgreSQL. Redis is a later option if measured throughput justifies it. Keep process-local limits only as a supplementary per-instance guard.

## Redundancy model

| Layer | Primary | Independent recovery |
|---|---|---|
| Application | Portable container | Source repository, lockfile, reproducible image build |
| PostgreSQL | One primary writer | Encrypted logical backups; later warm standby |
| Object files | One primary object store | Verified copies in independent object storage |
| Identity | One authoritative identity provider | Encrypted configuration export, stable user-ID mapping and documented re-provisioning |
| Secrets | Runtime secret store | Encrypted offline recovery material with controlled custody |
| Jobs | One durable queue/outbox | Database-backed state, retry/reclaim and replay procedures |

A warm standby is not the same as a backup. Replication can copy accidental deletes or corruption. Keep point-in-time or versioned backups with retention and perform restore tests.

## Provider selection rules

A provider is eligible only after:
1. Data export and restore are tested.
2. Auth identities and sessions have a migration strategy.
3. RLS and function behavior are preserved.
4. Storage privacy, signed URLs and object integrity are verified.
5. Latency and failure behavior are measured from Zimbabwe and target user regions.
6. Total recurring cost, egress and backup retention are measured.
7. The operational workload is realistic for the team.

Avoid a vendor-specific feature unless it provides a material benefit and has an exit plan.

## Implementation order

1. Keep Supabase as the current adapter and preserve the production data model.
2. Make the Node application container portable and prove both CPU architectures.
3. Establish encrypted independent backups and a successful restore.
4. Extract provider access behind narrow server-side contracts, starting with object storage and scheduled jobs.
5. Move global rate limiting from process memory to a shared atomic store.
6. Restore a production copy into isolated self-hosted Supabase and compare behavior.
7. Evaluate a direct PostgreSQL adapter and a separate Auth provider only if the operational benefit justifies the migration.
8. Consider warm standby and automated failover after recovery tests and monitoring exist.

## Non-goals

- No dual-write to two unrelated primary databases.
- No database credentials in native/web clients.
- No rushed rewrite of all Supabase calls.
- No claim that self-hosting automatically improves availability.
- No automatic failover before split-brain prevention and data-loss behavior are defined.
- No provider purchase, DNS change or production migration without explicit approval.
