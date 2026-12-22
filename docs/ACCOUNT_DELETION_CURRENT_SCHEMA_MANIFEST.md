# Account Deletion Current-Schema Manifest

**Version:** 0.1.0 (inventory and disposition gate; non-executable)  
**Audit date:** 2026-12-20  
**Branch:** `fix/account-deletion-outbox-fence`  
**Status:** BLOCKED for worker implementation. This document is a reviewed inventory baseline, not permission to run cleanup.  
**Production boundary:** metadata/source inspection only. No production rows, Auth users, Storage objects, schema, policies or functions were changed.

## 1. Rules for interpreting this manifest

- `PROPOSED_DELETE` means the row is a candidate for account-scoped deletion, not yet approved for execution.
- `RETAIN_OR_ANONYMIZE` means the shared/institutional record must survive; the account identity may be removed only after a dedicated migration and policy review.
- `RETAIN` means shared ShadeCode/curriculum resources are outside account cleanup.
- `MANUAL_REVIEW` means ownership, legal, safeguarding, content or reference semantics are unresolved.
- `BLOCKED` means the worker must stop rather than guess.
- Every row must be scoped by the verified account UUID from the authenticated request. Never accept a client-supplied target user ID.
- FK cascade behavior is not an ownership decision. Service-role workers bypass RLS and must implement this manifest explicitly.
- No wildcard table discovery, dynamic SQL based only on column-name patterns, bucket-wide delete, prefix-only object delete, or Auth deletion before all stages are verified.

## 2. Prior metadata baseline (revalidation required)

The following read-only `information_schema` inventory was captured on 2026-12-20 from the source branch before the clean integration branch was created. It has **not** yet been rerun against current `main`; treat every count and table/column list below as provisional until that comparison is completed.

A read-only `information_schema` inventory found **98 canonical identity-bearing columns across 95 public tables**. Thirteen identity columns across thirteen tables have no FK on that exact column: `curriculum_verification_events.reviewer_id`, `daily_focus.user_id`, `exam_logs.user_id` (text), `generated_course_drafts.user_id`, `insights_archive.user_id`, `learning_events.user_id`, `platform_channel_identities.user_id`, `platform_channel_link_codes.user_id`, `platform_channel_message_receipts.user_id`, `revisions.user_id`, `topic_mastery.user_id`, `user_careers.user_id`, and `user_cortex.user_id`.

This is not a complete personal-data inventory. It does not discover every alternate identifier, JSON payload, free-text field, local device copy, external processor or identifier embedded in shared content. It must be reconciled against migrations and write paths before any row is approved.

## 3. Table disposition register

For every entry below, the verification query must be parameterised by `:account_id` and run in a disposable integration database. The common fixture is **A + B**: two disposable accounts, with A the deletion target and B the other participant/owner. Assert the target's personal data is removed while B's data, shared parent records, curriculum assets and references remain. Each entry remains `BLOCKED` until its exact columns, dependencies, writers, triggers, RLS, payloads and test are reviewed.

### 3.1 Personal learning state and activity

| Table(s) | Proposed treatment | Dependency / verification requirement | Test fixture | Status |
|---|---|---|---|---|
| `academic_contexts`, `daily_focus`, `study_plans`, `study_topics`, `subjects`, `tasks`, `timetable` | PROPOSED_DELETE for account-owned rows only | Inspect PK/FK graph, subject references, triggers, legacy/general subject behavior; count rows by exact owner key before/after | A has records; B has separate records; shared subject references remain valid | BLOCKED |
| `cortex_events`, `cortex_memory`, `cortex_insights`, `insights`, `insights_archive`, `user_cortex`, `learning_events`, `learner_brain_events`, `learning_signals`, `lesson_activity_events` | PROPOSED_DELETE; inspect derived/aggregate payloads first | Inspect JSON/text for prompts, names, session/device identifiers; inspect downstream projections and trigger side effects | A's event/memory chain disappears; B's chain and non-identifying global aggregates survive | BLOCKED |
| `paper_learning_attempts`, `paper_learning_sessions`, `paper_learning_transfer_questions`, `native_exam_attempts`, `native_exam_papers`, `exam_results`, `exam_result_questions`, `exam_submission_ledger`, `exam_mastery_projection_ledger`, `user_question_attempts`, `user_past_paper_state`, `user_saved_questions`, `topic_mastery`, `revisions`, `revision_queue` | PROPOSED_DELETE for private learner records; retain shared question/paper parents | Inspect paper/question FK direction, text IDs, grading/audit requirements, result visibility, outbox dependencies and child tables | A's attempts/results removed; shared paper/questions and B's attempts unchanged | BLOCKED |
| `learner_baseline_attempts`, `learner_baseline_response_operations`, `learner_curriculum_assessment_attempts`, `learner_curriculum_objective_progress`, `primary_activity_progress`, `focus_sessions`, `lesson_notes`, `lesson_quiz_attempts` | PROPOSED_DELETE for personal progress/content | Inspect content ownership, child records, completion triggers and notification/cortex side effects | A's notes/progress removed; lesson/activity catalogue and B's progress retained | BLOCKED |
| `achievements`, `user_achievements`, `user_careers`, `projects`, `project_evidence`, `project_milestones`, `daily_challenges`, `challenge_attempts` | PROPOSED_DELETE for personal state; MANUAL_REVIEW for shared challenge/community results | Determine whether challenge/project results are public/shared; inspect JSON evidence, media and cross-user references | A's private projects removed; shared challenge and B's results remain | BLOCKED |
| `generated_lessons`, `learn_lessons`, `native_lesson_changes`, `generated_course_drafts`, `experiment_assignments` | MANUAL_REVIEW: distinguish unpublished personal drafts from published/shared educational assets | Inspect publication status, library-copy triggers, author, licence, votes, lesson references and downstream content; apply retention policy | A's private draft removed; retained published lesson remains accessible without personal attribution; B's lesson untouched | BLOCKED |

### 3.2 Identity, account settings and platform participation

| Table(s) | Proposed treatment | Dependency / verification requirement | Test fixture | Status |
|---|---|---|---|---|
| `user_profiles`, `profiles`, `notification_preferences`, `app_notifications`, `push_device_tokens`, `native_ai_generation_limits` | PROPOSED_DELETE after notification delivery drain/cancel | Inspect profile projection triggers, push outbox references, notification enqueue triggers and local/native sync | A's tokens/preferences/notifications removed; B's notification and push queue unaffected | BLOCKED |
| `platform_channel_identities`, `platform_channel_link_codes`, `platform_channel_message_receipts` | PROPOSED_DELETE for the departing account's link/receipt rows | No FK on some user_id columns; inspect provider IDs, message payloads, external account unlink and retention | A's channel identity and codes removed; B's provider link and receipts retained | BLOCKED |
| `platform_group_members`, `platform_institution_members` | PROPOSED_DELETE only the member row | Confirm membership row composite keys; never delete group/institution because a member leaves | A removed from group; group and B's membership remain | BLOCKED |
| `platform_user_relationships` | MANUAL_REVIEW / remove only relationship involving A after role semantics confirmed | Inspect both `subject_user_id` and `related_user_id`, approval and creator attribution; preserve B's unrelated relationships | A-B relationship removed or neutralised; B-C relationship survives | BLOCKED |
| `sync_revisions`, `canonical_learning_projection_ledger`, `recommendation_cache_versions`, `recommendation_cache_invalidation_events` | PROPOSED_DELETE for A-scoped projections/ledgers | Inspect replay/idempotency behavior and whether deletion itself emits a new invalidation | A's rows removed only after sync freeze; B's projection/replay state remains valid | BLOCKED |

### 3.3 Shared school, communication, moderation and published content

| Table(s) | Proposed treatment | Dependency / verification requirement | Test fixture | Status |
|---|---|---|---|---|
| `school_announcements`, `school_announcement_recipients` | RETAIN_OR_ANONYMIZE announcement; remove only A's recipient row where applicable | `author_id` is NOT NULL and restrictive; preserve institution/group and recipient history; define author transfer/anonymisation migration | A-authored announcement remains under neutral institutional attribution; B recipients/history remain | BLOCKED |
| `school_attendance_sessions`, `school_attendance_records` | RETAIN_OR_ANONYMIZE; do not erase school attendance history | Creator/marker/learner references include restrictive FKs; establish school retention period and neutral identity model | A's legitimate attendance record retained under policy; B's record/session remains intact | BLOCKED |
| `teacher_learner_conversations`, `teacher_learner_messages` | MANUAL_REVIEW; preserve other participant's records; separate identity from message-content policy | Both participant IDs and sender IDs matter; inspect message body, attachments, safeguarding and institution retention | A-B conversation does not erase B's copy; sensitive content routed to review | BLOCKED |
| `teacher_tutorials`, `teacher_tutorial_reviews`, `content_reviews`, `exam_question_topic_proposals`, `curriculum_verification_events` | RETAIN_OR_ANONYMIZE or MANUAL_REVIEW | Non-null/cascade author and reviewer FKs; review/tutor history; restrictive reviewer references; published attribution and audit needs | Retained tutorial/review remains valid; reviewer identity neutralised without deleting other reviewers' work | BLOCKED |
| `community_uploads` | Pending/private: PROPOSED_DELETE; approved/published: RETAIN_OR_ANONYMIZE or MANUAL_REVIEW | `contributor_id` cascades; inspect status, `file_path`, resulting_paper_id and moderation history; promoted paper is shared | Pending A upload and exact pending object removed; approved shared paper remains; B contribution untouched | BLOCKED |
| `teacher_invites` | PROPOSED_DELETE unused invites created by A; retain/neutralise used invite history | Inspect invite state, used_by, invitee account and audit requirements | Unused A invite revoked; B's used invite and membership remain | BLOCKED |
| `published_learning_assets` and all curriculum/catalogue tables | RETAIN shared resources; reviewer attribution may be neutralised only with review | Inspect curriculum FK graph and source/license lineage; never delete shared parent content through user cleanup | Shared assets and curriculum tree unchanged | BLOCKED |

### 3.4 Analytics, AI, logs and operational records

| Table(s) | Proposed treatment | Dependency / verification requirement | Test fixture | Status |
|---|---|---|---|---|
| `ai_usage_logs` | PROPOSED_DELETE or verified irreversible aggregation | Inspect `request_metadata`, `response_metadata`, `error_message`, session IDs and provider payloads; user_id nulling is insufficient | A prompts/session traces absent; B logs remain; aggregate cannot re-identify A | BLOCKED |
| `traction_events` | PROPOSED_DELETE of A-linked rows unless a separately approved irreversible scrub exists | Inspect anonymous_id/session_id/path/properties; only remove anonymous/session IDs proven linked to A; do not sweep unrelated anonymous events | A-linked event graph removed; unrelated anonymous visitor and B events remain | BLOCKED |
| `exam_logs` | PROPOSED_DELETE by canonical UUID string after content review | `user_id` is TEXT, not UUID; inspect exam_text/prompt and references; verify exact string match | A's text-keyed rows removed; B and nonmatching text IDs retained | BLOCKED |
| `exam_completion_outbox` | CANCEL/settle under atomic deletion fence before personal cleanup | Both claim and processor/finish must share database lifecycle lock; no post-freeze side effects; verify payload and state constraint | Pause after claim, freeze A, resume worker: no side effect commits; B completes normally | BLOCKED |
| `push_delivery_outbox` | Cancel pending deliveries through A's notifications; do not delete by assumed user_id | It is keyed through notification_id; inspect delivery state, retry leases and notification ownership | A's pending push delivery cancelled; B's delivery remains queued/delivered | BLOCKED |
| `export_logs`, `feedback`, `survey_responses`, `ai_anomalies` | MANUAL_REVIEW / minimise / delete by explicit retention policy | Inspect payload, support/security/legal purpose and cross-user references; SET NULL is not sufficient proof of anonymisation | A's personal content removed or minimised; B's records and necessary aggregate remain | BLOCKED |
| `user_roles` | MANUAL_REVIEW before account deletion | Revoke A's grants; inspect `assigned_by` references and admin succession; ensure last-admin/tenant-owner safeguards | A loses grants; B retains valid role; institution never becomes ownerless | BLOCKED |

### 3.5 Storage object manifest

All four buckets are private. Live object counts: `past-papers` 58; `community-uploads-pending` 0; `shadecode-backups` 0; `teacher-media` 0.

