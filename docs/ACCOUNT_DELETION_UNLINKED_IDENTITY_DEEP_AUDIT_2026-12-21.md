# Unlinked Identity Deep Audit

**Audit date:** 2026-12-21  
**Target:** Active ShadeCode Student Supabase project  
**Branch:** `integration/account-erasure-clean-main`  
**Purpose:** Record a bounded read-only review of un-FK identity columns, their table structures, RLS policies, and live row counts.  
**Status:** Evidence only. This document does not authorise production DDL, account freezes, deletion, Storage operations, or worker activation.

## Scope and safety

The audit queried catalog metadata, aggregate row counts, RLS policy definitions, and table grants. It did not select user UUID values, names, message bodies, feedback text, prompt contents, or other row-level personal data. No production state was changed.

The inspection covered:
- `daily_focus`
- `exam_logs`
- `generated_course_drafts`
- `insights_archive`
- `learning_events`
- `platform_channel_identities`
- `platform_channel_link_codes`
- `platform_channel_message_receipts`
- `revisions`
- `topic_mastery`
- `user_careers`
- `user_cortex`
- `community_uploads`
- `curriculum_verification_events`

## Live aggregate counts

| Table | Rows | Notes |
|---|---:|---|
| daily_focus | 0 | UUID user_id, no direct Auth FK |
| exam_logs | 0 | user_id is TEXT; prompt and exam_text columns exist |
| generated_course_drafts | 0 | UUID user_id and approved_by; draft/result JSONB |
| insights_archive | 0 | Nullable UUID user_id; content and metadata fields |
| learning_events | 2 | UUID user_id; metadata JSONB |
| platform_channel_identities | 0 | UUID user_id plus external_user_id text and metadata JSONB |
| platform_channel_link_codes | 0 | UUID user_id and code_digest |
| platform_channel_message_receipts | 0 | Nullable UUID user_id, external_user_id, response_text |
| revisions | 0 | UUID user_id; content, flashcards and questions |
| topic_mastery | 6 | UUID user_id; learner performance and retention metrics |
| user_careers | 0 | UUID user_id and career_id |
| user_cortex | 0 | UUID user_id; legacy Cortex progress |
| community_uploads | 3 | contributor_id, file_path, moderator_id/notes, status |
| curriculum_verification_events | 1 | reviewer_id UUID without FK; notes and evidence JSONB |

Counts are a snapshot, not a retention or ownership policy. Zero rows do not make a table safe to omit from future account deletion.

## Ownership and disposition analysis

### Personal learner state

The following are strong candidates for exact-account deletion after source writer and dependency review:
- `daily_focus.user_id`
- `learning_events.user_id`
- `revisions.user_id`
- `topic_mastery.user_id`
- `user_careers.user_id` (delete the association, not the shared career catalogue)
- `user_cortex.user_id` (preserve the existing rule that unscoped legacy Cortex memory is never attributed to the active account)

`generated_course_drafts` needs a split disposition: delete a departing user's unpublished/private draft and private payload, but preserve another user's draft if the departing account appears only as approver. The `approved_by` reference has no FK and needs explicit neutralisation and approval-history rules. Inspect `generated_course_approvals` as a separate child table before finalising the graph.

`insights_archive` needs payload review. Its content and metadata may contain derived personal learning information even when its owner UUID is removed. Do not treat owner nulling as anonymisation without a payload-level test.

### External platform linkage and message receipts

The platform-channel tables represent account linkage and inbound/outbound processing state, not merely generic analytics:
- `platform_channel_identities` links an internal UUID to an external platform user ID and role/status.
- `platform_channel_link_codes` stores a digest and expiry/usage state for account linking.
- `platform_channel_message_receipts` stores external user/message IDs, response text, delivery state, and a nullable internal user UUID.

Proposed handling:
1. Revoke unused link codes for the departing account.
2. Unlink the exact external identity using the verified internal account mapping.
3. Remove or redact account-linked receipts and response text according to a documented operational/safeguarding retention policy.
4. Do not delete external provider accounts or other users' messages unless the provider API and account ownership prove that action is authorised.
5. Ensure stale webhook retries cannot recreate identity or receipt rows after the account is frozen.

All three tables currently have explicit deny policies for anon/authenticated data API access. The deletion service must use a narrow service-side operation and must not expose these tables to clients merely to support deletion.

### Text-keyed exam history

`exam_logs.user_id` is TEXT, not UUID, and the table stores `prompt` and `exam_text`. The current table has an explicit deny policy for anon/authenticated data API access. The deletion manifest needs a canonical UUID-to-text mapping and exact equality test; a generic UUID FK cascade will never cover this table. The payload must be removed with the account row, not left behind after replacing only the identifier.

### Shared contribution and curriculum-review records

`community_uploads` contains contributor, file path, moderation state, moderator attribution/notes, and a resulting paper reference. A pending upload may be private and removable; an approved/promoted paper may be shared learning material. The file and row decisions must be separate and cross-checked against the exact bucket/key. Preserve shared approved content where policy requires, but remove or neutralise contributor attribution and personal moderation notes when appropriate.

`curriculum_verification_events` records a reviewer UUID without an FK, alongside notes and evidence JSONB. Preserve curriculum verification history only under an approved audit policy; reviewer identity and identifying free text/evidence need a separate minimisation decision.

## RLS and grants observations

All 12 inspected tables had RLS enabled and FORCE ROW LEVEL SECURITY disabled. No triggers were present on these inspected tables.

