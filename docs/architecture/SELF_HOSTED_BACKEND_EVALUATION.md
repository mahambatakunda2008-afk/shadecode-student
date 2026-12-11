# Self-hosted backend evaluation for Shadecode

Audit date: 2026-12-11
Status: evaluation only; no new infrastructure has been provisioned.

## Why this is worth evaluating

The current Shadecode Student application already uses PostgreSQL, Supabase Auth, Supabase Storage, Supabase SSR, Realtime-compatible client libraries and database functions/policies. Supabase publishes an official self-hosted Docker Compose distribution. That gives us a route to own the backend runtime without rewriting every Supabase integration into a completely different stack.

This is different from merely moving the Next.js container. It would move the database and supporting Supabase services as well.

Official references:
- Self-hosting overview: https://supabase.com/docs/guides/self-hosting
- Docker deployment and requirements: https://supabase.com/docs/guides/self-hosting/docker
- Restore a managed platform project to self-hosted: https://supabase.com/docs/guides/self-hosting/restore-from-platform
- Copy Storage objects with S3/rclone: https://supabase.com/docs/guides/self-hosting/copy-from-platform-s3
- HTTPS/reverse proxy: https://supabase.com/docs/guides/self-hosting/self-hosted-proxy-https

## Resource reality

Supabase's published minimum for all components is:
- 4 GB RAM
- 2 CPU cores
- 40 GB SSD

Its recommended baseline is:
- 8 GB+ RAM
- 4 CPU cores+
- 80 GB+ SSD

The previously identified Oracle Cloud Always Free A1 candidate offers up to 2 OCPUs and 12 GB RAM when capacity and account eligibility allow. That could meet the minimum CPU and exceed the recommended RAM, but it is below the published 4-core recommended CPU baseline. Disk allocation and I/O performance also need validation. It is therefore a test candidate, not a production-ready guarantee.

If we remove optional services we do not use (for example imgproxy, Edge Runtime or Realtime where proven unused), resource requirements may fall. Do not remove a component until its application dependencies have been audited.

## What self-hosting gives us

- Control over the machine, Postgres instance, database backups and maintenance schedule.
- A standard PostgreSQL database that can be backed up and restored independently.
- The ability to keep the Node application and backend under our operational control.
- Less dependence on one vendor's deployment pause, usage quotas or dashboard.
- A migration path that can preserve much of the existing Supabase client API.

## What self-hosting does not magically solve

Self-hosted Supabase is not the same managed platform with a different bill. Official documentation states that platform-only features such as managed backups/PITR, branching, platform management API and some advanced metrics are unavailable. We would own:
- Server and Docker maintenance.
- OS and service patching.
- Database vacuuming, disk growth, connection capacity and upgrades.
- Security hardening, firewall, HTTPS, secret rotation and access control.
- High availability, backups, off-site copies and disaster recovery.
- Auth email/SMTP, OAuth provider configuration, redirect URLs and operational support.
- Storage object durability and restore.
- Monitoring, alerting and incident response.

Self-hosting is community-supported rather than the managed platform's support model.

## Restore compatibility findings

Supabase documents a supported platform-to-self-host workflow:
1. Export roles using `supabase db dump --role-only`.
2. Export schema using `supabase db dump`.
3. Export data using `supabase db dump --use-copy --data-only`.
4. Restore into a test self-hosted instance.
5. Separately configure JWT/API secrets, Auth providers, SMTP and other settings.
6. Copy Storage objects separately using the Storage S3 protocol and `rclone`.

The self-hosted restore guide says the dump includes database schema, data, roles, RLS policies, functions, triggers and `auth.users`. However, the general CLI reference describes managed schemas such as `auth` as excluded. Treat Auth identity export as an explicit verification gate: inspect the actual dump and prove `auth.users` and `auth.identities` restore correctly before any migration decision. The dump does not transfer Storage object bytes, Edge Functions, JWT/API secrets, Auth provider settings, SMTP configuration or DNS. Managed Postgres 17 and self-hosted service-version mismatches can also require compatibility work. A successful dump is not proof that restore will work.

For Shadecode Student, the restore test must specifically validate all 121 public tables, 232 RLS policies, 71 public functions, 31 SECURITY DEFINER functions, 32 triggers, installed extensions, Auth identities and 58 existing past-paper objects. Those are the point-in-time audit figures from 2026-12-11, not permanent counts.

## Options compared