| Bucket | Verified path / ownership evidence | Treatment | Required verification | Test fixture | Status |
|---|---|---|---|---|---|
| `shadecode-backups` | Source writes `<account UUID>/latest.scsync` | PROPOSED_DELETE exact object only | Enumerate exact bucket + exact first path segment + exact key; verify no manifest/ref; do not use broad prefix | A backup deleted; B backup retained; near-match UUID key retained | BLOCKED |
| `community-uploads-pending` | DB row `community_uploads.contributor_id` is authoritative; upload policy does not enforce UUID path segment | Pending upload only: PROPOSED_DELETE after row and object key cross-check | Require exact DB `file_path`, bucket and pending status; reject unknown path or missing row; approved items excluded | A pending object removed; approved object/shared paper and B object retained | BLOCKED |
| `teacher-media` | Source constructs `<teacher UUID>/<tutorial UUID>/<random filename>` | MANUAL_REVIEW / retain if published content is retained; delete only confirmed private/unpublished media | Check tutorial status and all media references before exact object deletion or transfer | A private tutorial media deleted; retained published tutorial media remains readable; B media unchanged | BLOCKED |
| `past-papers` | 58 objects; null owner_id; shared curriculum bucket | RETAIN, never account-delete | Assert object count and exact object key set unchanged through deletion test | A deletion leaves all 58 shared objects unchanged | BLOCKED |

No Storage bucket is currently eligible for broad deletion. Empty buckets are not proof that future objects are safe to remove.

## 4. Dependency and execution order (proposed, not enabled)

1. Authenticate request; verify recent-auth server-side; derive account ID from JWT only.
2. Atomically create idempotent request and freeze account using the same per-account lifecycle lock as exam completion.
3. Stop sync, platform ingress, lesson-generation, notification and other asynchronous writers. Inventory every worker/trigger/RPC that can recreate user data.
4. Drain/cancel all queued and leased work; prove no stale worker can commit after freeze.
5. Snapshot a deterministic per-account manifest of exact database row keys and Storage object keys. Persist a checksum and manifest version.
6. Process only approved `PROPOSED_DELETE` entries in dependency order. `MANUAL_REVIEW` and `BLOCKED` entries stop finalisation.
7. Apply reviewed retain/anonymise/transfer migrations only after policy and test approval.
8. Delete exact owned Storage objects only after database references and published-content dependencies are verified.
9. Verify zero remaining personal references using the explicit inventory, including text IDs and JSON/session identifiers.
10. Remove Auth identity last, then mark request complete. Any failed stage remains incomplete and retryable; never treat missing Auth user as proof of completed cleanup.

## 5. Required verification contract

For each table entry, implementation must ship:
- exact reviewed primary-key and owner predicate (no inferred column names);
- preflight row count and deterministic row-key snapshot;
- dependency order and expected cascade effects;
- writer inventory: API routes, Edge Functions, cron jobs, RPCs and database triggers;
- postflight assertion that A-owned data is gone or treated according to retention policy;
- negative assertion that B's records and shared resources remain;
- idempotent retry test after failure at every stage;
- concurrent write/freeze test for each asynchronous writer class.

Generic query shape for test code only (not a production cleanup statement):

```sql
-- Replace only after the table's owner column and semantics are approved.
select count(*)
from public.<reviewed_table>
where <reviewed_owner_column> = :account_id;
```

For text identifiers such as `exam_logs.user_id`, use a separate canonical-string assertion. For JSON, anonymous/session IDs and free text, use table-specific extraction and a reviewed identifier map. A UUID-only sweep is not sufficient.

## 6. Release blockers

- [ ] Reconcile the 95-table / 98-column identity inventory with every migration and active write path, including alternate identifiers and JSON.
- [ ] Complete exact column/PK/FK/reference and trigger review for every row above.
- [ ] Resolve school, communication, teacher-author, reviewer, community-contributor and institutional retention semantics.
- [ ] Define retention schedule and legal/privacy/child-consent review for school, messages, moderation, security and operational records.
- [ ] Review external processors, backups, logs, analytics, AI providers and device-local data.
- [ ] Implement worker against this manifest with per-stage checkpoints and fail-closed behavior.
- [ ] Add disposable two-account integration fixtures and concurrency/retry tests.
- [ ] Verify Web and every native client's request/status and local-cleanup behavior.
- [ ] Keep request endpoint and worker disabled until all gates pass and a separate release decision is recorded.

## 7. Safety record

This manifest is documentation only. It does not authorise production cleanup, schema changes, public deletion requests, account freezes, worker activation, or Auth deletion. Production inspection performed for this version was read-only.


## 8. Deep source + live-constraint trace (verified 2026-12-20)

This section supersedes any generic interpretation of the corresponding rows above. It is a bounded deep trace of the highest-risk shared-record tables, using live production metadata read-only and the exact checked-in migrations/source paths listed below. It does not claim that all 95 tables have now received equivalent review.

### 8.1 Teacher-learner conversations: account deletion currently destroys both participants' history

**Live schema and source:** `supabase/migrations/20261216120000_teacher_learner_private_conversations.sql` and `20261216123000_harden_teacher_learner_conversations.sql`.

- `teacher_learner_conversations.id` is the primary key.
- `teacher_id` and `learner_id` are NOT NULL FKs to `auth.users(id) ON DELETE CASCADE`.
- `teacher_learner_messages.id` is the primary key; `conversation_id` cascades from the conversation and `sender_id` independently cascades from Auth.
- RLS allows either participant to read the conversation and messages. RPCs create/reply only for active institution/group participants.

**Consequence:** deleting either participant currently deletes the conversation and all messages, including messages written by the other participant. The sender cascade is a second destructive path. A user-scoped cleanup must not rely on Auth cascade here.

**Disposition:** `BLOCKED / MANUAL_REVIEW`. Before enabling deletion, design a privacy-preserving retention model: preserve the other participant's permitted record, redact the departing participant's identity, handle message body/attachments and safeguarding retention explicitly, and revise both participant FKs plus sender FK behavior. Test teacher A / learner B, then learner A / teacher B, including messages authored by each party. Verify unrelated conversation C-D remains unchanged.

### 8.2 School announcements: author RESTRICT, recipient-only cascade

**Live schema and source:** `supabase/migrations/20261216100000_school_announcements_and_teacher_feedback_notifications.sql`.

- `school_announcements.id` is the primary key.
- `author_id` is NOT NULL and references Auth with `ON DELETE RESTRICT`.
- `institution_id` and optional `group_id` reference shared institution/group rows with `ON DELETE CASCADE`.
- `school_announcement_recipients` has composite primary key `(announcement_id,user_id)`; announcement FK cascades from its parent and recipient `user_id` cascades from Auth.
- Publishing snapshots recipient rows and a trigger creates a notification for each recipient.

**Consequence:** Auth deletion is blocked while A-authored announcements remain. Deleting A as a recipient removes only A's recipient snapshot, but deleting an announcement or its group/institution can remove all recipients' history. The account workflow must not delete shared groups/institutions.

**Disposition:** announcements are `RETAIN_OR_ANONYMIZE`; recipient rows for A may be removed only after notification/delivery handling. A durable neutral/institutional author identity or reviewed nullable author migration is required before Auth deletion. Test that B's recipient snapshot and notification remain after A leaves.

### 8.3 Attendance: learner and staff identity FKs RESTRICT deletion

**Live schema and source:** `supabase/migrations/20261216150000_school_attendance_sessions_and_records.sql` and `20261216152000_harden_school_attendance_save.sql`.

- `school_attendance_sessions.id` is the primary key; unique key `(group_id,attendance_date,subject)`.
- `created_by` and `updated_by` are NOT NULL Auth FKs with `ON DELETE RESTRICT`.
- `school_attendance_records.id` is the primary key; unique key `(session_id,learner_id)`.
- `learner_id` and `marked_by` are NOT NULL Auth FKs with `ON DELETE RESTRICT`; `session_id` cascades from the session.
- The SECURITY DEFINER save RPC validates active class membership and records every active learner. Publishing emits notifications.

**Consequence:** a learner cannot currently be Auth-deleted while attendance records reference them. A teacher/admin cannot be Auth-deleted while they are recorded as session creator/updater or attendance marker. Deleting a session cascades every learner's attendance record.

**Disposition:** `BLOCKED / RETAIN_OR_ANONYMIZE`. Attendance is shared institutional history. Define school retention and a neutral former-member identity strategy for learner, creator, updater and marker fields; do not delete sessions to make account deletion pass. Test a two-learner class with teacher A marking B and C, then delete/neutralise A and B separately while preserving all session and other learner records.

### 8.4 Community uploads: contributor cascade plus independent Storage object

**Live schema and source:** `supabase/migrations/0030_create_community_uploads.sql`.

- `community_uploads.id` is the primary key.
- `contributor_id` is NOT NULL Auth FK `ON DELETE CASCADE`.
- `moderator_id` is nullable Auth FK `ON DELETE SET NULL`.
- `resulting_paper_id` is nullable FK to `past_papers.id ON DELETE SET NULL`.
- `file_path` is a required text object key. Upload policy permits authenticated insert into pending bucket but does not enforce that first path segment equals the authenticated UUID.
- Approved contributions are promoted into shared `past_papers`.

**Consequence:** Auth deletion cascades the contribution/moderation row but does not itself remove the Storage object. A promoted past-paper object is shared and must survive.

**Disposition:** pending contribution may be removed only after exact DB-row status + exact bucket + exact object key verification; approved contribution must be retained/anonymized or manually reviewed, and its promoted paper retained. Test pending and approved A submissions, a B submission, and an object key whose prefix merely resembles A's UUID.

### 8.5 AI and analytics logs: FK nulling does not anonymise payloads

**Live schema:**
- `ai_usage_logs.id` is primary key; `user_id` is nullable and `ON DELETE SET NULL`; `session_id`, `error_message`, `request_metadata` and `response_metadata` remain.
- `traction_events.id` is primary key; nullable `user_id` is `ON DELETE SET NULL`; `anonymous_id`, `session_id`, `path`, `properties` and `client_event_id` remain.
- `exam_logs.id` is primary key; `user_id` is required TEXT, and `prompt` and `exam_text` are required TEXT. RLS denies public data API access.

**Source:** `src/app/api/traction/event/route.ts` authenticates optional user identity via JWT claims, then service-role upserts user_id alongside client-supplied anonymous/session IDs, path and bounded arbitrary JSON properties.

**Consequence:** Auth cascade leaves AI/traction rows with potentially identifying content. For traction events, a client may supply anonymous/session IDs; do not assume all such values uniquely belong to A. Exam logs need canonical UUID-string matching and content inspection.

**Disposition:** delete A's AI log rows or prove irreversible aggregation after payload review; remove traction rows linked to A and only separately proven associated anonymous/session identifiers; remove exact text-keyed exam logs after prompt/exam_text review. Test A, B and anonymous visitor events with deliberately overlapping/unrelated IDs.

### 8.6 Memberships and relationships: composite ownership, no shared-parent deletion

- `platform_group_members` composite primary key is `(group_id,user_id)`; group FK cascades from group and user FK cascades from Auth. Removing A should remove only A's membership row, not the group.
- `platform_institution_members` has the same composite key pattern and user-scoped cascade. Removing A must not remove the institution.
- `platform_user_relationships` has PK `id`, unique relationship tuple `(subject_user_id,related_user_id,relationship_type)`; both participant FKs cascade, while `created_by` and `approved_by` are nullable SET NULL. Delete only relationships involving A; B-C relationships must remain.
- `user_roles` has PK `id`, unique `(user_id,role_id)`; user FK cascades, but `assigned_by` is nullable FK with `ON DELETE NO ACTION`. If A assigned a role to another user, Auth deletion can be blocked by that surviving row. Role revocation/assignment history must be reconciled; do not remove B's grant merely to permit A's deletion.

### 8.7 Exact code and migration evidence inspected

- `supabase/migrations/20261216100000_school_announcements_and_teacher_feedback_notifications.sql`
- `supabase/migrations/20261216120000_teacher_learner_private_conversations.sql`
- `supabase/migrations/20261216123000_harden_teacher_learner_conversations.sql`
- `supabase/migrations/20261216150000_school_attendance_sessions_and_records.sql`
- `supabase/migrations/20261216152000_harden_school_attendance_save.sql`
- `supabase/migrations/0030_create_community_uploads.sql`
- `src/app/api/traction/event/route.ts`
- `src/app/api/teacher/tutorials/upload/route.ts`

### 8.8 Revised implementation gate

Do not implement the account-deletion worker as a sequence of Auth cascades. The current schema has both destructive cascades across participants and RESTRICT constraints that intentionally preserve institutional records. The next implementation specification must include explicit reviewed schema migrations for neutral attribution/retention before the Auth identity can be removed. These migrations must be tested on disposable databases and must not be applied to production as part of this audit.

## 9. Unconstrained identity-column metadata audit (read-only, 2026-12-20)

A second, table-specific read-only inspection of all thirteen identity columns without a foreign key confirmed their current column shapes, public RLS policies and trigger inventory. No non-internal table triggers were returned for these thirteen tables. This is a constraint/policy metadata trace only; it is not a complete writer or payload audit, and every row remains BLOCKED.