The policy set is uneven:
- `daily_focus`, `learning_events`, `user_cortex`: owner-scoped SELECT policy only in the inspected policy list.
- `revisions`: owner-scoped SELECT/INSERT/UPDATE/DELETE policies.
- `topic_mastery`: owner-scoped SELECT/INSERT/UPDATE policies; no owner DELETE policy appeared in the inspected list.
- `user_careers`: owner-scoped ALL policy.
- `generated_course_drafts`: owner-scoped INSERT/SELECT plus admin UPDATE policy.
- `exam_logs`, `insights_archive`, and the three platform-channel tables: explicit deny policies for anon/authenticated roles.

The grants catalog also showed broad table privileges for anon/authenticated on these tables. Because RLS is enabled, grants alone do not prove that a client can access rows; however, RLS is the critical row-level barrier and must be tested as anon and authenticated against each policy. The audit did not execute adversarial client-role access tests. The deletion worker must not rely on client grants or RLS for its own completeness, and should use a narrow server-side function with explicit reviewed predicates.

## Required tests before any deletion execution

- Two-account fixture: A's learning state is removed; B's rows and shared curriculum remain.
- Generated-course approval fixture: A's private draft is erased; B's draft remains if A was only an approver; approval attribution is neutralised without losing required audit evidence.
- Platform-link fixture: A's link code and identity are revoked; B's identity and receipts remain; webhook retry after freeze cannot recreate A's linkage.
- Text-key fixture: A's canonical UUID string rows in `exam_logs` and associated prompt/exam text are removed; B and nonmatching strings remain.
- Shared contribution fixture: pending A upload is removed with exact object key; promoted/approved content is retained or neutralised per policy; B upload is unchanged.
- Reviewer fixture: curriculum verification event remains only if retention is approved, and reviewer identifiers/free-text evidence are minimised.
- RLS tests: anon and authenticated roles cannot read or mutate other users' rows; deletion RPC cannot accept a client-selected target UUID.
- Retry and concurrency tests: partial failure is idempotent; all asynchronous writers and webhook paths respect the account freeze.

## Explicit limitations

This is not the complete 138-table personal-data inventory and does not replace the broader manifest. It does not establish every application writer, JSON identifier, provider-side copy, backup, local device copy, or legal retention basis. It also does not establish that the current RLS/grant combination is secure without effective-role tests.

**Safety state:** read-only audit only. No production migration, Auth deletion, Storage action, account freeze, worker activation, or data deletion occurred.


## Follow-up: trusted exam analytics writer trace (2026-12-21)

The live production routine `public.record_exam_completion_analytics(uuid,uuid,text,text,numeric,integer,jsonb)` is called by two repository worker entrypoints on the pre-fix branch: the Supabase Edge Function `process-exam-outbox` and the legacy Next.js route `/api/internal/process-exam-outbox`. Both are service-role workers. The deployed Supabase Edge Function inventory reports `process-exam-outbox` ACTIVE, version 6, with platform JWT verification disabled; its handler independently validates the `x-cron-secret` against `CRON_SECRET` before creating the service-role client. The scheduled GitHub workflow invokes this Edge Function every 15 minutes.

The normal Web submission path in `src/app/api/exam/mark/route.js` calls `getVerifiedUser(req)`, uses `user.id` as the authoritative owner, and checks signed paper provenance bound to that user and the exact question set. It then calls service-role-only `claim_exam_submission` and `complete_exam_submission` with that verified `user.id`. The database completion function inserts the outbox row with the same `p_user_id`; the worker obtains `job.user_id` from the claimed database row. The client does not choose the analytics owner. The five-argument legacy completion overload writes only the submission ledger, not the outbox.

**Race/fence finding:** before the follow-up patch below, both worker entrypoints performed learner side effects through several independent service-role calls (including `record_exam_score`, `project_exam_topic_mastery`, `record_exam_completion_analytics`, and notification writes) and only then attempted to finish the outbox lease. A freeze could therefore race between those calls. The new SQL migration already defines `process_exam_completion_outbox(p_id,p_claim_token)`, which takes the same per-account advisory transaction lock as the deletion freeze, checks frozen state, performs all side effects, and transitions the outbox row to completed atomically. But the two repository workers had not yet been changed to call it. This was a real integration gap, not a theoretical one.

On 2026-12-21, the PR branch was updated:
- `supabase/functions/process-exam-outbox/index.ts` now calls only the atomic database processor for each claimed job; it no longer performs separate learner writes.
- `src/app/api/internal/process-exam-outbox/route.ts` now follows the same atomic path.
- Both retain their existing worker authentication, claim through `claim_exam_completion_outbox`, and use the retry/lease function only after processor errors.
- Commits: `49970b6aa58c0e345cf39c94850ae721c3413d72` (Edge worker), `abfd0553ac0d733c0a9d4040b353d2e301f70821` (Next.js worker).
- New PR-head workflow batch was queued at head `abfd0553ac0d733c0a9d4040b353d2e301f70821`; PostgreSQL atomic-outbox contract and CI/typecheck are not yet verified at this checkpoint.

**Deployment boundary:** production still reports the Supabase Edge Function as active version 6. No function was deployed, no migration applied, no account frozen or deleted, and no production data changed. The branch's atomic processor migration and both worker updates must be reviewed and deployed together. Do not apply the migration alone: the existing deployed worker would continue making separate side-effect calls and would not yet use the atomic processor.
