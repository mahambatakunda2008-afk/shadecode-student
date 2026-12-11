# Shadecode Service and Infrastructure Inventory

**Inspection date:** 2026-12-11  
**Status:** Operational inventory; deployment and recovery work in progress  
**Purpose:** Keep the complete Shadecode product and infrastructure surface in scope during the portability migration.

This inventory records what exists and what is known. A deployment marked READY is not proof that the public application is currently reachable. A code repository is not proof that a service is configured. Unknown values must be verified rather than guessed.

## 1. Product and repository inventory

| Product/service | Source repository | Runtime / current architecture | Data and external dependencies | Current status |
|---|---|---|---|---|
| Shadecode main website | `mahambatakunda2008-afk/Shadecode` (private) | Next.js App Router, TypeScript, React 19; Node 26 declared; npm lockfile; no portable Docker target yet | OpenAI Responses API, Gemini, Ambassador Supabase Edge Function, scheduled ambassador review | Latest Vercel production deployment reports READY and Vercel commit check success. No alternate-host deployment yet. |
| Shadecode Student / Cortex OS | `mahambatakunda2008-afk/shadecode-student` (public) | Next.js standalone, Node 24 container; ARM64 and x86-64 smoke workflows | Supabase Postgres/Auth/Storage, AI provider routing, Sentry, WhatsApp, scheduled outbox processing | Both container architecture smoke tests passed. Latest production commit `1bb3e69` reports Vercel status success and its production deployment is READY. A separate Vercel check failure was observed on the portable branch commit `ab042ca`; it is not the current production commit. Public HTTP reachability has not been independently verified. Alternate-host release not yet published/deployed. |
| Idea Vault standalone product | `mahambatakunda2008-afk/idea-vault` (public) | Next.js 16.2.4, React 19, TypeScript; no portable container target yet | Dedicated Supabase project `kaqqzslcnkhktlfiuwcu`; Auth, Postgres, private Storage | Latest Vercel production build failed TypeScript checking in `app/dashboard/actions.ts`: generated Supabase types infer `vault_workspaces` insert values as `never`. |
| Shadecode product pages / SCS / Teacher surfaces | Main Shadecode website repository | Product and marketing routes currently live in the main Next.js application | Some surfaces are front-end/product pages; do not assume a separate production backend exists for every surface | Must distinguish implemented backend capabilities from product-page prototypes during verification. |

## 2. Vercel project inventory

The linked Vercel team currently exposes four projects:

| Vercel project | Source | Latest recorded production state | Notes |
|---|---|---|---|
| `shadecode` | `Shadecode` | READY; latest Vercel commit check success | Main website. Vercel project metadata reports `live: false`; verify public HTTP reachability independently. |
| `shadecodestudent` | `shadecode-student` | READY; latest Vercel commit check failure | Build log ends with “Deployment completed”; the Vercel status check points to an account deployment-blocked notice. Do not treat READY alone as proof of current public service. |
| `idea-vault` | `idea-vault` | ERROR | TypeScript failure described above. |
| `idea-vault-kee6` | `idea-vault` | ERROR | Duplicate Vercel project linked to the same Idea Vault repository and recent commits. Do not delete or disconnect until ownership, domains, environment and purpose are confirmed. |

The project metadata returned `live: false` for all four projects. This field is recorded as provider metadata only; it is not independently interpreted as an HTTP outage. Check current URLs, deployment aliases and authenticated user journeys before declaring a service online or offline.

## 3. Student data and recovery scope

The 2026-12-11 read-only Student inventory recorded:

| Component | Recorded state |
|---|---:|
| PostgreSQL | 17.6.1.104 (engine 17), region `eu-west-1` |
| Auth users | 80 |
| Auth identities | 80 |
| Public tables | 121 |
| Storage buckets | 4, all private |
| Storage objects | 58 |
| Storage object bytes | 40,462,742 |
| Supabase Edge Functions | 0 |
| Applied migrations | 200, latest `20261210114823` |

The populated Storage bucket is `past-papers` (58 objects, approximately 40.46 MB). The other recorded buckets are currently empty. Re-query the source immediately before any final export or migration.

The encrypted backup workflow has been upgraded to export roles, application schema/data, and separate Auth schema/data files. A previous encrypted archive was decrypted and its archive contents listed, but that does not prove a database restore. A fresh v3 archive and isolated restore test remain mandatory. Storage object bytes, Auth provider settings, JWT/signing keys, SMTP, webhooks, scheduled jobs and platform configuration have separate recovery procedures.

See:
- `docs/architecture/DATABASE_BACKUP_RESTORE_RUNBOOK.md`
- `docs/architecture/PORTABLE_HOST_ENVIRONMENT_MATRIX.md`

## 4. Runtime integrations and scheduled work

### Shadecode Student

The portable environment matrix records code-level variables and operational requirements. At minimum, the migration must preserve:

- Public Supabase URL and anon/publishable key as build-time public configuration.
- Supabase service-role key as a runtime-only secret.
- AI provider keys and fallback configuration.
- `CRON_SECRET` for `/api/internal/process-exam-outbox`.
- WhatsApp webhook verification token and app secret.
- Sentry DSN and any build-time source-map upload credential.
- Auth callback/redirect URLs, secure cookies and final domain settings.