| Table.column | Type / nullability | Other personal or dependency-bearing fields | Current public RLS policy finding | Preliminary disposition / unresolved work |
|---|---|---|---|---|
| `curriculum_verification_events.reviewer_id` | uuid, nullable | `notes`, `evidence` JSONB, curriculum version/objective IDs, action, timestamp | `deny_public_data_api` blocks anon/authenticated | MANUAL_REVIEW. This is curriculum verification/audit history, not ordinary learner state. Inspect evidence JSON and reviewer provenance; decide whether reviewer identity is neutralised while the verification event remains. |
| `daily_focus.user_id` | uuid, NOT NULL | Focus subject/topic, reason, suggested_tasks JSONB, priority score | SELECT-only own-row policy using `auth.uid() = user_id` | PROPOSED_DELETE only after locating every writer and checking JSON for embedded identifiers. No FK or trigger enforces cleanup. |
| `exam_logs.user_id` | text, NOT NULL | `prompt`, `exam_text`, source, timestamp | `deny_public_data_api` blocks anon/authenticated | PROPOSED_DELETE by exact canonical UUID string only. Inspect prompt/exam_text for learner content and verify writers use canonical UUID formatting. Never use substring matching. |
| `generated_course_drafts.user_id` | uuid, NOT NULL | `draft`, `moderation_issues`, `result` JSONB, `error`, status, `approved_by` | Own-draft insert/read policies; admin moderation update policy | MANUAL_REVIEW. Distinguish private pending drafts from approved/published curriculum assets. Inspect JSON payloads, approver identity and publication/copy paths before assigning delete or retain. |
| `insights_archive.user_id` | uuid, nullable | title, content, metadata JSONB, event type, generated timestamp | `deny_public_data_api` blocks anon/authenticated | PROPOSED_DELETE or reviewed irreversible aggregation. Nullable owner does not establish anonymisation; inspect content/metadata and all archive writers. |
| `learning_events.user_id` | uuid, NOT NULL | event type, subject/topic, score, time_spent, metadata JSONB | SELECT-only own-row policy using `auth.uid() = user_id` | PROPOSED_DELETE for account-linked events, subject to outbox/analytics writer drain and metadata review. A verified database function writes exam-completion events; inspect every other writer and downstream projection. |
| `platform_channel_identities.user_id` | uuid, NOT NULL | channel, external_user_id, role/status, metadata JSONB | `deny_public_data_api` blocks anon/authenticated | PROPOSED_DELETE only after provider unlink/revocation semantics are defined. External account identifiers and metadata may be personal; inspect inbound webhooks and reconnect flows. |
| `platform_channel_link_codes.user_id` | uuid, NOT NULL | channel, role, code_digest, expiry/use timestamps | `deny_public_data_api` blocks anon/authenticated | PROPOSED_DELETE. Ensure active codes are invalidated immediately and inspect link-code creation/consumption races and logs. |
| `platform_channel_message_receipts.user_id` | uuid, nullable | external message/user/phone-number IDs, response_text, status, lease and delivery timestamps | `deny_public_data_api` blocks anon/authenticated | MANUAL_REVIEW / delete account-linked receipts after active processing leases are drained. Response text and external identifiers may contain personal content; inspect webhook retry and worker behavior. |
| `revisions.user_id` | uuid, NOT NULL | title/content, flashcards JSONB, questions JSONB, mastery and scheduling fields | Own-row SELECT/INSERT/UPDATE/DELETE policies | PROPOSED_DELETE for private revision material. Inspect JSON content, client sync/import paths and any shared lesson references before approval. |
| `topic_mastery.user_id` | uuid, NOT NULL | subject/topic, mastery/retention/confidence/error metrics, syllabus and curriculum topic keys | Own-row SELECT/INSERT/UPDATE policies | PROPOSED_DELETE as personal derived learning state. Database projection functions write this table; ensure their source event/outbox writers are frozen and projection ledgers are inventoried with it. |
| `user_careers.user_id` | uuid, NOT NULL | career_id, created_at | Own-row ALL policy | PROPOSED_DELETE for account-owned career selections. Verify career_id references a shared catalogue and inspect all insert/update paths. |
| `user_cortex.user_id` | uuid, NOT NULL | overall level, XP, strongest/weakest subject, consistency/focus scores | SELECT-only own-row policy | PROPOSED_DELETE as personal derived profile. Inspect every updater, trigger/function and client cache; do not mistake aggregate scores for anonymous data. |

### Cross-cutting findings and limits

- The thirteen tables returned no non-internal triggers in the inspected public schema. This means there is no table-local trigger visible in that query to perform deletion or enforce lifecycle freezing; it does not rule out RPCs, Edge Functions, scheduled jobs, service-role routes or application writers.
- RLS is not a deletion mechanism. Several tables deliberately deny direct public API access and therefore require service-role/RPC writer inventory. Service-role cleanup must still use explicit owner predicates.
- The inspected database function source confirms `record_exam_completion_analytics` inserts into `learning_events`, while exam/baseline/quiz completion and mastery projection functions write `topic_mastery`. Those writers must be stopped or participate in the account lifecycle fence before these rows are cleaned.
- `generated_course_drafts`, `insights_archive`, `learning_events`, `platform_channel_identities`, `platform_channel_message_receipts` and `revisions` contain JSON or free-text fields that can carry identifiers beyond the canonical owner column.
- The audit has not yet reconciled all API/Edge Function/cron/client writers, cross-table references, external channel-provider retention, event payload identifiers or downstream consumers. It does not remove the section 6 release blockers or change the manifest's BLOCKED status.

No production rows, schema, policies, functions, Storage objects or Auth accounts were changed by this inspection.

## 10. Application writer trace for selected unconstrained identity tables (read-only, 2026-12-20)

This source inspection followed the database metadata audit for the channel-linking, focus, career, draft, insight and analytics surfaces. It identifies concrete writer paths and additional data dependencies. It does not constitute a complete repository-wide writer inventory.

### 10.1 WhatsApp channel identities and link codes

Observed application paths:

- `POST /api/account/whatsapp/link-code` reads the authenticated account's `user_roles` and calls `createWhatsAppLinkCode({ userId, role })`.
- `createWhatsAppLinkCode` invalidates earlier unused WhatsApp codes for that `user_id`, then inserts a new row in `platform_channel_link_codes` with a SHA-256 code digest, role and expiry.
- The public WhatsApp webhook verifies the provider signature, claims a message receipt, consumes a link code and calls `linkChannelIdentity` to write `platform_channel_identities`.
- `linkChannelIdentity` deactivates the account's other active WhatsApp identity, then upserts the current external identity by `(channel, external_user_id)`.
- `DELETE /api/account/whatsapp/status` marks active identities unlinked; it does not delete or revoke historical external identifiers or message receipts.
- The webhook resolves an external identity before personal learning dispatch. Personal learning then calls `CortexCore` with the resolved `userId`.

Deletion implications:

1. Snapshot the user's channel identities and invalidate all unused link codes before identity deletion.
2. Revoke/unlink provider access and prevent new link-code consumption or identity creation during the deletion lifecycle.
3. The webhook must participate in a lifecycle fence after identity resolution and before any personal Cortex work. A link code consumed concurrently with account freeze must not create a new active identity for a frozen account.
4. `platform_channel_message_receipts` is written through the service-role client. The inspected writer inserts `channel`, `external_message_id`, `external_user_id`, `phone_number_id`, status and lease fields, but does **not** set its nullable `user_id`. Receipts may therefore be unowned at the canonical FK/column level even when the external identity is later linked to an account.
5. Before removing an identity, preserve a deterministic snapshot of its external identifiers so associated receipts can be reviewed. Do not infer receipt ownership from a phone number or external ID without a verified, time-bounded identity mapping.
6. Receipt `response_text` may contain learner questions, generated explanations or other personal content. Active processing leases and delivery retries must be drained or cancelled before cleanup. External provider message retention must be reviewed separately.

Status: **BLOCKED** for automated receipt deletion and provider unlinking until ownership mapping, webhook freeze semantics, provider revocation and retry behavior are tested.

### 10.2 Traction events and anonymous/session identifiers

Observed writer:

- `POST /api/traction/event` accepts both anonymous and authenticated visitors.
- It verifies optional JWT claims and writes through the service-role client.
- The row includes optional canonical `user_id`, client-provided `anonymous_id`, client-provided `session_id`, path and bounded arbitrary JSON properties.
- The route accepts these alternate identifiers independently of the canonical user ID.

Deletion implications:

- Exact `user_id` deletion handles only rows that were authenticated and associated at ingestion time.
- Rows with null `user_id` may still be linkable through anonymous/session IDs, paths or properties, but there is no verified ownership mapping in the inspected route.
- Do not delete another account's events merely because an anonymous/session identifier collides. Do not call the remaining rows anonymous without checking identifiers and payloads.
- Either establish a consented, reliable identity-linkage ledger and purge exact linked rows, or retain only data that has been irreversibly aggregated and independently verified as non-identifying. Otherwise route to manual review.

Status: **BLOCKED** for blanket anonymous/session cleanup.

### 10.3 Generated course drafts and approval side effects

Observed writer and reader paths:

- `src/app/api/cortex/route.ts` reads `generated_course_drafts` for admin moderation and has a fallback to a local JSON file at `src/app/api/cortex/generate-course/drafts.json`.
- The same route approves a draft by creating a learner subject, inserting `learn_lessons`, inserting prerequisite edges, writing a `generated_course_approvals` audit row, and updating the draft status/result.
- Draft records include user-owned generated content and moderation/result JSON. The approval path copies content into separate learner-owned lesson/subject rows and creates a moderation audit record.

Deletion implications:

1. A pending private draft may be deletable after exact owner and JSON-content checks.
2. An approved draft cannot be deleted in isolation: its generated lessons, subject, prerequisites and approval audit must be classified separately. Shared/published educational value may require stewardship and neutral attribution rather than erasure.
3. Draft approval is a multi-step application operation, not one transaction in the inspected route. Freeze must prevent an in-flight approval from creating new learner content after the deletion snapshot.
4. The local JSON fallback is an additional persistence surface outside the relational row model. Its deployment/runtime persistence, backup and ownership behavior must be resolved. The account deletion worker cannot assume deleting the database row removes this file's contents.

Status: **BLOCKED** pending reconciliation of draft-to-generated-content provenance, approval writer concurrency, file fallback, and retention rules.

### 10.4 Careers, focus and insight paths

Observed paths:

- Career follow/unfollow/list helpers write or read `user_careers` using exact `user_id` predicates. The related career catalogue is shared and must not be deleted with a user's follow record.
- `POST /api/focus/complete` verifies the authenticated user and calls `complete_focus_session` with a client session ID, duration and timestamps. This is a separate focus-completion writer; its source function and any projections into `daily_focus` must be included in the full writer inventory.
- `POST /api/insights/generate` builds an insight from the authenticated user's profile, tasks, subjects and focus sessions, then persists through `createInsight(user.id, text)`.
- `GET/POST /api/cortex/insight` reads or creates insights for the authenticated user.
- `GET /api/cortex/memory` loads learner memory and may generate learning/recommendation insights as a read-side effect.

Deletion implications:

- `user_careers` is a direct account-owned relation; delete only the departing user's rows and preserve shared career catalogue records.
- Focus completion and memory/insight generation are active writers. They must be stopped or lifecycle-fenced before the deletion snapshot, including any database projection functions and background tasks.
- Insight text and generated memory may reproduce source learner data. Deleting a profile or clearing only `user_id` is not sufficient if the content remains identifying.
- The exact writer and consumers for `daily_focus`, `insights_archive` and `user_cortex` are not fully established by this source trace. Their current RLS/column metadata alone does not justify automatic deletion.

Status: **BLOCKED** for automated focus/insight/cortex cleanup until all writers, projections, cached outputs and payloads are reconciled.

### 10.5 Explicitly unverified items

This trace did not establish:

- All callers of the WhatsApp service modules, provider retry/webhook behavior outside the inspected route, or retention controls at the messaging provider.
- Whether all generated draft fallback writes reach the local JSON file in every deployment mode, or whether any backup/log retains it.
- Every writer, trigger, scheduled job and consumer for `daily_focus`, `insights_archive` and `user_cortex`.
- A reliable cross-device mapping from anonymous/session IDs to an account.
- Complete provenance from approved generated drafts to every copied/shared lesson and downstream cache.

The manifest remains **BLOCKED**. No schema, production rows, Auth users, channel identities, link codes, receipts, analytics, files or Storage objects were changed by this audit.


## 11. Focus, Cortex memory and course-generation writer reconciliation (read-only, 2026-12-20)

This follow-up resolves several open questions from section 10. It combines branch source inspection with read-only live catalog queries. It does not establish that every Edge Function is deployed or that every local-device record is synchronised.

### 11.1 Focus completion: two source paths, one missing live RPC

Web path:

- `src/app/api/focus/complete/route.js` authenticates the caller, then invokes `public.complete_focus_session` with the authenticated user's client session ID, duration, start time and mode.
- The repository migration `supabase/migrations/20261217160000_atomic_focus_session_xp.sql` defines that RPC. It inserts a row into `focus_sessions` and updates `profiles.xp/level` in one transaction, with idempotency on `(user_id, client_session_id)`.
- The live `pg_proc` catalog query for `public.complete_focus_session` returned **no matching function** in the inspected Supabase project. The migration file therefore cannot be treated as proof that the RPC is installed in the live schema. The web route's RPC dependency is a deployment/schema-drift issue that must be reconciled before release.

