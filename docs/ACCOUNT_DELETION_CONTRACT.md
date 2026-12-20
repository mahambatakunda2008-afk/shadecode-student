# Account deletion contract

Status: design contract only. This document does not authorize production deletion or enable a deletion worker.

Last metadata review: 2026-12-20  
Repository: `mahambatakunda2008-afk/shadecode-student`  
Supabase project: active production project, inspected read-only.

## 1. Non-negotiable safety properties

1. A deletion request is created only by an authenticated account owner.
2. The server derives the subject identity from the verified Supabase session/JWT. Never accept a target user ID or a client-provided "recently authenticated" timestamp as authority.
3. Require recent re-authentication for the destructive confirmation. Define the permitted age from the verified `auth_time` claim and enforce it server-side.
4. A request is idempotent: retries return or resume the same request; they do not create parallel destructive jobs.
5. A worker uses a short lease with an owner token, expiry and attempt count. A stale worker cannot advance or overwrite a newer lease.
6. Do not delete the Auth user until all required owned-data cleanup has succeeded and been verified.
7. Never delete shared curriculum, past-paper or product assets merely because an account is deleted.
8. Preserve legally/operationally required audit integrity through explicit anonymization or retention rules. Do not silently retain identifiable personal data.
9. A failed cleanup remains retryable and visible. Never report success while any required cleanup stage is incomplete.
10. Production activation requires a reviewed migration, disposable-database integration tests, Storage ownership tests, and an explicit operational go/no-go.

## 2. Live metadata snapshot

The read-only metadata refresh found:

- 88 foreign-key constraints in the public schema.
- Eight constraints directly connecting user identity to `profiles.id`, all `ON DELETE CASCADE`: `achievements`, `cortex_insights`, `exams`, `leaderboard_profile_projection`, `study_topics`, `subjects`, `tasks`, and `timetable`.
- Four private Storage buckets: `community-uploads-pending`, `past-papers`, `shadecode-backups`, and `teacher-media`.

Important: the eight profile FKs are not a complete account data inventory. Numerous tables have user/owner/reviewer identity columns without a direct FK to `profiles` or `auth.users`. The FK graph also contains `RESTRICT`, `SET NULL`, and `NO ACTION` relationships that must retain their intended semantics.

## 3. Data classification required before implementation

### A. User-owned learner data

The current schema exposes identity columns in areas including:

- Learning and personalization: `academic_contexts`, `daily_focus`, `learning_events`, `learning_signals`, `learn_lessons`, `lesson_notes`, `lesson_activity_events`, `lesson_quiz_attempts`, `topic_mastery`, `user_cortex`, `user_profiles`, `user_question_attempts`, `user_saved_questions`.
- Assessment and study: `exam_logs`, `exam_results`, `exam_result_questions`, `exam_submission_ledger`, `exam_completion_outbox`, `exam_mastery_projection_ledger`, `learner_baseline_attempts`, `learner_curriculum_assessment_attempts`, `learner_curriculum_objective_progress`, `paper_learning_sessions`, `paper_learning_attempts`, `native_exam_attempts`.
- Product activity and personalization: `ai_usage_logs`, `ai_anomalies`, `cortex_events`, `cortex_generation_jobs`, `cortex_memory`, `cortex_insights`, `insights`, `insights_archive`, `recommendation_cache_versions`, `recommendation_cache_invalidation_events`, `export_logs`, `focus_sessions`, `study_plans`, `revisions`, `revision_queue`, `traction_events`.
- Account and device relationships: `push_device_tokens`, `notification_preferences`, `platform_channel_identities`, `platform_channel_link_codes`, `platform_channel_message_receipts`, `platform_group_members`, `platform_institution_members`, `platform_user_relationships`.

This list is an initial inventory of candidate tables, not an instruction to delete every row with a matching UUID. For each table, verify exact ownership semantics, key type, RLS, retention purpose and dependent records. Some tables may contain shared or multi-party data.

### B. Creator, reviewer and institutional attribution

Identity columns also occur in `content_reviews`, `curriculum_verification_events`, `exam_question_topic_proposals`, `generated_course_approvals`, `generated_course_drafts`, `school_attendance_sessions`, `teacher_invites`, and `teacher_tutorial_reviews`.

These records require a per-table decision:
- delete content that belongs solely to the departing user;
- transfer ownership only where an authorized, explicit transfer is supported;
- otherwise anonymize personal attribution while preserving the integrity of institutional/audit records, where lawful and appropriate.

