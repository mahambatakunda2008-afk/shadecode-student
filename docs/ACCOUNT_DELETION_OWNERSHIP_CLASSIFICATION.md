# Account Deletion Ownership Classification Addendum

**Audit date:** 2026-12-20  
**Evidence:** Live `information_schema` inventory of public-schema identity-bearing columns and live RLS policy inspection. This is a classification proposal, not an executable deletion manifest.

## Why the first inventory was insufficient

A table does not need a foreign key to contain personal data. The production schema contains many user-linked tables whose user identifiers are not protected by a foreign key to `profiles`. Auth deletion or profile deletion therefore cannot provide complete cleanup.

## Candidate user-owned data

These tables are strong candidates for deletion with the account, subject to checking dependencies and exact product semantics:

- Learning state and activity: `academic_contexts`, `cortex_events`, `cortex_generation_jobs`, `cortex_memory`, `cortex_verify_intervention_assessment_links`, `cortex_verify_intervention_receipts`, `daily_focus`, `paper_learning_attempts`, `paper_learning_sessions`, `paper_learning_transfer_questions`, `primary_activity_progress`, `revision_queue`, `revisions`, `study_plans`, `topic_mastery`, `user_cortex`, `user_past_paper_state`, `user_question_attempts`, `user_saved_questions`.
- Personal content and settings: `learn_lessons`, `generated_lessons`, `notification_preferences`, `app_notifications`, `push_device_tokens`, `projects`, `project_evidence`, `project_milestones`, `user_careers`, `user_profiles`, `user_achievements`.
- Platform participation: `platform_channel_identities`, `platform_channel_link_codes`, `platform_channel_message_receipts`, `platform_group_members`, `platform_institution_members`, `platform_user_relationships` (only the user's own relationship rows, after dependency review).
- Personal records/derived projections: `achievements`, `cortex_insights`, `exams`, `study_topics`, `subjects`, `tasks`, `timetable`, `leaderboard_profile_projection`, `recommendation_cache_invalidation_events`, `recommendation_cache_versions`, `sync_revisions`, `exam_mastery_projection_ledger`, `canonical_learning_projection_ledger`.

The list is deliberately conservative and still needs a dependency review. Some tables may contain references to shared content or other learners and must not be deleted blindly.

## Shared, institutional, or attribution-bearing records

These must not be treated as ordinary personal rows:

- School and classroom records: `school_announcements`, `school_announcement_recipients`, `school_attendance_sessions`, `teacher_invites`, `teacher_learner_conversations`.
- Shared educational content and review history: `teacher_tutorials`, `teacher_tutorial_reviews`, `content_reviews`, `curriculum_verification_events`.
- Community/challenge data: `challenge_attempts`, `daily_challenges`.
- User attribution columns: `school_announcements.author_id`, `school_attendance_sessions.created_by`, `teacher_invites.created_by`, `teacher_learner_conversations.teacher_id`, `teacher_tutorials.author_id`, `teacher_tutorial_reviews.reviewer_id`, `content_reviews.reviewer_id`, and `curriculum_verification_events.reviewer_id`.

For these records, the likely safe approach is to remove direct identifiers or replace attribution with a neutral deleted-user label where policy and audit requirements allow, while retaining the shared record. Some communication content may itself contain personal information and needs a separate retention/deletion policy. Do not anonymize or rewrite rows until the schema, RLS, references and institutional obligations are understood.

## Analytics and operational records

- `ai_usage_logs` contains a user identifier plus request/response metadata and error details. Treat as potentially personal because metadata may contain prompt or learner context. Decide between deletion and irreversible aggregation only after inspecting what is actually stored and defining retention.
- `ai_usage_aggregates` appears aggregate-oriented and has no direct user identifier in the inspected columns. Preserve only if it is genuinely non-identifying and cannot be linked back to a person.
- `traction_events` can contain both `user_id` and `anonymous_id`, plus path and arbitrary JSON properties. Account deletion must remove or irreversibly de-link user-associated events; simply nulling `user_id` may leave a linkable anonymous identifier.
- `exam_logs` stores `user_id` as text, so UUID-only cleanup queries would miss it.
- `exam_completion_outbox` contains user ID and a JSON payload. Pending work must be cancelled or drained safely before deletion; otherwise a worker could recreate records after cleanup.
- `push_delivery_outbox` references notification IDs rather than user IDs in the inspected schema. It must be handled through notification ownership and delivery cancellation, not by assuming it can be deleted directly by user ID.

## Storage boundary

Live bucket counts:
- `past-papers`: 58 objects, all with null `owner_id`.
- `community-uploads-pending`: 0.
- `shadecode-backups`: 0.
- `teacher-media`: 0.

All buckets are private. The 58 past-paper objects appear shared by bucket purpose, but object paths and policies still need inspection. Never bulk-delete these objects as part of user deletion. The empty buckets are not proof that future uploads are user-owned or safe to remove.

## RLS observations

The inspected RLS policies enforce per-user access for several tables including `app_notifications`, `cortex_events`, `cortex_memory`, `exam_results`, `generated_lessons`, `learn_lessons`, and `notification_preferences`. RLS is an access-control mechanism, not a deletion cascade. Service-role workers bypass normal user RLS and must implement explicit ownership filters.

## Required next step before implementation

For each candidate table, inspect:
1. all columns, primary keys, unique constraints and foreign keys;
2. RLS policies and any privileged RPC/Edge Function that writes it;
3. references from other users, school/institution membership and shared content;
4. whether payload/JSON fields contain identifiers or learner content;
5. whether it is safe to delete, must be anonymized, or must be retained under a documented rule.

Then encode the approved list as a versioned deletion manifest and test it against two disposable accounts with overlapping school/community data. Do not translate this candidate list directly into DELETE statements.

## Safety

Read-only metadata inspection only. No production rows, policies, Storage objects, users, migrations or functions were modified.

## Storage policy and path-convention findings (verified 2026-12-20)

The live storage.objects policies establish these path rules:

- shadecode-backups: the first path segment must equal the authenticated user's UUID for INSERT, SELECT, UPDATE and DELETE. There are currently zero objects. On deletion, remove only objects whose first path segment exactly equals the departing account UUID; enumerate and verify before deletion.
- community-uploads-pending: authenticated uploads are allowed; reads are restricted to the uploader UUID in the first path segment (or an admin). There are currently zero objects. The upload policy itself does not enforce that the first segment equals auth.uid(), so the future deletion worker must not assume the path is safe without checking actual upload code and object names.
- teacher-media: upload and author-delete policies use the first path segment as the teacher/author UUID. Read access also allows admins, teachers reviewing eligible tutorials, and eligible published tutorial access. There are currently zero objects. If objects exist in future, remove only the departing author's own folder after checking whether any published/shared tutorial still references those objects. If content is retained, transfer or preserve media under an explicit content-retention rule instead of deleting it blindly.
- past-papers: 58 objects, all with null owner_id; authenticated users may read the bucket. These are shared curriculum resources, not per-account uploads. They must be preserved during account deletion.

Storage RLS policies describe access, not automatic cleanup. A service-role deletion worker bypasses those policies, so it must independently enforce exact bucket + first-path-segment ownership and shared-content reference checks. Never use a broad bucket delete or a substring/prefix match that can match another UUID.

## Operational table details confirmed from live columns

- exam_completion_outbox stores a UUID user_id, text attempt_id, JSONB payload, status, claim token, attempts and retry timestamps. The deletion workflow must stop new work for the account, cancel or safely drain its pending rows, and ensure workers cannot re-create exam records after cleanup.
- push_delivery_outbox is keyed through notification_id, not directly by user. Cancel or remove pending deliveries through the departing user's notifications and device tokens; do not assume a user_id column exists.
- ai_usage_logs includes user_id, session_id, provider/model, error text and JSONB request/response metadata. The JSONB and error fields must be treated as potentially containing learner prompts or personal context until write paths and stored examples are reviewed.
- traction_events includes user_id, anonymous_id, session_id, path and arbitrary JSONB properties. Deleting or nulling only user_id is insufficient if another field still links the event to the account.
- exam_logs.user_id is text, not UUID. Cleanup must compare a canonical UUID string and inspect whether prompt/exam_text contains learner content.
- Group and institution memberships each have group_id/institution_id and user_id; remove only the departing member's row. Shared groups and institutions must remain intact.
- Announcements and attendance sessions have institutional/group ownership plus author/creator attribution. Teacher conversations identify both teacher and learner. Tutorials and reviews retain authorship/reviewer attribution. These need record-by-record policy decisions, not account-wide deletes.

No production data, Storage objects, policies, schema or Auth accounts were changed during this inspection.
## Source-code trace: actual upload and worker behavior (2026-12-20)

### Teacher media

`src/app/api/teacher/tutorials/upload/route.ts` authorizes an editable tutorial by matching `teacher_tutorials.author_id` to the signed-in reviewer, then constructs object keys as `<reviewer UUID>/<tutorial UUID>/<random UUID>.<extension>` and issues a 120-second signed upload URL. `src/app/api/teacher/tutorials/media/route.ts` issues five-minute signed read URLs after reviewer authorization.

Critical retention conflict: `teacher_tutorials.author_id` is NOT NULL and references `auth.users(id) ON DELETE CASCADE`; `teacher_tutorial_reviews.reviewer_id` also references `auth.users(id) ON DELETE CASCADE`. Deleting an author currently cascades away their tutorials, including published tutorials; deleting a reviewer cascades away review history. Before enabling deletion for teachers/reviewers, choose and implement an explicit policy: retain content with nullable/deleted-author attribution, transfer ownership to a durable system/institution owner, or explicitly delete it with clear disclosure. Review history needs a separate retention/anonymization decision.

### Community uploads

`supabase/migrations/0030_create_community_uploads.sql` defines `community_uploads.contributor_id` with `ON DELETE CASCADE`, and `file_path` stores the object key. Its Storage INSERT policy checks only bucket and authenticated role; it does not enforce that the first folder equals `auth.uid()`. The deletion worker should enumerate rows by authoritative `contributor_id`, then verify bucket and exact `file_path` before removing only pending objects. Approved contributions may point to shared `past_papers` through `resulting_paper_id`; those shared objects must never be removed as a side effect.

### Encrypted backups

`src/lib/local-first/backup.ts` writes exactly `<user UUID>/latest.scsync` into `shadecode-backups`. The payload is encrypted in the browser before upload, but the stored ciphertext remains user-owned and should be deleted after exact path verification.

### Exam completion worker race

`src/app/api/internal/process-exam-outbox/route.ts` claims jobs through `claim_exam_completion_outbox` and writes Cortex events, score memory, topic mastery projections, completion analytics and recommendation invalidations. `supabase/functions/process-exam-outbox/index.ts` additionally writes an exam-result notification. The outbox Auth FK cascade does not cancel a job already claimed into worker memory. A deletion workflow needs a per-user deletion fence checked by both claim and processing/finish paths, or an equivalent database-enforced lock/state check, before it can declare cleanup complete.

`supabase/functions/register-push-device/index.ts` stores FCM tokens under the authenticated user's UUID and supports unregister by user + installation ID. The token table cascades on Auth deletion, but queued push delivery is keyed by notification_id; cancel pending deliveries through the user's notification set before deleting notifications.

### Traction events

`src/app/api/traction/event/route.ts` accepts anonymous_id, session_id, path and bounded arbitrary JSON properties alongside a verified user_id. Account deletion must remove events by user_id and separately identify only anonymous/session identifiers demonstrably associated with that account. Do not delete unrelated anonymous visitor events merely because a client supplied a matching identifier.

These source traces were read-only. No production records, Storage objects, schema, policies, Auth accounts or functions were changed.

## Transactional worker-fence finding (verified against live production definitions, 2026-12-20)

The live definitions of `claim_exam_completion_outbox` and `finish_exam_completion_outbox` confirm that the current worker lifecycle is not deletion-safe:

- `claim_exam_completion_outbox` locks and claims eligible outbox rows with `FOR UPDATE SKIP LOCKED`, then commits the claim before the Edge Function or Next.js worker performs its subsequent network requests.
- The claim query has no account-deletion-state predicate and does not lock a per-user lifecycle row.
- Both worker implementations then perform multiple independent Supabase writes/RPC calls: Cortex event persistence, score memory, topic mastery, analytics, recommendation invalidation and, in the Edge Function, a result notification.
- `finish_exam_completion_outbox` only checks the outbox row ID, claim token and `processing` status. It does not check whether the account has entered deletion.
- The outbox status constraint currently permits only `pending`, `processing`, and `completed`. A future `cancelled` state requires a reviewed schema migration and worker behavior change.

Therefore, adding a simple `NOT EXISTS deletion request` filter to the claim function is insufficient: a job claimed just before the deletion fence is raised can continue writing after the fence. A separate preflight check in TypeScript is also insufficient because deletion can begin between that check and the next write.

### Required concurrency design before implementation

Use one database-owned per-user lifecycle gate and make every outbox side effect participate in the same transactional gate. The worker's durable mutation step must acquire/hold the gate lock while it verifies that deletion has not started and performs the complete set of database mutations atomically. The deletion transition must acquire the same gate lock before changing the account to frozen/deleting. This gives a serial order: either the worker's complete mutation transaction commits before deletion freezes the account, or deletion freezes first and the worker transaction refuses to write.

Do not implement this as a TypeScript check followed by a series of independent REST/RPC calls. The current worker's multi-call architecture must be refactored so the side effects that need atomicity are inside a database transaction/RPC (or a formally equivalent durable lease protocol that proves the same exclusion property). Both the Next.js route and Edge Function must use the same safe path; there must not be a legacy bypass.

The outbox claim function must also exclude frozen/deleting accounts, and finish/retry must never resurrect a cancelled job. The account deletion worker must wait for or safely invalidate any pre-existing processing lease before cleanup. Add concurrency tests that deliberately pause a worker after claim, start deletion, and prove no post-freeze side effect can commit.

### Additional ownership consequences

- `community_uploads.contributor_id` is `NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE`; deleting Auth removes the moderation record. Pending submissions can be removed with their verified pending-bucket object. Approved submissions must be treated as retained contribution/audit records and require an explicit contributor-anonymization or transfer rule before Auth deletion. Never delete their promoted `past_papers` object.
- `traction_events.user_id` is `ON DELETE SET NULL`, while `anonymous_id`, `session_id`, `path`, and arbitrary JSON properties remain. Auth deletion alone therefore leaves potentially linkable event data. The deletion policy must decide whether to delete user-linked rows entirely or scrub identifiers and sensitive properties using a tested allow-list.
- `teacher_tutorial_reviews` has a cascading FK to tutorials as well as a cascading reviewer FK. The retention policy must distinguish a review disappearing because its author account is deleted from a review disappearing because its tutorial is deleted. These are separate ownership dimensions.

This is a read-only schema/source finding. No production schema, records, storage objects, users, or functions were changed.


## Fresh identity-column metadata refresh (2026-12-20)

A second read-only query against the active project's `information_schema.columns` refreshed the inventory using the canonical identity-column names `user_id`, `owner_id`, `author_id`, `reviewer_id`, `created_by`, `contributor_id`, `teacher_id`, `learner_id`, `student_id`, `moderator_id`, `published_by`, and `account_id`.

Results:
- 98 matching identity columns across 95 public tables.
- 13 matching identity columns across 13 tables have no foreign-key constraint on that exact column:
  - `curriculum_verification_events.reviewer_id`
  - `daily_focus.user_id`
  - `exam_logs.user_id` (text, not UUID)
  - `generated_course_drafts.user_id`
  - `insights_archive.user_id`
  - `learning_events.user_id`
  - `platform_channel_identities.user_id`
  - `platform_channel_link_codes.user_id`
  - `platform_channel_message_receipts.user_id`
  - `revisions.user_id`
  - `topic_mastery.user_id`
  - `user_careers.user_id`
  - `user_cortex.user_id`

This is a bounded metadata query, not a complete personal-data inventory. It does not find identifiers stored under other column names, JSON fields, text blobs, Storage object names, external processors, or identifiers embedded in shared records. It also does not mean every matching column is safe to delete. The exact table semantics and downstream references still govern cleanup.

A separate foreign-key query reconfirmed eight direct `profiles.id` cascade relationships: `achievements`, `cortex_insights`, `exams`, `study_topics`, `subjects`, `tasks`, and `timetable`, plus the existing profile-linked projection relationship as recorded in the original audit. No public foreign key to `auth.users` was returned by that query.

No production data, schema, Storage objects, policies or Auth accounts were modified by this refresh.