Native/Edge path:

- `supabase/functions/native-focus-complete/index.ts` is a second source-defined writer. It authenticates a user token, directly upserts `focus_sessions` using `user_id` and `client_session_id`, then separately calls `increment_profile_xp`.
- This path does not call `complete_focus_session`; the session insert and XP update are separate operations. It has no account-deletion lifecycle/advisory lock check in the inspected source. Its deployed status and all callers remain unverified.
- The native path therefore cannot be assumed to inherit the web RPC's idempotency, atomicity or any future deletion fence. It must be either retired in favour of one canonical fenced writer or independently updated and race-tested before worker approval.

Additional focus data:

- `focus_sessions` has an AFTER INSERT/UPDATE notification trigger, `notify_focus_session_completed`, which emits a learner notification for qualifying completed sessions. Notification/outbox side effects must be included in the fence and drain plan.
- `src/lib/local-first/focus.ts` stores a current focus-session snapshot and daily statistics in the device's local-first store, keyed by account ID. Server-side deletion cannot erase disconnected devices; local logout/account-removal cleanup and eventual sync conflict behavior need a separate device-data policy.
- The source-defined web and native focus writers do not establish any writer for `daily_focus`. No automatic disposition is approved for that table.

Status: **BLOCKED** for focus-session worker cleanup until live RPC/migration drift is reconciled, both source paths and deployment state are inventoried, notification side effects are fenced, and device-local copies are covered.

### 11.2 Cortex memory: actual server table and local copies

Observed source and schema:

- `src/lib/cortex/memory.ts` reads and upserts `cortex_memory` by exact `user_id`. The live table contains learner-derived JSON arrays (subjects, weak/strong subjects, preferred study hours, exam scores, streak history), performance summaries and generated insight text.
- `src/lib/cortex/memoryTracker.ts` updates that memory from study sessions, exam results, lesson completion and streak updates. `updateStreak` also writes a mirror value to `profiles.streak` through a service-role client.
- The same module can write a complete local copy through `src/lib/local-first/cortex-memory.ts`, where records are keyed by account ID in the local-first store.
- `src/lib/cortex/localLearnerMemory.ts` additionally stores recent topics, mistakes and learning objectives in browser `localStorage` under one fixed key that is not scoped by account ID in the inspected implementation. Its clear/transfer behavior on logout or account switch needs review; do not assume deleting a server row removes it.
- `GET /api/cortex/memory` can generate learning/recommendation summaries when the stored values are absent. `POST /api/insights/generate` and `POST /api/cortex/insight` persist generated text in `cortex_insights`. The `cortex_insights` insert trigger emits a notification, so insight creation is also a notification writer.
- The `user_cortex` table remains in the schema inventory, but this targeted source trace did not establish a current writer for it. It must not be conflated with the actively used `cortex_memory` table.

Deletion implications:

1. Fence the memory-tracker entry points and all callers that can update memory after the account freeze. A deletion snapshot taken before an in-flight tracker write is not stable.
2. Delete the exact account-owned `cortex_memory` and `cortex_insights` rows only after dependent event/projection writers are stopped.
3. Treat generated insight text and JSON summaries as personal content, not harmless counters.
4. Define how web/native local-first records and the unscoped browser localStorage memory are cleared on each device, including offline devices that reconnect after deletion.
5. Keep `daily_focus`, `insights_archive` and `user_cortex` blocked until their writers and payloads are positively identified or their dormant status is independently verified against all deployed clients and jobs.

Status: **BLOCKED** for complete Cortex-memory erasure until server writers, projections, notification side effects, device-local persistence and cross-device reconnect behavior are tested.

### 11.3 Generated courses: direct generation path in addition to moderation approval

Additional source path:

- `src/lib/cortex/generateCourse.ts` defines `generateCourseDraft`, which inserts a user-owned `generated_course_drafts` row containing the generated course JSON.
- The same module defines `generateCourseForUser`, which can immediately create a learner subject, insert generated `learn_lessons`, insert prerequisite edges and upsert a `learning_paths` row. This is a second content-creation path distinct from the admin approval path described in section 10.3.
- The direct path performs multiple Supabase writes rather than one transaction in the inspected source. The AI generation call also receives the user ID for usage accounting.
- The admin approval route has its own multi-step writes and local JSON fallback. These paths must both be fenced; stopping only the moderation endpoint is insufficient.

Deletion implications:

- Freeze must stop generation before the first write and prevent an in-flight generation from creating drafts, subjects, lessons, prerequisite edges or learning paths after the snapshot.
- Every generated lesson/subject must be traced to its originating draft and classified as private learner content or retained/shared educational content. A draft's deletion does not prove its copied content has been removed.
- The local JSON fallback, AI usage logs, caches and any exported course content remain separate persistence surfaces requiring explicit ownership and retention decisions.

Status: **BLOCKED** pending a complete caller inventory, atomic/fenced generation design, provenance mapping and A/B integration tests.

### 11.4 Remaining source and deployment gaps

- The native focus Edge Function is deployed ACTIVE (version 3), but its caller inventory and retry behavior have not been established.
- All callers of `trackStudySession`, `trackExamResult`, `trackLessonCompletion` and `updateStreak` have not yet been reconciled against the account lifecycle.
- Device-local deletion and offline-device reconnect handling are not implemented or verified by this audit.
- `daily_focus`, `insights_archive` and `user_cortex` do not have a complete positive writer/consumer disposition in this pass.
- No production schema, row, Auth user, local device, Storage object, Edge Function or provider state was changed.

The manifest remains **BLOCKED**. The new findings expand the writer inventory; they do not authorise a deletion worker, migration application, account freeze or cleanup.


## 12. Deployed Edge Function writer cross-check (read-only, 2026-12-20)

The connected Supabase project's Edge Function registry was inspected, and selected deployed function sources were retrieved. This confirms that some source-defined paths are not hypothetical: they are currently ACTIVE in the inspected project. Registry status is not proof that every external caller is still in use.

### 12.1 Confirmed active focus bypass

- Supabase lists `native-focus-complete` as **ACTIVE, version 3**.
- Retrieved deployed source confirms it authenticates the user's JWT, upserts `focus_sessions` directly with `user_id = user.id`, then calls `increment_profile_xp` separately.
- The deployed source contains no read of `account_deletion_lifecycle`, no per-user advisory transaction lock and no call to the account-deletion fence. A freeze that protects only the web `complete_focus_session` RPC would therefore not stop this active native writer.
- The deployed Edge Function source hash was returned by the Supabase registry; this audit did not deploy or modify the function.

This is a confirmed lifecycle-fence gap, not merely a source/deployment uncertainty. It must be closed before any account freeze or deletion worker is enabled.

### 12.2 Other confirmed active learner-memory writers

The project registry also reports:

- `native-learn-memory`: **ACTIVE, version 2**. Its deployed source reads and writes `learner_brain_events` using the authenticated account's exact `user_id`; it stores learner topic, event type, outcome and metadata. It can be used to append new learning signals after a freeze unless fenced.
- `native-past-paper-activity`: **ACTIVE, version 1**. Its deployed source inserts `learner_brain_events` rows for completed paper activity with the authenticated account's `user_id`, subject/topic and paper/syllabus metadata.
- `native-learn-generate`: **ACTIVE, version 15**. Its deployed source reads account-scoped `learner_brain_events` and `topic_mastery` to build learner context, and consumes a per-user AI generation slot. Its complete write/output persistence path and callers require a separate review.
- `native-task-complete`: **ACTIVE, version 6**. Its deployed source updates the authenticated user's task and calls `insert_canonical_cortex_event` to persist a task-completion Cortex event. The task update and event write are not shown as one transaction in the Edge Function source.

These are additional ingress paths into learner activity and derived state. The account lifecycle fence must cover all deployed native Edge Functions, not just Next.js routes and the exam outbox. The native function list also includes active push/notification functions; their delivery queues and notification rows must be drained or cancelled by exact account ownership before Auth deletion.

### 12.3 Required next verification

1. Inventory every ACTIVE Edge Function and classify whether it reads, creates or mutates account-owned data, derived state, notifications, external provider state or AI usage records.
2. For each writer, establish the authenticated user identity, service-role use, transaction boundary, idempotency key, retries, and whether the same account lifecycle lock is acquired before the first write.
3. Add disposable A/B race tests for freeze-versus-native-focus, learner-memory event insertion, task completion, paper activity and generation.
4. Verify all deployed function versions after any proposed code change; repository source alone is not deployment evidence.
5. Include device-local state and offline reconnect in the same account-removal policy, without pretending a server-side Auth deletion can remotely erase an offline device.

Status: **BLOCKED**. No Edge Function was deployed, disabled or modified. No production data, schema, Auth account, Storage object, notification or provider identity was changed.


### 12.4 Live exam worker is still the pre-fence implementation

The active Supabase registry reports `process-exam-outbox` as **ACTIVE, version 6**. Its deployed source was retrieved and compared with the branch source:

- Deployed version 6 calls `claim_exam_completion_outbox`, then performs Cortex event, score, topic mastery, analytics, cache invalidation and notification writes from application code, and finally calls `finish_exam_completion_outbox`.
- The branch source calls `claim_exam_completion_outbox` and delegates all side effects plus final completion to `process_exam_completion_outbox`. This is the intended atomic processor added by PR #714.
- The deployed version therefore does **not** yet run the branch's atomic processor. A successful branch test is not proof that the production worker has been upgraded.

Read-only live catalog checks returned:

| Object | Live result |
|---|---|
| `public.account_deletion_lifecycle` | Absent |
| `public.process_exam_completion_outbox(uuid,uuid)` | Absent |
| `public.complete_focus_session(uuid,integer,integer,timestamptz,text)` | Absent |
| `public.complete_native_exam_attempt(...)` | Present |

The absence of the lifecycle table and atomic exam processor is consistent with PR #714 remaining unmerged and its migration not being applied. No production migration was applied during this audit.

### 12.5 Native exam completion is a separate unfenced writer

- The active `native-exam-sim` Edge Function is **ACTIVE, version 8**. Its deployed source calls `complete_native_exam_attempt` after marking an exam.
- The live function definition was retrieved. It inserts into `native_exam_attempts`, records an exam score, projects `topic_mastery`, records `learning_events` analytics through `record_exam_completion_analytics`, and marks the user's `native_exam_papers` row completed.
- The live definition does not acquire the account lifecycle advisory lock or check a frozen lifecycle row. It is not the same pipeline as `exam_completion_outbox` and is not protected by the branch's exam outbox migration.
- The active native exam Edge Function also creates user-owned `native_exam_papers` before submission. Both paper creation and attempt completion need a freeze barrier; fencing only the outbox does not cover native exams.

This is another confirmed gap in the live writer graph. The future lifecycle migration must cover this native RPC and any other exam completion path, with transaction-level A/B race tests and idempotent retry behavior.

The manifest remains **BLOCKED**. The active deployed worker/function versions, live catalog objects and branch source have now been distinguished explicitly. No production migrations, function deployments, account freezes, deletions, Storage cleanup or provider changes were performed.


### 12.6 Active push and engagement workers are additional lifecycle writers

The Supabase registry reports these functions as ACTIVE in the inspected project:

- `generate-learning-engagement`: version 1.
- `dispatch-push-outbox`: version 3.
- `send-push-notification`: version 6.
- `register-push-device`: version 1.

Observed behavior:

- `generate-learning-engagement` scans active learner profiles, reads notification preferences, unfinished lessons and (when no unfinished lesson is found) the latest `daily_focus` recommendation, then inserts personalised `app_notifications` using the service-role client. It has no lifecycle-state check in the retrieved source. It is a background writer that can recreate a departing user's notification after a cleanup snapshot.
- `dispatch-push-outbox` claims push jobs through `claim_push_delivery_outbox`, sends them through `send-push-notification`, and finishes/retries the lease.
- The live `claim_push_delivery_outbox` function claims queued/retry/expired-processing jobs without checking account lifecycle state. The live `finish_push_delivery_outbox` function can mark a claimed job sent or retry it; neither function checks a frozen account.
- `send-push-notification` resolves the notification, reads the owning user's notification preferences and device tokens, then sends to Firebase Cloud Messaging. A delivery already in flight is an external side effect and cannot be made atomic with a PostgreSQL freeze by simply changing a row afterwards.
- `register-push-device` writes or deletes `push_device_tokens` through a service-role client after authenticating the user. A frozen account must not be able to re-register a device token during deletion.

Deletion implications:

1. Fence engagement generation before it inserts a notification for a frozen account.
2. Resolve push job ownership through `notification_id -> app_notifications.user_id`; do not guess an owner column on the outbox.
3. Stop new push claims for frozen users, invalidate outstanding leases, and wait for in-flight deliveries to settle or explicitly record their external outcome before deleting tokens/notifications.
4. Prevent device-token registration after freeze; revoke tokens only for the exact departing account and preserve other accounts' devices.
5. Test freeze-versus-engagement, freeze-versus-claim, freeze-after-claim/before-send, retry-after-freeze and token-registration races. External FCM delivery must be treated as a separate irreversible boundary.