The Student outbox processor must be scheduled independently on a non-Vercel host. Vercel cron configuration does not transfer automatically. The process-local in-memory rate limiter is not a global security boundary across multiple replicas; replace it with a shared atomic backend before horizontal scaling.

### Main Shadecode website

Source inspection identified:

- `OPENAI_API_KEY` for Idea Analysis.
- `GEMINI_API_KEY` for ambassador AI review.
- `AMBASSADOR_ADMIN_SECRET` for protected ambassador administration and signed internal triggers.
- `CRON_SECRET` for `Authorization: Bearer <CRON_SECRET>` on the scheduled queue GET route.
- Supabase Edge Function endpoint for ambassador applications and review records.
- Vercel schedule `ambassador-ai-review-retry`, every 15 minutes in `Africa/Harare`, calling `/api/student-ambassadors/admin/ai-review/queue`.

The schedule must be recreated on the replacement platform with authentication, retries, overlap protection and monitoring. Do not expose the admin secret in client code or image build arguments.

The contact API currently logs submitted messages and returns success; it is not evidence of email delivery or durable contact-message storage. Treat this as a separate product-functionality gap, not a hosting migration feature.

### Idea Vault

- Uses its own Supabase project, separate from Student.
- Uses email magic-link sign-in and a private attachment bucket.
- Its README requires correct Auth Site URL and callback allowlist configuration.
- Preserve its own database, Auth configuration, Storage objects, and URL callbacks independently from Student.
- The Vercel build currently fails before deployment due to a missing or incomplete generated database type for `vault_workspaces`. Fix and verify the type/schema contract before building its portable image.

## 5. Domain, DNS and external compute

As of this inspection:

- `shadecode.co.zw` was in a WebZim checkout for US$2 / one year, but no completed registration or registrar confirmation had been recorded.
- Cloudflare is the intended DNS/CDN/TLS/security provider, but no account, zone, DNS records or credentials have been confirmed.
- OCI Always Free A1 is a candidate compute host, not a provisioned server. No OCI account, VM or home region has been confirmed.
- No alternate external hosting credentials or production host have been confirmed.
- Supabase remains the current canonical Student data/auth service until a separately tested migration is approved.
- Cloudflare R2 is a candidate encrypted-backup/object-copy destination; no bucket or credentials are configured.

Do not change nameservers, DNS, database endpoints or webhook callbacks until a replacement deployment passes staging verification and a rollback route is recorded.

## 6. Release order

### Immediate: restore dependable service

1. Verify which current public URLs still answer real HTTP requests. Do not rely only on Vercel's READY field.
2. Keep the main Shadecode website on its latest successful deployment if it remains reachable; do not disturb a working service during the Student migration.
3. Publish the Student OCI image using the manual GHCR workflow and pin the immutable commit tag.
4. Confirm the target compute account, region, capacity, firewall, HTTPS and monthly cost before provisioning.
5. Deploy Student to a temporary hostname and inject runtime secrets through the host's secret store.
6. Verify login/session refresh, Learn, Verify, Exam Sim, past-paper storage, AI routing, PWA/offline queue, WhatsApp and scheduled outbox processing.
7. Switch Student traffic only after end-to-end checks pass. Keep Vercel and the previous data endpoint available as rollback references.
8. Recreate DNS and the final domain only after registrar confirmation and Cloudflare zone setup.

### Next: restore Idea Vault and complete portfolio portability

1. Repair the `vault_workspaces` generated database type/schema mismatch.
2. Run typecheck, lint, tests and production build.
3. Determine why both Vercel Idea Vault projects exist; preserve both until their domains and environment settings are understood.
4. Add standalone container and multi-architecture smoke tests.
5. Publish an immutable GHCR image and deploy against its own Supabase project.
6. Verify magic-link callback, private attachment storage, RLS and idea/project CRUD.

### Then: portable main website

1. Add standalone output and a Node 26-compatible container without changing the current working Vercel deployment.
2. Add a health endpoint and multi-architecture container smoke tests.
3. Add a manual immutable GHCR publish workflow.
4. Recreate OpenAI/Gemini/admin secrets, Supabase Edge Function access and the 15-minute ambassador retry schedule.
5. Verify contact, Idea Analysis, ambassador apply/assessment/admin/review workflows and all public SEO routes.
6. Deploy to an alternate host and switch traffic only after verification.

## 7. Do not lose or silently change these

- Separate Supabase projects and user data for Student and Idea Vault.
- Student's existing 80 Auth users and identities.
- Student's 58 past-paper Storage objects.
- Existing learning evidence, mastery and offline outboxes.
- WhatsApp webhook and its signature verification.
- Student exam outbox processing and `CRON_SECRET`.
- Ambassador application Supabase Edge Function and 15-minute retry schedule.
- OpenAI and Gemini integrations.
- Sentry monitoring and source-map handling.
- Domain registration, DNS, SSL and email configuration.
- Existing Vercel deployments as rollback references until alternate hosts are verified.
- Duplicate Idea Vault Vercel project metadata until its purpose is established.

**Rule:** No provider cutover is complete until the product, its data, identity, storage, scheduled work, integrations, monitoring and rollback have all been verified independently.