Never delete a school, group, institution, shared announcement, or another person's message solely because one member leaves. Conversation and attendance records need multi-party ownership rules.

### C. Shared product and curriculum content

Treat shared syllabus/curriculum content, published learning assets, shared past papers and product-owned records as non-user-owned unless a verified ownership relation proves otherwise. Account deletion must not remove these assets.

## 4. Storage policy

All four currently configured buckets are private. The bucket names alone do not prove object ownership.

- `past-papers`: preserve shared paper assets. Do not remove the bucket or its objects as part of ordinary account deletion.
- `shadecode-backups`: preserve according to a separately documented backup-retention policy. Do not assume a user's deletion request can safely erase immutable backups immediately.
- `teacher-media` and `community-uploads-pending`: inspect object paths and metadata and prove ownership before deleting individual objects. Do not delete by bucket-wide prefix unless the prefix format and ownership are validated.

Before coding Storage cleanup, enumerate object path conventions, upload authorization, object metadata, and any references in database rows. Test that another user's files and shared files survive.

## 5. Proposed request state machine

`requested -> confirmed -> processing -> data_cleanup_complete -> auth_deletion_pending -> completed`

Recoverable failure states:
- `retryable_failure`: stage and sanitized failure code recorded; request can be leased again.
- `manual_review`: ownership ambiguity, retained legal record, FK restriction, or unexpected dependent data.

The state transition and worker lease must be transactional. Use a unique active request constraint per user, a bounded retry policy, lease expiry, and a stage checkpoint. Do not store access tokens, passwords, raw identity documents, or unnecessary personal data in the queue.

## 6. Required execution order

1. Verify the owner session and recent authentication server-side.
2. Create/confirm one idempotent deletion request.
3. Freeze new writes for the account or mark the account as pending deletion, while preserving a cancellation window if product policy requires one.
4. Build and validate a per-user cleanup manifest from explicit ownership rules.
5. Delete only verified user-owned Storage objects.
6. Delete or anonymize user-owned database records in dependency-safe order, preserving shared content and audit integrity.
7. Verify no in-scope user-owned records or owned Storage objects remain. A verification failure blocks completion.
8. Delete the Supabase Auth user as the final irreversible step.
9. Verify Auth deletion and mark the request completed without retaining unnecessary personal data.

The exact order of individual database tables must be generated from the reviewed live dependency graph and tested against disposable fixtures. Do not assume alphabetical order or blanket cascading is safe.

## 7. Minimum disposable-database acceptance suite

Create two users (A and B), shared curriculum/past-paper fixtures, multi-party group/conversation fixtures, reviewer-attribution fixtures, and owned Storage objects for both users.

After deleting A, assert:

- A's Auth identity is gone only after cleanup succeeds.
- A's personal learner data and owned files are gone or handled by the explicitly approved retention/anonymization rule.
- B's profile, learning data, group membership, messages, and files remain intact.
- Shared curriculum, published assets and past-paper objects remain intact.
- Audit and reviewer records preserve referential integrity and approved anonymization.
- A simulated Storage failure blocks Auth deletion.
- A simulated FK restriction blocks completion and produces a retryable/manual-review state.
- Repeated requests and worker retries are idempotent.
- Expired worker leases cannot overwrite a newer worker's progress.
- A user cannot request deletion of another user's account by changing request payloads.
- An offline client cannot falsely report deletion success.

Run Web API, Android UI/API contract, and browser/device tests against disposable infrastructure. Never use production accounts as deletion fixtures.

## 8. Current implementation gaps

- Current Web Settings source inspected on 2026-12-20 contains sign-out and profile editing but no account-deletion entry point.
- The inspected public privacy page is dated 2026-05-04 and contains a blanket statement that personal information is not shared with third parties. That statement must be replaced only after a verified processor/data-flow inventory, including authentication/database hosting, optional AI/speech providers, telemetry and push notifications.
- No current-main `account_deletion_requests` migration or account-deletion API route was found in the inspected paths/search. Older PRs #552/#553 are stale against the current schema and must not be merged wholesale.
- The exact legal retention schedule, child/guardian consent policy, processor list, and object ownership conventions still need verification before publishing revised legal language.

## 9. Release gate

Do not enable production deletion until sections 2–8 are completed, reviewed, and passing in disposable infrastructure. Until then, provide a clear support contact/request path without pretending that uninstalling the app deletes server-side data.