Status: **BLOCKED**. The active push/engagement worker graph and live claim/finish RPCs are not lifecycle-fenced in the inspected deployment. No notification, push token, outbox row or provider state was modified.


### 12.7 Active AI generation limits and remaining native activity ingress

Additional deployed-source and live-RPC checks:

- `native-cortex-verify` is **ACTIVE, version 3** and `native-learn-generate` is **ACTIVE, version 15**. Both call `consume_native_ai_generation_slot(p_user_id)`.
- The live `consume_native_ai_generation_slot` definition inserts or updates `native_ai_generation_limits` for the supplied user ID. It does not check `account_deletion_lifecycle` or acquire the account lifecycle advisory lock. These calls are account-specific writes that can continue during deletion unless fenced.
- `native-past-paper-activity` is **ACTIVE, version 1** and inserts account-owned `learner_brain_events` after paper activity.
- `native-learn-memory` is **ACTIVE, version 2** and inserts account-owned `learner_brain_events` for lesson opens/check-ins/reading signals.
- `native-task-complete` is **ACTIVE, version 6**. It updates the account's `tasks` row and then separately calls `insert_canonical_cortex_event`; the two writes are not one transaction in the Edge Function source.
- `native-exam-sim` is **ACTIVE, version 8** and creates `native_exam_papers` before it calls the unfenced completion RPC. The paper row is a separate account-owned object requiring exact deletion or retention treatment.
- `generate-learning-engagement` is **ACTIVE, version 1**. It reads `daily_focus` to personalise a reminder when no in-progress lesson is available, then writes an `app_notifications` row. This confirms a consumer of `daily_focus`, not a writer; the `daily_focus` writer remains unresolved.
- `cortex-ai-health` and `cortex-gemini-probe` are also listed ACTIVE, but this pass did not establish account-owned data writes in their retrieved source.

The above functions show that the current writer inventory must include native lesson memory, past-paper activity, task completion, AI rate-limit state and native exam paper creation, not only the obvious account-data tables. External AI requests and provider-side logs also need to be stopped/reconciled before the final deletion snapshot.

Status: **BLOCKED**. No deployed function or RPC was modified. The registry/source inspection did not establish all callers, retries, scheduled invocations or provider retention for these functions.


## 13. Full active Edge Function registry and database-trigger cross-check (read-only, 2026-12-20)

The connected Supabase registry was enumerated in full. It returned **15 ACTIVE Edge Functions**. Each deployed source was retrieved and checked for table/RPC targets. This is a deployment snapshot, not proof that every scheduled trigger or external caller is known.

### 13.1 Active Edge Function inventory

| Active function | Version | Observed account/data behavior | Lifecycle finding |
|---|---:|---|---|
| `native-learn-memory` | 2 | Reads profiles/subjects and inserts `learner_brain_events` | No lifecycle check found |
| `process-exam-outbox` | 6 | Calls score/mastery/analytics/cache/notification functions, then claim/finish outbox RPCs | Deployed source is older multi-step processor; branch atomic processor is absent live |
| `cortex-ai-health` | 5 | Health endpoint; no database table/RPC target found in source scan | No account row write observed; provider/telemetry behavior still requires review |
| `cortex-gemini-probe` | 3 | Gemini probe; no database table/RPC target found in source scan | No account row write observed; request/provider logging and caller context remain to review |
| `native-focus-complete` | 3 | Upserts `focus_sessions`, separately increments profile XP | No lifecycle check found |
| `native-exam-sim` | 8 | Creates `native_exam_papers`; consumes AI generation slot; calls native exam completion RPC | Completion RPC has no lifecycle lock; paper creation also unfenced |
| `native-task-complete` | 6 | Updates `tasks`; calls canonical Cortex event RPC; reads curriculum data | Separate task/event writes; no lifecycle check found |
| `register-push-device` | 1 | Upserts/deletes `push_device_tokens` | No lifecycle check found |
| `native-cortex-verify` | 3 | Reads learner profile/curriculum/mastery/events; consumes AI generation slot | Rate-limit row write has no lifecycle check |
| `send-push-notification` | 6 | Reads notification/preferences/device tokens and sends FCM; can prune invalid device tokens | External delivery is not transactional with account freeze |
| `generate-learning-engagement` | 1 | Reads profiles, preferences, lessons and daily-focus; inserts `app_notifications` | Background notification writer has no lifecycle check |
| `dispatch-push-outbox` | 3 | Claims, sends and finishes push delivery jobs | Live claim/finish functions have no lifecycle check |
| `native-learn-generate` | 15 | Reads learner events/mastery and consumes AI generation slot | Per-user rate-limit row write has no lifecycle check; generation outputs/callers need full trace |
| `native-past-paper-activity` | 1 | Reads papers/syllabi and inserts `learner_brain_events` | No lifecycle check found |
| `native-exam-paper` | 4 | Reads profiles/subjects/past papers and uses `past-papers` Storage | Exact generated object ownership/cleanup and upload cancellation need review |

The source scan found no literal lifecycle table, freeze RPC or advisory lock reference in these active Edge Function sources. Some functions call database RPCs, so the database definitions were separately inspected where relevant. No function was deployed, disabled or modified.

### 13.2 Authenticated offline-sync RPC is a high-priority write ingress

Live database catalog and routine grants establish:

- `public.apply_sync_mutation(text,text,text,jsonb,bigint,bigint,text)` is executable by the `authenticated` role.
- It accepts only `tasks`, `subjects` and `learn_lessons`, derives the account from `auth.uid()`, and checks record ownership.
- It performs create/update/delete operations on those tables and updates `sync_revisions`.
- It uses per-record optimistic versioning, but it does **not** check `account_deletion_lifecycle` or acquire the account lifecycle advisory lock.

This is a direct authenticated write ingress, not merely a background job. A user/device that remains authenticated during a deletion freeze could continue syncing task, subject or lesson changes unless this RPC is fenced. A snapshot taken before queued offline mutations arrive would be incomplete.

Required treatment:
1. Make lifecycle state and sync mutation serialize on the same per-user transaction lock.
2. Reject new mutations for frozen users before any revision or domain-row write.
3. Drain or explicitly cancel already queued mutations, with deterministic device/client version handling.
4. Test create/update/delete for all three stores racing against freeze, including delayed offline reconnect and duplicate retries.
5. Preserve the existing ownership and conflict semantics.

### 13.3 Database trigger graph adds hidden writes and shared-content side effects

The live `information_schema.triggers` inventory shows important trigger-driven behavior:

- `learn_lessons` inserts/updates create traction events; completion transitions create Cortex events; lesson changes are recorded for native sync; curriculum objectives are synchronised; and sufficiently complete lessons can be copied into `lesson_library`.
- `focus_sessions` insert/update can create notifications.
- `cortex_insights` inserts create notifications.
- `app_notifications` inserts enqueue push delivery rows.
- `profiles` insert/update synchronises subject catalog and leaderboard projections.
- `teacher_learner_messages`, `school_announcement_recipients`, `teacher_tutorial_reviews`, `lesson_quiz_attempts`, `study_plans` and `user_achievements` have notification-producing triggers.

These triggers execute within the transaction of their parent write, but they do not independently establish that the account is active. The lifecycle gate must therefore sit at the database write boundary or be enforced by every relevant writer/RPC, and the trigger's secondary rows must be included in deletion/retention classification.

A particularly important shared-content rule: `publish_lesson_to_library` can copy lesson title/topic/blocks/search text into shared `lesson_library` after a learner's lesson reaches the configured progress/content threshold. Deletion must trace source provenance and classify the published copy before deleting the private source. It must not assume every generated lesson is purely private or delete shared library material by a broad user predicate.

### 13.4 RPC privilege and boundary observations

- `apply_sync_mutation` and `insert_canonical_cortex_event` are executable by `authenticated`.
- The examined worker claim/finish RPCs, native exam completion RPC and native AI generation-slot RPC are executable by `service_role` and `postgres`, not `authenticated` in the live routine grants. Their Edge Function callers still need lifecycle enforcement because service-role calls bypass ordinary RLS.
- `insert_canonical_cortex_event` checks `auth.uid() = p_user_id`, but has no lifecycle check. It inserts a `cortex_events` row; its trigger invalidates/rebuilds recommendation cache state.
- `complete_native_exam_attempt` is SECURITY DEFINER and performs score, topic mastery, learning analytics and paper-completion writes in one transaction, but it does not acquire the account lifecycle lock. It needs a shared-lock/frozen-state check at the start of the same transaction.
- `consume_native_ai_generation_slot` is SECURITY DEFINER and writes `native_ai_generation_limits` by supplied user ID, without lifecycle validation. Only trusted service-role callers currently have execute permission in the inspected catalog, but all deployed callers must be fenced.

Status: **BLOCKED**. The active registry, authenticated sync ingress and trigger graph expand the writer inventory substantially. This section does not claim the full 95-table inventory is complete, nor that every application writer, scheduled invocation, Storage object, external processor or offline client has been reconciled.


## 14. Offline sync, device persistence and sign-out lifecycle audit (read-only, 2026-12-20)

The branch's offline sync contract and implementation were inspected alongside the live apply_sync_mutation RPC. This section distinguishes account-scoped local records from unscoped browser storage and from queued writes that can replay after reconnect.

### 14.1 Authenticated sync relay and queued mutations

- src/app/api/sync/route.ts authenticates with the Supabase server client and calls the live apply_sync_mutation RPC for tasks, subjects and learn_lessons.
- src/lib/offline/sync.ts reads queued mutations only for the currently authenticated user.id, validates payload ownership, then sends them to /api/sync. It also syncs projects, pending generated lessons and exam submissions through separate paths.
- src/lib/offline/mutationQueue.ts stores mutations in IndexedDB database shadecode-offline-mutations, keyed by mutation ID and indexed by ownerId. The approved mutation stores include tasks, subjects, lessons, projects, project evidence and project milestones.
- The queue is owner-scoped, which helps prevent cross-account replay, but the inspected queue has no bulk clearUser/purge API. The general local-first store has clearUser(userId), but it deletes only that store's records, operations and conflicts.
- src/contexts/UserContext.tsx handles SIGNED_OUT by clearing service-worker route caches, clearing the remembered user ID, stopping auto-sync and clearing in-memory user/profile state. It does not call localFirstStore.clearUser, purge the mutation queue, clear offline lessons/notes/quizzes, clear account-specific profile cache entries or clear all other local persistence.
- This behavior is consistent with preserving offline work across ordinary sign-out, but it is not an account-deletion erasure flow. A later sign-in by the same user can make queued writes eligible for replay unless the server-side freeze blocks every ingress.

### 14.2 Additional sync paths outside the revision-aware relay

- src/lib/projects/sync.ts sends queued projects and project_evidence directly through Supabase table upsert/delete calls. It does not use /api/sync or apply_sync_mutation, so it needs its own lifecycle gate or a database-level write barrier.
- src/lib/offline/sync.ts also flushes pending generated lessons through retryPendingGeneratedLessonSync and queued exam submissions through /api/exam/mark. Those are separate account-data ingress paths and must be included in freeze/drain tests.
- src/lib/cortex/verify/learning-event-outbox.ts keeps up to 100 compact learning events per account in localStorage under a user-specific key and flushes them to authenticated POST /api/intelligence/events. That route writes cortex_events through insert_canonical_cortex_event and then attempts mastery projection through a service-role client. Neither the authenticated RPC nor the service-role projection currently checks the deletion lifecycle.
- The generic local mutation queue also allows project_milestones, but the inspected syncProjectMutations implementation only flushes projects and project_evidence. The actual milestone writer/consumer path still needs to be located and reconciled.

### 14.3 Local data surfaces and ownership gaps

| Local surface | Observed identity/cleanup behavior | Deletion implication |
|---|---|---|
| shadecode-local-first IndexedDB | Records, operations and conflicts indexed by user ID; clearUser exists | Not called by the inspected sign-out handler; account deletion needs explicit device cleanup |
| shadecode-offline-mutations IndexedDB | Queue rows carry ownerId; no bulk owner purge method found | Pending mutations can remain on device; add explicit owner-scoped cancellation/purge after freeze and preserve an auditable completion result |
| Offline lessons/notes/quizzes storage | Several stores use owner-scoped keys/indexes | No account-deletion clear method was identified in the inspected storage module |
| Cortex memory localFirst copy | Exact account ID in record key and owner field | Clear exact user record on each device |
| Focus localFirst copy | Exact account ID in record key and owner field | Clear exact user record and statistics on each device |
| Verify learning-event outbox | localStorage key includes account ID; bounded to 100 events | Cancel queued events and ensure server rejects delayed flushes after freeze |
| shadecode:cortex:learner-memory:v1 | Fixed localStorage key with no account ID in key or stored object | Ownership cannot be safely attributed across account switches; needs account-scoped versioning or explicit manual review/clearing policy |
| shadecode:profile:{userId} | Per-account localStorage cache | Clear exact departing account's profile cache on that device |
| shadecode-student-local IndexedDB projects | StudentProject records have no owner field in the inspected type/store; get/put/delete operate by project ID only | Unresolved ownership. Do not delete these records by guessed account association; add explicit ownership and migration/review path first |

