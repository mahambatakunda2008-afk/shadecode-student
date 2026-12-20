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
