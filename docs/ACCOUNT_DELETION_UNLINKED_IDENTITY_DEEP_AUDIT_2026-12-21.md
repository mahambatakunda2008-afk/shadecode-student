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


## Follow-up: write-barrier coverage and root profile writers (2026-12-21)

A fresh read-only comparison of the live public-schema catalog against the draft database write-barrier migration found 83 tables with a `user_id` column:
- 78 have the generic account write-barrier trigger in the draft migration.
- `platform_channel_message_receipts` has its own purpose-built lifecycle trigger. It attributes receipts to an active linked channel identity, prevents owner reassignment, blocks frozen-account writes, and allows exact cleanup only through the transaction-bound permit.
- Five tables are intentionally outside the generic `user_id` trigger list and have separate handling:
  - `exam_completion_outbox`: claim excludes frozen owners; atomic processor and freeze use the same account advisory lock. The dedicated PostgreSQL contract passed in workflow run `50882654079` at an earlier PR head.
  - `platform_group_members` and `platform_institution_members`: own memberships cascade with Auth deletion while shared institution/group rows and other members are preserved. Membership/relationship contract passed in run `50882654090`.
  - `school_announcement_recipients`: recipient delivery rows are account-specific and cascade; the shared announcement is retained. Announcement retention contract is separate and was still running at the latest checkpoint.
  - `user_roles`: the departing user's own grant cascades, while `assigned_by` attribution on grants to other users is neutralized. Role-assignment contract passed in run `50882654126`.
- The draft migration also has dedicated reviewer-identity and shared-record retention triggers for non-`user_id` attribution columns. Their treatment is not inferred from the 83-table count.

### Root profile mutation gap found and closed on the PR branch

The live routine scan found three direct profile mutation entrypoints that do not first update a guarded account-owned table:
- `increment_profile_xp(p_user_id,p_amount)` (authenticated caller must match the supplied user ID);
- `increment_xp(user_id,amount)` (supports service-role server-side XP awards as well as authenticated calls);
- `mutate_my_profile_subjects(p_action,p_subject)` (derives its owner from `auth.uid()`).

The generic trigger cannot cover `public.profiles` because its owner key is `id`, not `user_id`. The draft migration now defines `enforce_profile_account_deletion_write_barrier()` and attaches it to INSERT/UPDATE/DELETE on `public.profiles`. It:
- verifies authenticated updates target the caller's own profile;
- allows trusted service-role profile updates only while the account is active;
- permits the Auth creation trigger's initial profile insert when the matching Auth user exists;
- takes the same per-account advisory lock and rejects frozen accounts;
- permits a profile DELETE only when the Auth deletion transaction has the exact account-scoped cleanup permit.

The existing functions need not each duplicate freeze logic because all their profile UPDATE statements now pass through this row trigger. The test fixture now models XP/level/subjects, and the database write-barrier contract adds active-profile update acceptance plus frozen authenticated and service-role update rejection. The existing Auth cascade assertions exercise the cleanup-permit path.

Latest code/test commit at this checkpoint: `6db6df02bc8b24cf91cc4ca8e7a83d535fad99a4`. The new write-barrier workflow run `50883195949`, CI `50883195871`, typecheck `50883195780`, and atomic outbox contract `50883195903` were queued; no pass is claimed for this head yet.

**Production boundary:** this is draft-branch SQL and test-fixture work only. The live production database has not received these triggers or migrations. No Auth deletion, account freeze, data mutation, or Edge Function deployment occurred.


## Follow-up: shared institutional writers and relationship-row freeze gates (2026-12-21)

The five special-case `user_id` tables were not fully covered by the first generic trigger comparison. Their Auth-deletion retention paths were present, but retention alone did not prevent a frozen account from being re-added to a school/group, receiving a new announcement-recipient row, or receiving a role assignment while its deletion request remained in manual review. This is now addressed in the draft migration.

### Relationship rows

- `platform_institution_members` and `platform_group_members` now have a dedicated BEFORE INSERT/UPDATE trigger. It acquires the actor and target account advisory locks in deterministic UUID order and rejects writes if either account is frozen. Deletes are deliberately not blocked: revoking/removing a relationship cannot recreate account data, and Auth cascades still remove the departing account's rows.
- `school_announcement_recipients` uses the same actor/recipient lock. A frozen publisher is rejected. If an individual recipient is frozen, the recipient INSERT is skipped rather than aborting publication to all other active members; updates to an existing frozen recipient are rejected.
- `user_roles` now has a separate BEFORE INSERT/UPDATE trigger. It fences the target user, the acting administrator, and the assigned-by account. Auth deletion grants a transaction-scoped `user_roles` retention permit, neutralizes the departing assigner's attribution to `Former administrator`, and then allows the Auth cascade to remove the departing user's own role rows. The role assignment's shared history for other users remains.

### Shared school/institution RPCs

The draft migration now redefines the following SECURITY DEFINER write entrypoints to call `lock_active_account_for_write()` before doing any work:
- `create_school_institution`, `create_institution_group`;
- `set_institution_member`, `set_institution_group_member`;
- `publish_school_announcement`, `save_school_attendance`;
- `start_teacher_learner_conversation`, `reply_teacher_learner_conversation`, `mark_teacher_learner_messages_read`;
- `redeem_teacher_invite`.

This covers shared writes whose author/sender is the active account rather than a row's `user_id`. The helper takes the same advisory lock as account freeze and rejects a frozen actor. Relationship triggers independently protect target/recipient accounts. Read-only listing/search RPCs were not changed.

### Tests added

The write-barrier fixture now includes the four relationship/role tables and their Auth FK behavior. The contract checks:
- active profile updates remain possible;
- frozen authenticated and service-role profile updates fail;
- the common write-lock helper rejects a frozen account and accepts an active one;
- all ten shared school/institution write RPCs call that helper;
- frozen targets cannot be added to institution/group membership or role grants;
- a frozen administrator cannot grant a role to another account;
- frozen announcement recipients are skipped;
- Auth deletion removes only A's relationship rows, preserves B's rows, and neutralizes A's assigner attribution on B's retained role grant.

Implementation commits: relationship/role triggers `d17a1f0`, fixture `ff70601`, relationship tests `a584c51`, shared RPC locks `0f76637`, frozen-recipient behavior `713e11e`, and contract assertions `c1fee26`. The migration header was clarified in `af0909b`.

The latest relevant workflow batch at head `c1fee26018f1ec663891120f199af4ac00662496` included the database write-barrier contract, CI, and typecheck, all queued at the last check. The documentation/header-only commit after that did not change executable behavior. No pass is claimed for these new tests yet.

**Production boundary:** these are draft-branch changes only. The live Supabase database still has not received the lifecycle triggers or function overrides. No account freeze/deletion or production data change occurred.


### Conversation participants are fenced as a pair

A final shared-record pass found that a teacher could start or reply to a conversation involving a learner whose account was already frozen. The initiating teacher's lock alone was not enough because the learner is the other owner of the shared communication history.

The draft migration now adds `lock_active_account_pair_for_write(uuid)`, which takes both account locks in deterministic order and rejects the write if either participant is frozen:
- `start_teacher_learner_conversation` locks the teacher and target learner before creating the conversation.
- `reply_teacher_learner_conversation` locks both participants before inserting a message.
- `mark_teacher_learner_messages_read` remains actor-scoped: it changes read state for the active participant but does not create a new message.

The write-barrier contract now checks the pair helper rejects an active user attempting a new conversation with a frozen participant, and source-asserts both conversation write RPCs use the pair lock. Test commit: `78e6afa9802c710b878839f8d392438d452bf40a`. These checks are queued, not yet passed.