The browser app's ordinary sign-out intentionally preserves local learner work and does not prove that local data is deleted. A server-side Auth deletion cannot remotely erase an offline device. The release contract must therefore distinguish (a) server deletion completion, (b) known online device cleanup, and (c) outstanding offline devices whose local copies can only be cleared when they reconnect or are manually handled.

### 14.4 Required lifecycle and offline deletion contract

1. Freeze the account at the database boundary before accepting new sync, event, project, lesson-generation, exam, focus or AI-generation writes.
2. Serialize all authenticated and service-role writers with the same per-user lifecycle lock; ordinary RLS is not sufficient for service-role paths.
3. Stop auto-sync and reject delayed requests for frozen users. Drain/cancel server-side queues and record the status of each offline queue family.
4. Add owner-scoped local cleanup for the mutation queue, local-first records/operations/conflicts, offline lessons/notes/quizzes, exam submissions/results, focus/memory records, verify-event outbox, profile cache and all additional stores.
5. Resolve unscoped local learner memory and unowned project records before promising complete device erasure.
6. On a frozen account reconnect, the client must receive a clear deletion status and must not replay pending mutations. It should clear the exact account's local data only after safely distinguishing that account from any other local user.
7. Add two-account/device tests: account A pending writes must never replay as B; freeze A while offline; reconnect A after Auth deletion; duplicate replay after freeze; shared-device sign-out/account-switch; local data ownership ambiguity; and partial cleanup retry.
8. Keep the server-side deletion status honest: an account can be deleted from the server while known offline devices still require local cleanup. Do not report complete device erasure until the device state is accounted for.

Status: BLOCKED. This audit found intentional persistence-preserving sign-out behavior, a generic sync RPC, direct project sync writes, separate learning-event/exam/generation queues, unscoped learner-memory storage and local project records without an owner field. No local device data, production data, schema, account or queue was modified.


## 15. First additional writer fence: authenticated offline sync (branch implementation, validation pending)

Following the live sync ingress finding in sections 13.2 and 14.1, the branch now includes an additive fence for the existing authenticated sync RPC.

### 15.1 Implementation

New migration: supabase/migrations/20261220270000_sync_mutation_deletion_fence.sql

- Adds public.lock_active_account_for_write(), a narrowly scoped SECURITY DEFINER helper with no user-supplied account ID. It derives identity only from auth.uid().
- The helper acquires the exact advisory transaction lock used by freeze_account_for_deletion: hashtextextended(user_id::text, 928374).
- It checks account_deletion_lifecycle after acquiring the lock and raises the stable Account is frozen error for frozen accounts.
- Replaces apply_sync_mutation with the same allowlist, ownership checks, optimistic revision protocol and task/subject/lesson behavior as the live implementation, but calls the lifecycle helper before any revision or domain-row read/write.
- Preserves authenticated sync semantics for active accounts. A frozen account cannot create, update or delete tasks, subjects or lessons through this RPC.
- The helper is executable by authenticated users but takes no arbitrary user ID; public and anon execution are revoked. The sync RPC retains explicit authenticated/service_role grants.

API response:
- src/app/api/sync/route.ts maps the exact frozen-account error to HTTP 423 with code ACCOUNT_FROZEN.
- The response does not disclose database details and does not acknowledge/remove the queued local mutation.

### 15.2 Isolated contract

New fixture/test/workflow:
- supabase/tests/fixtures/account_deletion_sync_fence_schema.sql
- supabase/tests/account_deletion_sync_fence.test.sql
- .github/workflows/account-deletion-sync-fence.yml

The isolated PostgreSQL contract covers:
1. Normal task create/update, subject create and lesson-progress update.
2. Frozen-account rejection before either domain rows or sync revisions change.
3. Account B remaining able to sync while account A is frozen.
4. A write-first race where an in-flight sync holds the shared advisory lock and freeze waits; after freeze commits, a delayed replay is rejected.

The API unit test adds a 423 ACCOUNT_FROZEN assertion in src/tests/server/api/sync.test.ts.

### 15.3 Validation status and limitations

At the time of this manifest update, the new PostgreSQL workflow has been queued by GitHub Actions but has not yet completed. The test is therefore **not yet claimed as passing**. The migration has not been applied to the connected production database.

This fence covers only the authenticated tasks/subjects/learn_lessons revision-aware relay. It does not yet fence direct project sync, pending lesson generation, exam submissions, native focus, native exams, Cortex events/projections, AI generation limits, push/engagement workers, or local device queues. Those remain separate release blockers.

Status: **IMPLEMENTED IN BRANCH; VALIDATION PENDING; NOT DEPLOYED**.


## 16. Direct authenticated table writes remain an important sync-fence bypass (read-only, 2026-12-20)

A follow-up live RLS and table-grant audit was performed after implementing the RPC-level fence in section 15.

The live project grants authenticated table-level write privileges and matching owner-only RLS policies for several tables. Examples:

- tasks: authenticated INSERT/UPDATE/DELETE, policy permits own user_id.
- subjects: authenticated INSERT/UPDATE/DELETE, policy permits own user_id.
- learn_lessons: authenticated INSERT/UPDATE/DELETE, policy permits own user_id.
- projects, project_evidence and project_milestones: authenticated INSERT/UPDATE/DELETE, policies permit own user_id.
- focus_sessions: authenticated INSERT/UPDATE/DELETE, owner-only RLS policies are assigned to role public.
- cortex_events: authenticated INSERT/UPDATE/DELETE grants; INSERT/UPDATE policies are scoped to auth.uid().

RLS provides account ownership isolation, but the inspected policies do not consult account_deletion_lifecycle. The API relay's new apply_sync_mutation fence therefore does not stop a client with a valid authenticated JWT from writing directly through the Supabase REST/Data API to a table where privileges and RLS permit it. Likewise, service_role writers bypass RLS entirely.

This changes the scope of the implementation gate:

1. Do not describe the new sync RPC migration as a complete sync freeze. It only fences callers that use apply_sync_mutation.
2. Inventory every direct browser/native table write for the affected tables and decide whether it must be routed through a fenced RPC or guarded by a database trigger.
3. Prefer a shared database-level account write guard for the explicitly classified user-owned tables, using the same advisory lock and lifecycle row. It must cover authenticated and service-role paths.
4. Design a narrowly scoped, non-user-forgeable cleanup permit before attaching broad triggers. Otherwise a future deletion worker could be blocked by the very trigger intended to stop writes.
5. Test that direct REST insert/update/delete, RPC sync, service-role writers and cleanup-marker operations all serialize correctly with freeze.
6. Preserve shared records and public library content; do not install blanket guards or delete triggers on tables whose ownership/retention classification remains ambiguous.

This was a read-only policy/grant inspection. No RLS policy, table grant, table row or production schema was changed.

Status: **BLOCKED**. The authenticated sync RPC fence is useful defense-in-depth but must not be treated as a complete account write barrier until direct table and service-role paths are also fenced.


## 17. First-tranche database write barrier (implementation and validation gate, 2026-12-21)

After section 16 identified direct REST/Data API writes that bypass the authenticated sync RPC, a narrow database-level barrier has been added on the branch.

### 17.1 Covered tables

The new migration `supabase/migrations/20261220280000_account_deletion_database_write_barrier.sql` attaches a row-level BEFORE INSERT/UPDATE/DELETE trigger to this explicitly user-owned tranche:

- `tasks`
- `subjects`
- `learn_lessons`
- `projects`
- `project_evidence`
- `project_milestones`
- `focus_sessions`
- `cortex_events`
- `topic_mastery`
- `canonical_learning_projection_ledger`
- `learner_curriculum_objective_progress`
- `recommendation_cache_versions`
- `recommendation_cache_invalidation_events`
- `learner_curriculum_assessment_attempts`
- `lesson_activity_events`
- `lesson_notes`
- `lesson_quiz_attempts`
- `generated_lessons`
- `learner_baseline_attempts`
- `learner_baseline_response_operations`
- `cortex_verify_intervention_assessment_links`
- `cortex_verify_intervention_receipts`
- `native_lesson_changes`
- `academic_contexts`
- `daily_focus`
- `study_plans`
- `cortex_memory`
- `user_cortex`
- `learning_events`
- `learning_signals`
- `learner_brain_events`
- `user_careers`
- `user_past_paper_state`
- `user_question_attempts`
- `user_saved_questions`
- `paper_learning_attempts`
- `paper_learning_sessions`
- `paper_learning_transfer_questions`
- `exam_submission_ledger`
- `exam_result_questions`
- `native_exam_attempts`
- `native_exam_papers`
- `cortex_generation_jobs`
- `native_ai_generation_limits`
- `app_notifications`
- `push_device_tokens`
- `notification_preferences`
- `user_achievements`
- `revision_queue`
- `revisions`
- `learning_paths`
- `platform_channel_identities`
- `platform_channel_link_codes`
- `user_profiles`
- `insights`
- `primary_activity_progress`
- `lesson_votes`
- `exam_logs` (text-keyed owner, strict UUID parser)
- `generated_course_drafts`
- `sync_revisions`
- `exam_mastery_projection_ledger`

The live schema inspection confirmed that each table in this tranche has a canonical non-null `user_id` UUID column. The selected RLS/grant inspection confirmed authenticated direct-write paths for the primary and learner-progress tables, plus service-role writes for the derived projection/cache tables. This is not a claim that all personal-data writers or all 95 tables are covered. The shared `lesson_prerequisites` relation has no `user_id` and is not row-guarded; it is protected from client/service-role TRUNCATE by the global privilege revocation only.

### 17.2 Guard and cleanup permit design

- The generic trigger derives the owner from OLD/NEW row values; it does not accept a client-supplied target account ID. `exam_logs` uses a separate service-role-only trigger that strictly parses the text owner as UUID and rejects invalid identity strings.
- Authenticated writes must match `auth.uid()`; ownership cannot be transferred by UPDATE.
- TRUNCATE bypasses row-level triggers and RLS. The migration therefore revokes TRUNCATE from `anon`, `authenticated` and `service_role` on **all existing tables in the public schema**, closing both direct TRUNCATE and TRUNCATE ... CASCADE bypasses through referencing tables. It also revokes default TRUNCATE privileges for future public tables created by both live default owners, `postgres` and `supabase_admin`. Cleanup must use exact-row DELETE under the transaction permit.
- Both authenticated and service-role writes acquire the same per-user advisory transaction lock and check `account_deletion_lifecycle`.
- Frozen-account writes fail with the stable `Account is frozen` error.
- Service-role cleanup requires a **DELETE-only** permit inserted into a private schema table, keyed by `txid_current()`, the exact frozen user UUID and operation. The trigger does not accept this permit for INSERT or UPDATE.
- Only `service_role` can execute `grant_account_deletion_cleanup_permit(uuid)`; the private schema/table are not granted to client roles. The helper also clears stale permits for that same user from earlier transactions.
- The permit helper only grants a permit for an account already frozen and takes the same advisory lock. A trusted future SECURITY DEFINER cleanup transaction must call it and perform its approved deletes within that same database transaction. Calling it as a standalone RPC does not create a permit that survives into a later request.

### 17.3 Contract tests and limitations

New isolated PostgreSQL contract files:

- `supabase/tests/fixtures/account_deletion_write_barrier_schema.sql`
- `supabase/tests/account_deletion_write_barrier.test.sql`
- `.github/workflows/account-deletion-write-barrier.yml`

The test contract covers active authenticated writes, frozen insert/update/delete rejection across all seventy-six guarded user-owned and nullable-owner tables, global removal of existing public-schema TRUNCATE grants from anon/authenticated/service_role, unaffected account B, service-role writes for an active account, service-role rejection for a frozen account and derived-state writes, transaction-bound DELETE permission with an explicit assertion that the permit cannot UPDATE frozen rows, and a dblink race where an in-flight direct write holds the shared lock while freeze waits. An earlier 13-table contract passed at run `50719564412` / head `a7a4921`. The 23-table baseline contract, global and default-privilege TRUNCATE revocation, native lesson-change suppression, service-role permit and direct-write/freeze race **passed** in GitHub Actions run `50720237687` at head `fd7345b` on PostgreSQL 17. A further 19 UUID-owned academic, Cortex, paper-learning and exam tables have since been added, bringing the migration to 42 guarded tables. A 38-table contract passed in run `50720660178` at head `44211f2`. The full 42-table contract, including the final four table-specific frozen-write assertions, then **passed** in run `50720676764` at head `90de0ad` on PostgreSQL 17. A subsequent run at head `ec3caaa` adds active-account writes on two of the newly added tables and is still pending. This is isolated contract evidence only; the migration has not been applied to production and the complete 95-table/writer inventory remains blocked. Earlier runs exposed and corrected a missing derived-table fixture and PL/pgSQL quoting errors; those failures are not hidden or counted as passes.