| Option | Ownership | Operational load | Portability | Current recommendation |
|---|---|---|---|---|
| Portable Node app + current managed Supabase | App runtime only | Low to moderate | App portable, data services still hosted | First migration stage |
| Portable Node app + self-hosted Supabase | App and backend runtime | High | High within Supabase-compatible interfaces | Test in isolated environment |
| Portable Node app + independent PostgreSQL provider | App and primary DB split across vendors | Moderate | High for SQL data, but Auth/Storage still need choices | Viable alternative after dependency inventory |
| Dual-write to two unrelated databases | Multiple writers | Very high | Superficially high, consistency risk | Do not use |
| One primary + verified off-provider backups + tested restore | Primary remains singular; recovery copy independent | Moderate | Strong recovery path | Required regardless of hosting choice |

## Recommended strategy

Do not immediately migrate the live Student database or Auth service.

1. Finish the portable Node application container and prove it runs outside Vercel.
2. Keep the current Supabase project as the canonical production backend during this step.
3. Build and verify encrypted off-provider backups of PostgreSQL and Storage objects.
4. Provision a temporary self-hosted Supabase stack only after the user approves a hosting target and any costs/risks are understood.
5. Restore a copy of production into that isolated stack using the official restore procedure.
6. Test login, user identity preservation, RLS, database functions, paper storage, Realtime (if used), offline sync, webhooks, scheduled jobs and all critical app flows.
7. Compare the self-hosted result with a second option: portable Node app plus an independent managed PostgreSQL provider and explicit Auth/Storage replacements.
8. Select the production target only after measured performance, cost, recovery objectives and operational workload are clear.

## Multi-provider backup design

Use one canonical writer. Keep a second copy for disaster recovery.

Preferred order:
- Primary PostgreSQL instance.
- Encrypted logical/physical backups in storage outside the primary provider.
- Independent object-store copies for all file bytes.
- Periodic restore tests.
- Optional warm standby using PostgreSQL-native replication or durable change-data capture, with replication-lag monitoring and split-brain prevention.

Do not send every user transaction to two independent databases in application code. Partial writes can diverge. If we eventually add a warm standby, use a defined replication and failover design, not two unrelated sources of truth.

## Decision gates before provisioning

- Confirm an actual VM/host with stable capacity, disk, network and public IPv4.
- Confirm recurring costs, egress charges, storage charges and account eligibility.
- Establish RPO and RTO targets.
- Choose independent backup storage and encryption-key custody.
- Verify supported architecture (ARM64/x86_64) for all required Docker images.
- Test Postgres 17 and extension compatibility.
- Decide whether Realtime, Storage, Auth, Edge Runtime, Studio and image processing are actually needed.
- Write restore, failover, patching and rollback runbooks.
- Explicitly approve provisioning and any paid service.

## No production action

This evaluation did not create a VM, new Supabase project, storage bucket, database, replication slot, API key or DNS record. It did not copy or change production data.


## Independent backup object storage candidate: Cloudflare R2

R2 is not a database and is not proposed as the application runtime. It is a candidate destination for encrypted database archives and independent copies of Storage objects.

Cloudflare's current Standard free allowance is 10 GB-month of storage, 1 million Class A operations and 10 million Class B operations per month, with no R2 egress fee. The free allowance applies to Standard storage, not Infrequent Access. Usage above the free allowance is metered.

Cloudflare announced that new pay-as-you-go subscriptions created on or after 2027-01-01 will pay USD 0.0185 per GB-month for Standard storage instead of USD 0.015; existing subscriptions move to the new rate on 2027-03-15. The free allowance is still published separately. This makes R2 a strong low-cost candidate, not a promise of unlimited free storage.

Official pricing: https://developers.cloudflare.com/r2/pricing/
Pricing change notice: https://developers.cloudflare.com/changelog/post/2026-12-08-r2-pricing-update/

A 40.46 MB copy of the current Student past-paper objects would fit comfortably within the published storage allowance by itself. The complete database export, retained history, future uploads and other Shadecode products must be measured before setting retention. Keep the bucket private, use scoped S3 credentials, encrypt database exports before upload, monitor usage, and avoid public bucket access.

R2 is one provider-independent backup destination, not a substitute for a second database or an offline copy. If Cloudflare becomes unavailable, the primary application and database should still run; recovery from R2 would be delayed until access returns. Keep a separate offline copy or a second backup destination for critical recovery material.

No R2 bucket or account has been created as part of this evaluation.
