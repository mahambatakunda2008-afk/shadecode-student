# Supabase authentication and Disk I/O investigation

**Date:** 2026-12-22  
**Project:** `shadecode-student`  
**Status:** CI authentication source strongly attributed; Disk I/O root cause not yet established.

## Findings

### Auth traffic

- Supabase Auth audit logs recorded 216 Pixel 7 user-agent login audit events during the investigated CI burst.
- Edge logs recorded 432 `/auth/v1/token` requests with the same Pixel 7 user agent, across 24 cloud-runner IPs.
- GitHub Actions showed 20 offline-navigation workflow runs in the matching period. The workflow starts a local app at `127.0.0.1:3000`, uses Playwright's Pixel 7 profile, and signs in with E2E credentials.
- This is strong attribution to automated browser testing, not proof of attribution for every individual request.
- Later sampling showed only 35 `/auth/v1/user` requests in the final 32 seconds of the 24-minute observation window, from one runner IP. This is not comparable to the earlier burst.

### CI safeguards committed

- `offline-browser.yml`: one global concurrency group cancels older overlapping offline-navigation runs.
- `offline-browser.yml`, `mobile-layout.yml`, `exam-browser.yml`, and `learn-browser.yml`: authenticated browser tests now read only `E2E_QA_EMAIL` and `E2E_QA_PASSWORD`.
- If those dedicated QA secrets are absent, authenticated production checks are skipped with a warning. The workflows do not fall back to the old `E2E_EMAIL` / `E2E_PASSWORD` secrets.
- GitHub reports all four workflows as active. A repository-wide workflow-file scan found no remaining references to the legacy E2E secret names.
- Dedicated QA credentials have not yet been configured or verified. The old secrets have not been deleted; they are no longer referenced by these four workflows.

### Database observations

At the 2026-12-22 13:05 UTC sample:

- Project status: `ACTIVE_HEALTHY`; PostgreSQL 17.6.1.
- Database block cache hit ratio: approximately 99.999%.
- `pg_stat_database` reported 800,642,431,373 cumulative temporary bytes (about 746 GiB) and 279,385 temporary files.
- Important: database statistics were last reset on 2026-03-30. These are cumulative counters, not today's Disk I/O consumption or the Supabase dashboard's Disk I/O balance.
- `pg_stat_statements` statistics were last reset on 2026-04-17. The statements currently retained there account for about 9.9 GiB of temporary writes across 42 statement entries, which does not explain the full database-level counter.
- No PostgreSQL log entries containing `temporary file` were found in the 24-hour log window.
- The two highest temporary-write curriculum aggregation statements each appear once in `pg_stat_statements` (about 73 seconds / 50 seconds). Their SQL text was not found in the current application source. Do not treat them as recurring application traffic or change production curriculum queries based on these entries alone.
- Logged cancellations in the 24-hour window map to Supabase Auth user/session lookups and a Realtime subscription insert; those statements show no temporary writes in `pg_stat_statements`.
- Project remains healthy at the time of sampling. No student records, authentication credentials, or database rows were modified during this investigation.

## Remaining work

1. Create a dedicated QA user in Supabase Auth and configure GitHub Actions repository secrets `E2E_QA_EMAIL` and `E2E_QA_PASSWORD`. Do not put the password in source control or chat.
2. Remove the old `E2E_EMAIL` and `E2E_PASSWORD` repository secrets after confirming no other workflows or environments use them.
3. Inspect the actual Supabase dashboard Disk I/O metric over the warning period. Database cumulative temporary-write counters are not a substitute for that metric.
4. If Disk I/O remains elevated, capture time-bounded PostgreSQL query activity and correlate it with the dashboard before changing indexes, policies, cron jobs, or application queries.

## Relevant commits

- Offline workflow serialization: `bdb02f661ea74d9cb445c077d315e139acb86199`
- Global offline concurrency: `bdb02f661ea74d9cb445c077d315e139acb86199` (supersedes the earlier per-PR group)
- QA-only E2E credentials: `f7b04b692761491cb8f20ba4e3d0d5c7d5bd1627`, `c07aa44c0bbc0b4643971485f5f88c5194e964fa`, `30dc7998092c52b350e5fad75922c31dd596a758`, `96653dfae263a8c3b45a8fc37e443e9a68c8eec8`, and mobile condition correction `fcb07261f896bdbe4745c2921444c2f3cc32ec95`.


## Follow-up verification — 2026-12-23 07:21 UTC

- The repository commit `45b2cd340a19ec80ce3117ffcf88d0642513f096` has successful `CI` and `Android App` workflow runs. The CI run's typecheck, lint, tests, build, and database contract jobs completed successfully. This does not yet prove the four authenticated browser workflows run with the new QA secrets.
- Rechecked the offline-navigation and mobile-layout workflow definitions: both reference only the dedicated `E2E_QA_EMAIL` / `E2E_QA_PASSWORD` secrets for authenticated checks. Offline navigation has a single global concurrency group.
- Project status remains `ACTIVE_HEALTHY`.
- At 2026-12-23 07:21 UTC, `pg_stat_database` reported 805,501,133,159 cumulative temporary bytes and 281,239 temporary files, with 99.99927% block cache hit ratio. Compared with the 2026-12-22 13:05 UTC sample, this is an increase of about 4.86 GB and 1,854 files over approximately 18 hours. Both snapshots are cumulative counters since 2026-03-30, not the Supabase dashboard Disk I/O metric.
- The 24-hour unified log sample contained 63,609 edge, 13,656 Auth, 3,465 PostgreSQL, 1,451 function, 1,435 PostgREST, 1,358 function-edge, 360 Auth-audit, and 130 Realtime entries. No log attributes contained the phrase `temporary file`. This is absence of matching log text, not proof that no temporary I/O occurred.
- A current `pg_stat_activity` sample showed 13 idle client sessions, 2 extension sessions, and 1 active session; no wait event was reported for the active session.
- The highest retained temporary-write statements still include curriculum aggregation statements with one call each (about 73s and 50s). Other high entries include catalog/metadata queries. The one-call curriculum entries are not evidence of recurring production workload; do not rewrite or index production tables based on these statistics alone.
- Supabase's current issue checks also report warnings for leaked-password protection being disabled, 110 RLS init-plan findings, 27 authenticated-callable SECURITY DEFINER functions, one extension in the public schema, and 9 multiple-permissive-policy findings. These are separate review items, not established causes of the Disk I/O warning. Do not bulk-revoke function grants or rewrite RLS policies without reviewing each function's intended access contract.
- No production schema, policies, student data, user credentials, or application query behaviour were changed during this follow-up.

### Current blocker

The actual Disk I/O usage/budget chart for the warning period is still not accessible through the connected database telemetry. A screenshot or exported time-series from the Supabase dashboard is required to identify whether the warning tracks temporary writes, reads, or another I/O source. Until then, avoid speculative production optimisations.