The migration has not been applied to the live Supabase project. The SQL contract is an isolated fixture, not a production migration rehearsal. Before expanding the barrier, reconcile trigger ordering and cascade effects on the live schema, and verify every service-role writer. Do not add shared school records, published content, moderation records, platform receipts or unresolved tables to this trigger set.

This first tranche's isolated contract now exercises one direct-write/freeze serialization race, but that test is still pending and does not prove every direct REST writer or trigger/cascade path. It also does not fence every active Edge Function, SECURITY DEFINER RPC, external ingress, local device queue or service-role path. The full table/writer inventory and cleanup worker remain blocked.

The web focus-completion route and Cortex event ingress now translate the stable frozen-account database error into HTTP 423 `ACCOUNT_FROZEN`, including the separate mastery-projection path. This gives clients a terminal lifecycle signal instead of treating a frozen account as a generic retryable server error.

Status: **IMPLEMENTED IN BRANCH; 42-TABLE CONTRACT PASSED; 54-TABLE CONTRACT PASSED; NOT DEPLOYED; NOT A COMPLETE ACCOUNT FREEZE**.


### 17.4 Existing trigger side effects that remain outside the barrier

A second read-only live trigger/function-definition inspection identified downstream effects that the migration now partially addresses; this still does not approve a deletion worker:

- `learn_lessons` has AFTER DELETE trigger `learn_lessons_record_native_change`, calling `private.record_native_lesson_change()`. The migration now replaces that function so it skips creating a new native change row when the owner is frozen, while preserving the normal active-account behavior. `native_lesson_changes` itself is guarded and its TRUNCATE privilege is removed. The isolated contract checks active delete notification, frozen cleanup suppression and exact-row cleanup. This replacement is still validation-pending.
- `learn_lessons` also has INSERT/UPDATE triggers that can publish eligible lesson content into shared `lesson_library`, create traction analytics, bridge completion into `cortex_events`, and update learner curriculum objective progress. The write barrier blocks new frozen-account INSERT/UPDATE operations, but a future cleanup must still preserve or disposition already-published library content and clean downstream personal projections.
- `focus_sessions` has an AFTER INSERT/UPDATE completion trigger that emits a learning notification. The barrier blocks frozen-account INSERT/UPDATE before this trigger, but notification/outbox ownership and cancellation remain separate inventory items.
- `cortex_events` has an AFTER INSERT trigger that writes recommendation-cache invalidation/version rows. The barrier blocks frozen-account inserts, but the cache tables themselves are not yet covered.
- `tasks` has a timestamp trigger; `subjects` has onboarding/catalogue guards. Their effects must be retained when applying the new BEFORE trigger.

No trigger definition or production row was changed during this inspection. The `native_lesson_changes` behavior is an explicit blocker for cleanup sequencing and requires successful regression validation before any worker can delete `learn_lessons`.

Status: **TRIGGER SIDE-EFFECT AUDIT EXTENDED; CLEANUP SEQUENCING STILL BLOCKED**.


### 17.5 Residual user-id write surfaces not yet added to the row barrier

The live `user_id` + table-grant inventory still shows other user-related tables outside the 56-table set. These are intentionally not blanket-added until their ownership, nullability and trigger effects are classified:

- `lesson_votes` is now included in the row barrier. Its AFTER trigger `apply_lesson_vote()` updates the shared `lesson_library` aggregate; the new contract checks that frozen accounts cannot change votes and that permitted cleanup reverses the aggregate exactly.
- `exam_logs` is now covered by a separate strict text-to-UUID trigger.
- `cortex_insights`, `insights_archive`, `study_topics`, `timetable`, `daily_challenges`, `challenge_attempts`, `exam_results`, `exams`, `ai_usage_logs`, `export_logs`, `feedback`, `survey_responses` and `traction_events` now use the nullable-owner lifecycle guard and the Auth cleanup/retention contract. `ai_anomalies` is attribution-neutralized by the Auth trigger but is not in the row barrier because its live RLS policy needs a separate admin-only repair. `platform_channel_message_receipts` remains excluded because it is created before account resolution and stores external channel identifiers.
- `platform_group_members`, `platform_institution_members` and `school_announcement_recipients` are shared relationship/recipient snapshots. Keep their separate retention/cascade policies; do not treat them as ordinary private rows.
- `user_roles` is an authorization surface. The role-assignment retention migration addresses attribution, but freezing/revoking roles needs a separate authorization-safe contract.

The latest live non-null `user_id` inventory now leaves only five public tables outside the 61-table generic/custom row barrier:

- `exam_completion_outbox`: separately protected by the atomic exam outbox lifecycle migration and its claim/process/finish RPC contract; do not put it under the generic delete-only trigger because the atomic processor must mark frozen jobs cancelled.
- `platform_group_members` and `platform_institution_members`: shared relationship rows, handled by the membership/relationship retention contract.
- `school_announcement_recipients`: shared announcement recipient/read-state snapshot, retain its own school-record policy.
- `user_roles`: authorization surface; attribution retention is handled separately, and role revocation needs its own authorization-safe contract.

The remaining unguarded `user_id` tables are primarily nullable-owner analytics/shared records listed above. The migration's global TRUNCATE revocation protects public tables against TRUNCATE and TRUNCATE ... CASCADE, but does not itself block row-level INSERT/UPDATE/DELETE on those unguarded nullable/shared tables. They remain part of the full 95-table writer inventory and worker blocker.


### 17.6 Nullable-owner records, channel receipts and Auth-delete cleanup

A live schema, RLS/grant, FK and application-writer pass classified nullable `user_id` rows. Nullability is not treated as proof of anonymity: the nullable-owner trigger allows ownerless writes only from the anonymous or service role. An authenticated session cannot deliberately set `user_id = NULL` to bypass its account freeze. Non-null owner rows use the same per-user advisory lock and lifecycle row as the original 61-table barrier.

The new `public.enforce_nullable_account_deletion_write_barrier()` covers fourteen additional tables:

- Personal learner data: `cortex_insights`, `study_topics`, `timetable`, `daily_challenges`, `exams`, `exam_results`.
- Personal/support records: `export_logs`, `feedback`, `survey_responses`, `insights_archive`.
- Service-role telemetry/ingress: `ai_usage_logs`, `traction_events`.
- Shared challenge history: `challenge_attempts`, with a transaction- and table-scoped attribution-neutralization permit.
- AI anomaly records: `ai_anomalies`, with admin-only cross-account writes permitted only while the target account is active.

This adds fourteen guarded tables to the 61-table base. The WhatsApp receipt table has its own custom lifecycle trigger, bringing the total to **76 guarded tables**.

#### Auth deletion and private permits

The Auth BEFORE DELETE trigger refuses Auth deletion unless the account is already frozen, takes the same advisory lock, and creates private transaction-bound cleanup/retention permits. It deletes exact-user rows from `ai_usage_logs`, `traction_events`, `exam_logs`, `exam_results`, `feedback`, `survey_responses`, `export_logs`, `insights_archive`, linked `platform_channel_message_receipts`, `platform_channel_identities` and `platform_channel_link_codes`.

Profile/Auth FK cascades remove account-owned Cortex insights, study topics, timetable, exams and daily challenges under the same transaction permit. Challenge score history is preserved but its account ID is cleared and display name becomes `Former learner`. AI anomaly metrics are retained with the user attribution removed and description/recommendation scrubbed.

The private retention permit is transaction-scoped and table-scoped to `challenge_attempts` and `ai_anomalies`. It cannot authorize ownership changes in other tables. The normal cleanup permit remains DELETE-only and is never exposed to client roles. The generic, nullable-owner, text-keyed exam-log and WhatsApp receipt triggers all recognize the private permit for exact-user Auth cleanup, including when Auth runs under its own database role rather than a service-role request JWT.

#### WhatsApp receipt attribution

The webhook claims a receipt before it may know the linked account. The database trigger now resolves an active `platform_channel_identities` row using the exact `(channel, external_user_id)` pair:
- already-linked receipts are attributed on INSERT;
- a receipt claimed just before a successful link-code exchange is attributed on its first subsequent UPDATE;
- a linked account's receipt writes are blocked after freeze;
- Auth deletion removes that account's linked receipts, channel identity and unused link codes;
- another account's linked receipts and unlinked external receipts remain.

No phone-number or external-user identifier is guessed or used as an account key without an active identity mapping.

#### Validation

The isolated PostgreSQL 17 contract checks:
- authenticated and service-role writes to all 76 guarded tables;
- ownerless writes from anonymous/service roles and rejection of authenticated ownerless bypasses;
- exact-user Auth cleanup, FK cascades and shared-record neutralization;
- cleanup permits under an Auth-admin request context;
- active admin writes to anomalies, non-admin denial, and frozen-target rejection;
- WhatsApp receipt auto-attribution, pre-link receipt attribution, frozen writes, and account-isolated cleanup;
- preservation of another user's rows and genuinely unlinked/anonymous records.

Validation history:
- 61-table base barrier passed in run `50721869417`.
- 74-table nullable-owner/Auth cleanup passed in run `50746138995`.
- 75-table WhatsApp receipt barrier passed in run `50746531905`.
- Full 76-table barrier, including the repaired `ai_anomalies` admin policy, passed in run `50746905711` at head `847b839`.

No production migration, Auth deletion, Storage cleanup or worker activation has occurred.

**Still excluded / unresolved:**
- WhatsApp receipts for unlinked external users remain ownerless and retain external user IDs, phone-number IDs and response text. They need a separate TTL/provider-retention and content-scrubbing policy.
- `traction_events` rows with null `user_id` can still contain anonymous/session IDs and arbitrary properties. Cleanup deletes exact authenticated `user_id` rows only; shared browser identifiers are not safe account keys.
- `survey_responses` with null `user_id` may contain `anonymous_id` and free-form answer JSON; they remain outside per-account deletion because no reliable account mapping exists.
- Anonymous feedback, anonymous exam results and other ownerless submissions need a separate retention schedule and content-scrubbing policy.
- Offline devices, queued mutations, local-first databases, provider-side backups/logs, legal/child-consent requirements and all remaining nullable identity-bearing columns still require end-to-end reconciliation before a deletion worker can be enabled.

Status: **76-TABLE DATABASE WRITE BARRIER AND AUTH-CLEANUP CONTRACT PASSED; NOT DEPLOYED; ANONYMOUS/EXTERNAL RETENTION AND FULL 95-TABLE WRITER INVENTORY STILL BLOCK RELEASE**.


### 17.7 Remaining identity columns and exact no-FK cleanup

A second pass across UUID identity-like columns found additional reviewer/approver references beyond `user_id`. These are not ordinary learner-owned rows: the review/approval record is shared, so the event is retained and only reviewer attribution is neutralized.

The new custom reviewer trigger `public.enforce_reviewer_identity_lifecycle_barrier()` covers:
- `generated_course_approvals.approved_by` (the column becomes nullable; add `approved_by_label`);
- `generated_course_drafts.approved_by` (add `approved_by_label`; the departing user's own drafts are deleted, while another user's draft retains content and receives neutral approver attribution);
- `curriculum_verification_events.reviewer_id` (add `reviewer_label`);
- `content_reviews.reviewer_id` (make nullable and add `reviewer_label`);
- `exam_question_topic_proposals.reviewer_id` (add `reviewer_label`).

All five attribution fields are fenced on INSERT/UPDATE using the same per-user advisory lock and lifecycle row. A private transaction-scoped retention permit permits only the reviewer/approver field to be set to NULL with the label `Former reviewer`; it cannot change the underlying shared review decision or content. The Auth BEFORE DELETE trigger issues these permits and neutralizes exact departing-reviewer rows.

Live evidence:
- `content_reviews` has 83 records, all with reviewer attribution from one account. The migration preserves verdicts/notes and neutralizes the reviewer identity rather than cascading away the records.
- `exam_question_topic_proposals` has 0 rows; its reviewer FK is NO ACTION, so neutralization is required to avoid Auth deletion failure.
- `generated_course_approvals` has 0 rows and no FK on `approved_by`.
- `generated_course_drafts` has 0 rows and no FK on `user_id` or `approved_by`; exact-user drafts are now deleted, while another user's draft retains its content if its approver departs.
- `curriculum_verification_events` has 1 row with no reviewer attribution; the future write path is fenced.

The Auth cleanup trigger now also exact-deletes the no-FK personal stores `daily_focus`, `learning_events`, `revisions`, `topic_mastery`, `user_careers`, `user_cortex` and `generated_course_drafts`. Their exact-user rows are removed under the private transaction DELETE permit. Account-owned rows in `achievements` and `experiment_assignments` are covered by the nullable-owner guard and existing FK cascades. The authenticated experiment-assignment INSERT policy no longer permits `user_id IS NULL`; ownerless experiment assignment ingestion must use the service-side anonymous path.

This extends the previously passing 78-table contract (run `50747229548`, head `b57b6ee`) with four shared reviewer/approval tables, bringing the current branch target to **82 guarded identity-bearing tables**. The expanded contract includes:
- active/frozen reviewer writes;
- Auth deletion preserving review decisions while neutralizing reviewer labels;
- cascade behavior for a departing user's own course draft;
- preservation of another user's draft with a departing approver neutralized;
- exact deletion of the newly classified no-FK learner stores;
- preservation of other accounts' data.

The 82-table contract passed in run `50748327355` at head `54feed4` on PostgreSQL 17. The challenge-attribution regression passed in run `50750604959` at head `ac2ebf5`.


### 17.8 Challenge display attribution and offline-device cleanup

A further identity-column pass found that `challenges.challenger_id` already uses `ON DELETE SET NULL`, but the separate `challenger_name` snapshot would survive and continue displaying the departing account's name. The Auth BEFORE DELETE trigger now changes only that display attribution to `Former learner` before the FK clears `challenger_id`. Challenge score/content remains intact. The isolated fixture and contract now include an A-account challenge row and assert that the row survives with a null identity reference and neutral display name. This is an additional retention assertion, not an additional guarded table.

The same read-only pass confirmed that `ai_anomalies.resolved_by` and `platform_user_relationships.created_by/approved_by` use `ON DELETE SET NULL`; the relationship's subject/related participant FKs cascade the exact relationship row when either participant departs. These do not block Auth deletion, but relationship metadata and other free-text/JSON fields still require the broader privacy/retention review.

The local-device audit has since been extended with explicit owner-scoped erasure primitives:
- `src/lib/local-first/db.ts` now deletes records, operations and conflicts in one IndexedDB transaction using exact `userId` indexes.
- `src/lib/offline/mutationQueue.ts` now supports exact-owner `clearOwner(userId)`, plus an in-memory owner pause that rejects new queue writes during erasure.
- `src/lib/offline/sync.ts` can stop scheduled sync and wait for an active sync cycle to finish before local erasure begins.
- `src/lib/offline/storage.ts` clears owner-indexed lessons, notes, quizzes, progress, tasks and subjects, and scans legacy lesson/note/quiz stores to remove only rows carrying the exact owner field.
- New Project Studio records now carry `ownerUserId`; collection records are keyed and tagged by account; both Project Studio's project database and the separate legacy offline project database have owner indexes and exact-owner cleanup. Recovery snapshots are owner-indexed and project recovery rejects restoring another account's snapshot.
- The `src/lib/cortex/localLearnerMemory.ts` file on this branch still uses the unscoped `shadecode:cortex:learner-memory:v1` key. PR #722 separately introduces the per-owner v2 key, but that change is not present in this branch snapshot. Reconcile the branches before release: clear the exact v2 owner key during local erasure after the migration is integrated, and continue preserving the v1 key because its owner cannot be proven.
- `src/lib/offline/accountLocalErasure.ts` coordinates these local cleanups and returns deletion counts plus unresolved-store warnings. It is an explicit primitive only, not connected to ordinary sign-out or an enabled account-deletion UI.

Legacy Project Studio records/snapshots and `shadecode-student-local` projects without owner fields remain preserved and inaccessible pending ownership review. The legacy `shadecode-project-studio-v1` localStorage collection is also not migrated or deleted because it has no reliable owner attribution. Other unresolved device surfaces include ownerless local cache entries, browser/service-worker caches, independent writers outside `OfflineSync`, device backups and devices that remain offline. A server cannot remotely erase a disconnected device.

The 82-table PostgreSQL contract passed in run `50748327355` at head `54feed4`. The challenge-attribution regression passed in run `50750604959` at head `ac2ebf5`. The atomic exam-outbox contract passed in run `50750605031` at the same head. The new local-erasure TypeScript/test/lint workflow, including cross-account Project Studio queue regression tests, is queued in GitHub Actions (latest run `50752975618`, head `35b3ece`); its result is not yet claimed. No production migration, Auth deletion, Storage cleanup or worker activation has occurred.

Status: **82-TABLE AND CHALLENGE-ATTRIBUTION CONTRACTS PASSED; LOCAL-ERASURE IMPLEMENTATION ADDED, VALIDATION PENDING; LEGACY OWNERLESS DATA AND FULL WRITER INVENTORY STILL BLOCK WORKER IMPLEMENTATION**.


### 17.9 Authenticated request intake and non-destructive worker triage

The server-side request intake now has a dedicated migration and Edge Function:
- `public.request_account_deletion()` requires an authenticated JWT with an `auth_time` no older than ten minutes, serializes duplicate requests on the account advisory lock, and returns the existing active request rather than creating duplicates.
- `account_deletion_requests` has user-scoped SELECT RLS; clients cannot insert, update or delete request rows directly.
- `supabase/functions/request-account-deletion` verifies the bearer token with Supabase Auth before calling the narrowly scoped RPC. The response explicitly reports `deletion_started: false`.

A leased, service-role-only triage queue has also been added:
- `claim_account_deletion_requests` claims at most 25 requests using `FOR UPDATE SKIP LOCKED`, unique claim tokens, five-minute leases and attempt counters. Expired leases can be reclaimed.
- `hold_account_deletion_for_review` requires the matching unexpired token and moves the request to `manual_review`; stale or incorrect tokens cannot move it.
- `supabase/functions/process-account-deletion-queue` is protected by a dedicated worker secret and can only claim requests and place them into manual review. It reports `deletion_executed: false`.
- Neither request intake nor the triage worker freezes accounts, grants cleanup permits, deletes database rows, deletes Storage objects or deletes Auth users.

Isolated PostgreSQL contracts now cover recent-authentication enforcement, request idempotency, account isolation, service-role-only claims, unique leases, invalid-token rejection, expiry/reclaim, retry counters and non-freezing manual-review transitions. The worker workflow also type-checks both deletion Edge Functions. The latest request-intake test correction is at head `8d6ea0c`; worker CI is at head `2fe17ae`. Runs `50764378602` and `50764567466` are queued; neither contract is yet claimed as passing. The earlier request-intake run `50763249292` failed only at the test's attempt to inspect the private lifecycle table as an authenticated role; the test was corrected to perform that assertion as the fixture owner and a new run was triggered.

The complete ownership manifest, full application/background/device writer inventory, exact Storage cleanup, server deletion executor, Auth deletion, user-facing Web/native status flows and independent legal/privacy/child-safety review remain outstanding. The triage worker is intentionally not a deletion worker. No production migration or Edge Function deployment has occurred.

Status: **REQUEST INTAKE IMPLEMENTED; LEASED MANUAL-REVIEW TRIAGE IMPLEMENTED; LATEST CONTRACT RUNS QUEUED; DESTRUCTIVE EXECUTION DISABLED.**

## 2026-12-22 live-catalog reconciliation checkpoint

This addendum supersedes the provisional 95-table / 98-column baseline in section 2 for the specific checks recorded here. It is a read-only production inspection; the branch migration and worker remain un-deployed.

### Expanded owner-column inventory

A fresh information_schema.columns query against the active production project found **83 public tables with a user_id column**. This is a table count, not a complete personal-data count: other owner/actor columns, JSON payloads, text identifiers, external identities, and device/provider copies require separate treatment. The earlier 95-table / 98-column baseline must not be used as a complete current inventory.

The current draft migration 20261220280000_account_deletion_database_write_barrier.sql contains explicit BEFORE INSERT/UPDATE/DELETE account_deletion_write_barrier trigger declarations for the following additional user-linked tables inspected in this pass:

- ai_anomalies
- challenge_attempts
- cortex_generation_jobs
- cortex_verify_intervention_assessment_links
- cortex_verify_intervention_receipts
- daily_challenges
- experiment_assignments
- learner_baseline_response_operations
- learner_brain_events
- learning_paths
- lesson_votes
- native_ai_generation_limits
- primary_activity_progress
- user_achievements
- user_past_paper_state
- user_profiles

These are source-branch declarations only. They are **not installed in production**, and the presence of a trigger does not decide whether its row should be deleted, retained, anonymised, or transferred. The worker still has no approved executable disposition for these tables.

### Aggregate production row counts observed

The following counts are whole-table totals at the time of inspection. No individual user identifiers or row content were selected.

| Table | Total rows |
|---|---:|
| ai_anomalies | 0 |
| challenge_attempts | 0 |
| cortex_generation_jobs | 168 |
| cortex_verify_intervention_assessment_links | 0 |
| cortex_verify_intervention_receipts | 0 |
| daily_challenges | 0 |
| experiment_assignments | 0 |
| learner_baseline_response_operations | 0 |
| learner_brain_events | 705 |
| learning_paths | 43 |
| lesson_votes | 0 |
| native_ai_generation_limits | 0 |
| primary_activity_progress | 0 |
| user_achievements | 6 |
| user_past_paper_state | 9 |
| user_profiles | 80 |

These are not per-account counts and do not establish that all rows are personal or eligible for deletion.

### Required disposition work before worker implementation

1. Add each of the 16 tables above to the disposition register, or explicitly cross-reference an existing register entry. For each, record its exact owner key, primary/unique key, FK delete behavior, downstream references, writers, triggers, RLS, retention semantics, and A/B fixture.
2. Trace cortex_generation_jobs and learner_brain_events first because they contain non-zero production data (168 and 705 rows respectively). Inspect payload columns and worker/retry paths without selecting personal row content.
3. Review learning_paths, user_profiles, user_achievements, and user_past_paper_state for derived/shared references and trigger side effects before classifying them as ordinary account-owned data.
4. Treat lesson_votes as a relationship between a user and a lesson; deleting the vote must not delete or mutate the shared lesson.
5. Verify experiment_assignments against experiment definitions and analytics before deciding whether deletion or aggregate retention is appropriate.
6. Inspect the exact FK targets and delete actions for each table. RLS enabled with zero policies is not evidence of a safe deletion path; it may mean the table is inaccessible through the Data API and only privileged code can mutate it.
7. Repeat the same reconciliation for all remaining owner/actor columns that are not named user_id, including creator/reviewer/sender/recipient/contributor IDs and identifiers embedded in JSON or text.

### Verification boundary

The 16 trigger declarations were checked in the current PR branch source. Production counts and column metadata were queried read-only. No production migration, policy, trigger, Auth account, row, Storage object, freeze, or deletion request was changed or executed. This checkpoint does not unblock the worker.

### Deep trace: Cortex generation queue and learner brain events (2026-12-22)

The live catalog confirms both tables have a direct Auth foreign key with ON DELETE CASCADE. This describes database behavior only; it does not replace the account lifecycle fence or prove that all asynchronous work has stopped.

**cortex_generation_jobs**
- Live total: 168 rows.
- Primary key: id (UUID); user_id is NOT NULL and references auth.users(id) ON DELETE CASCADE.
- Payload-bearing fields include request, partial, result, and error (JSONB). The row also carries status/stage, progress counters, retry_count, heartbeat_at, lease_id, and lease_until.
- The live status constraint includes queued, warming, generating, partial, complete, failed, and cancelled.
- Live RLS policies permit authenticated users to insert/select/update only their own jobs. The table is RLS-enabled.
- Live service-role routines identified by catalog source inspection: claim_cortex_generation_job, checkpoint_cortex_generation, and reconcile_cortex_generation_job. The checkpoint routine updates the job and can insert/update a corresponding learn_lessons row in the same database transaction.
- The draft lifecycle migration declares a BEFORE INSERT/UPDATE/DELETE account_deletion_write_barrier on this table. The related learn_lessons table is also guarded in the draft migration. These triggers are not installed in production.
- Required worker rule: freeze must prevent new claims and checkpoint/reconciliation writes, and the deletion worker must account for active leases. A pre-existing lease must not be allowed to recreate a lesson or other learner state after cleanup. JSONB request/result/error payloads must be treated as personal until their exact content contract is reviewed.

**learner_brain_events**
- Live total: 705 rows.
- Primary key: id (bigint); user_id is NOT NULL and references auth.users(id) ON DELETE CASCADE.
- Additional fields include subject/topic/topic_key, event_type, outcome, difficulty, metadata (JSONB), and created_at. Metadata and free-text-like topic fields may contain learner-specific context.
- Live RLS permits authenticated users to read only their own rows and explicitly denies authenticated INSERT. The table is RLS-enabled; privileged server-side writers therefore need to be traced and fenced separately.
- The draft lifecycle migration declares a BEFORE INSERT/UPDATE/DELETE account_deletion_write_barrier on this table. This trigger is not installed in production.
- Required disposition: delete only the departing account's event rows unless a separately approved, demonstrably irreversible aggregate is produced. Preserve other learners' rows and shared curriculum definitions.

**Important distinction:** Auth cascade is a final referential-integrity backstop, not a safe asynchronous cleanup protocol. The account deletion process must first fence and drain generation jobs and all service-role writers, then verify the learner-owned payload and lesson rows are gone or correctly retained before Auth deletion. No live row payloads or personal identifiers were selected in this inspection.

