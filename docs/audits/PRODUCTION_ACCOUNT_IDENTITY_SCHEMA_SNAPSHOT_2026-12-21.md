# Production Account-Identity Schema Snapshot

**Snapshot date:** 2026-12-21  
**Environment:** Live ShadeCode Student production schema, metadata only  
**Method:** Read-only PostgreSQL catalog query. No row values, Auth identities, Storage objects, secrets, or user content were queried.

## Summary

- Public base tables: **138**
- Candidate account/identity columns matching the explicit column-name pattern below: **108**
- Tables containing at least one such column: **98**
- Identity columns with a declared foreign key on that exact column: **91**
- Identity columns with no declared foreign key on that exact column: **17**
- Applied migration ledger entries: **245**
- Latest applied migration: `20261220134822` (`leaderboard_view_reads_public_projection`)

The identity-name pattern includes columns ending in `user_id`, `owner_id`, `author_id`, `reviewer_id`, `assigned_by`, `teacher_id`, `learner_id`, `contributor_id`, `sender_id`, `challenger_id`, `approved_by`, `published_by`, `created_by`, `updated_by`, `actor_id`, and `recipient_id`. This is a reproducible starting filter, not a complete personal-data inventory.

## Identity-column inventory

| Table | Column | SQL type | Nullability | Declared FK and delete action |
|---|---|---|---|---|
| `academic_contexts` | `user_id` | uuid | Not null | academic_contexts_user_id_fkey -> auth.users.id [on delete CASCADE] |
| `achievements` | `user_id` | uuid | Nullable | achievements_user_id_fkey -> public.profiles.id [on delete CASCADE] |
| `ai_anomalies` | `user_id` | uuid | Nullable | ai_anomalies_user_id_fkey -> auth.users.id [on delete SET NULL] |
| `ai_usage_logs` | `user_id` | uuid | Nullable | ai_usage_logs_user_id_fkey -> auth.users.id [on delete SET NULL] |
| `app_notifications` | `user_id` | uuid | Not null | app_notifications_user_id_fkey -> auth.users.id [on delete CASCADE] |
| `canonical_learning_projection_ledger` | `user_id` | uuid | Not null | canonical_learning_projection_ledger_user_id_fkey -> auth.users.id [on delete CASCADE] |
| `challenge_attempts` | `user_id` | uuid | Nullable | challenge_attempts_user_id_fkey -> auth.users.id [on delete SET NULL] |
| `challenges` | `challenger_id` | uuid | Nullable | challenges_challenger_id_fkey -> auth.users.id [on delete SET NULL] |
| `community_uploads` | `contributor_id` | uuid | Not null | community_uploads_contributor_id_fkey -> auth.users.id [on delete CASCADE] |
| `content_reviews` | `reviewer_id` | uuid | Not null | content_reviews_reviewer_id_fkey -> auth.users.id [on delete CASCADE] |
| `cortex_events` | `user_id` | uuid | Not null | cortex_events_user_id_fkey -> auth.users.id [on delete CASCADE] |
| `cortex_generation_jobs` | `user_id` | uuid | Not null | cortex_generation_jobs_user_id_fkey -> auth.users.id [on delete CASCADE] |
| `cortex_insights` | `user_id` | uuid | Nullable | cortex_insights_user_id_fkey -> public.profiles.id [on delete CASCADE] |
| `cortex_memory` | `user_id` | uuid | Not null | cortex_memory_user_id_fkey -> auth.users.id [on delete CASCADE] |
| `cortex_verify_intervention_assessment_links` | `user_id` | uuid | Not null | cortex_verify_intervention_assessment_links_user_id_fkey -> auth.users.id [on delete CASCADE] |
| `cortex_verify_intervention_receipts` | `user_id` | uuid | Not null | cortex_verify_intervention_receipts_user_id_fkey -> auth.users.id [on delete CASCADE] |
| `curriculum_verification_events` | `reviewer_id` | uuid | Nullable | None |
| `daily_challenges` | `user_id` | uuid | Nullable | daily_challenges_user_id_fkey -> auth.users.id [on delete CASCADE] |
| `daily_focus` | `user_id` | uuid | Not null | None |
| `exam_completion_outbox` | `user_id` | uuid | Not null | exam_completion_outbox_user_id_fkey -> auth.users.id [on delete CASCADE] |
| `exam_logs` | `user_id` | text | Not null | None |
| `exam_mastery_projection_ledger` | `user_id` | uuid | Not null | exam_mastery_projection_ledger_user_id_fkey -> auth.users.id [on delete CASCADE] |
| `exam_question_topic_proposals` | `reviewer_id` | uuid | Nullable | exam_question_topic_proposals_reviewer_id_fkey -> auth.users.id [on delete NO ACTION] |
| `exam_result_questions` | `user_id` | uuid | Not null | exam_result_questions_user_id_fkey -> auth.users.id [on delete CASCADE] |
| `exam_results` | `user_id` | uuid | Nullable | exam_results_user_id_fkey -> auth.users.id [on delete NO ACTION] |
| `exam_submission_ledger` | `user_id` | uuid | Not null | exam_submission_ledger_user_id_fkey -> auth.users.id [on delete CASCADE] |
| `exams` | `user_id` | uuid | Nullable | exams_user_id_fkey -> public.profiles.id [on delete CASCADE] |
| `experiment_assignments` | `user_id` | uuid | Nullable | experiment_assignments_user_id_fkey -> auth.users.id [on delete CASCADE] |
| `export_logs` | `user_id` | uuid | Nullable | export_logs_user_id_fkey -> auth.users.id [on delete SET NULL] |
| `feedback` | `user_id` | uuid | Nullable | feedback_user_id_fkey -> auth.users.id [on delete NO ACTION] |
| `focus_sessions` | `user_id` | uuid | Not null | focus_sessions_user_id_fkey -> auth.users.id [on delete CASCADE] |
| `generated_course_approvals` | `approved_by` | uuid | Not null | None |
| `generated_course_drafts` | `approved_by` | uuid | Nullable | None |
| `generated_course_drafts` | `user_id` | uuid | Not null | None |
| `generated_lessons` | `user_id` | uuid | Not null | generated_lessons_user_id_fkey -> auth.users.id [on delete CASCADE] |
| `insights` | `user_id` | uuid | Not null | insights_user_id_fkey -> auth.users.id [on delete CASCADE] |
| `insights_archive` | `user_id` | uuid | Nullable | None |
| `learn_lessons` | `user_id` | uuid | Not null | learn_lessons_user_id_fkey -> auth.users.id [on delete CASCADE] |
| `learner_baseline_attempts` | `user_id` | uuid | Not null | learner_baseline_attempts_user_id_fkey -> auth.users.id [on delete CASCADE] |
| `learner_baseline_response_operations` | `user_id` | uuid | Not null | learner_baseline_response_operations_attempt_id_user_id_fkey -> public.learner_baseline_attempts.id [on delete CASCADE]; learner_baseline_response_operations_attempt_id_user_id_fkey -> public.learner_baseline_attempts.user_id [on delete CASCADE]; learner_baseline_response_operations_user_id_fkey -> auth.users.id [on delete CASCADE] |
| `learner_brain_events` | `user_id` | uuid | Not null | learner_brain_events_user_id_fkey -> auth.users.id [on delete CASCADE] |
| `learner_curriculum_assessment_attempts` | `user_id` | uuid | Not null | learner_curriculum_assessment_attempts_user_id_fkey -> auth.users.id [on delete CASCADE] |
| `learner_curriculum_objective_progress` | `user_id` | uuid | Not null | learner_curriculum_objective_progress_user_id_fkey -> auth.users.id [on delete CASCADE] |
| `learning_events` | `user_id` | uuid | Not null | None |
| `learning_paths` | `user_id` | uuid | Not null | learning_paths_user_id_fkey -> auth.users.id [on delete CASCADE] |
| `learning_signals` | `user_id` | uuid | Not null | learning_signals_user_id_fkey -> auth.users.id [on delete CASCADE] |
| `lesson_activity_events` | `user_id` | uuid | Not null | lesson_activity_events_user_id_fkey -> auth.users.id [on delete CASCADE] |
| `lesson_notes` | `user_id` | uuid | Not null | lesson_notes_user_id_fkey -> auth.users.id [on delete CASCADE] |
| `lesson_quiz_attempts` | `user_id` | uuid | Not null | lesson_quiz_attempts_user_id_fkey -> auth.users.id [on delete CASCADE] |
| `lesson_votes` | `user_id` | uuid | Not null | lesson_votes_user_id_fkey -> auth.users.id [on delete CASCADE] |
| `native_ai_generation_limits` | `user_id` | uuid | Not null | native_ai_generation_limits_user_id_fkey -> auth.users.id [on delete CASCADE] |
| `native_exam_attempts` | `user_id` | uuid | Not null | native_exam_attempts_user_id_fkey -> auth.users.id [on delete CASCADE] |
| `native_exam_papers` | `user_id` | uuid | Not null | native_exam_papers_user_id_fkey -> auth.users.id [on delete CASCADE] |
| `native_lesson_changes` | `user_id` | uuid | Not null | native_lesson_changes_user_id_fkey -> auth.users.id [on delete CASCADE] |
| `notification_preferences` | `user_id` | uuid | Not null | notification_preferences_user_id_fkey -> auth.users.id [on delete CASCADE] |
| `paper_learning_attempts` | `user_id` | uuid | Not null | paper_learning_attempts_user_id_fkey -> auth.users.id [on delete CASCADE] |
| `paper_learning_sessions` | `user_id` | uuid | Not null | paper_learning_sessions_user_id_fkey -> auth.users.id [on delete CASCADE] |
| `paper_learning_transfer_questions` | `user_id` | uuid | Not null | paper_learning_transfer_questions_user_id_fkey -> auth.users.id [on delete CASCADE] |
| `platform_channel_identities` | `external_user_id` | text | Not null | None |
| `platform_channel_identities` | `user_id` | uuid | Not null | None |
| `platform_channel_link_codes` | `user_id` | uuid | Not null | None |
| `platform_channel_message_receipts` | `external_user_id` | text | Not null | None |
| `platform_channel_message_receipts` | `user_id` | uuid | Nullable | None |
| `platform_group_members` | `user_id` | uuid | Not null | platform_group_members_user_id_fkey -> auth.users.id [on delete CASCADE] |
| `platform_institution_members` | `user_id` | uuid | Not null | platform_institution_members_user_id_fkey -> auth.users.id [on delete CASCADE] |
| `platform_user_relationships` | `approved_by` | uuid | Nullable | platform_user_relationships_approved_by_fkey -> auth.users.id [on delete SET NULL] |
| `platform_user_relationships` | `created_by` | uuid | Nullable | platform_user_relationships_created_by_fkey -> auth.users.id [on delete SET NULL] |
| `platform_user_relationships` | `related_user_id` | uuid | Not null | platform_user_relationships_related_user_id_fkey -> auth.users.id [on delete CASCADE] |
| `platform_user_relationships` | `subject_user_id` | uuid | Not null | platform_user_relationships_subject_user_id_fkey -> auth.users.id [on delete CASCADE] |
| `primary_activity_progress` | `user_id` | uuid | Not null | primary_activity_progress_user_id_fkey -> auth.users.id [on delete CASCADE] |
| `project_evidence` | `user_id` | uuid | Not null | project_evidence_user_id_fkey -> auth.users.id [on delete CASCADE] |
| `project_milestones` | `user_id` | uuid | Not null | project_milestones_user_id_fkey -> auth.users.id [on delete CASCADE] |
| `projects` | `user_id` | uuid | Not null | projects_user_id_fkey -> auth.users.id [on delete CASCADE] |
| `push_device_tokens` | `user_id` | uuid | Not null | push_device_tokens_user_id_fkey -> auth.users.id [on delete CASCADE] |
| `recommendation_cache_invalidation_events` | `user_id` | uuid | Not null | recommendation_cache_invalidation_events_user_id_fkey -> auth.users.id [on delete CASCADE] |
| `recommendation_cache_versions` | `user_id` | uuid | Not null | recommendation_cache_versions_user_id_fkey -> auth.users.id [on delete CASCADE] |
| `revision_queue` | `user_id` | uuid | Not null | revision_queue_user_id_fkey -> auth.users.id [on delete CASCADE] |
| `revisions` | `user_id` | uuid | Not null | None |
| `school_announcement_recipients` | `user_id` | uuid | Not null | school_announcement_recipients_user_id_fkey -> auth.users.id [on delete CASCADE] |
| `school_announcements` | `author_id` | uuid | Not null | school_announcements_author_id_fkey -> auth.users.id [on delete RESTRICT] |
| `school_attendance_records` | `learner_id` | uuid | Not null | school_attendance_records_learner_id_fkey -> auth.users.id [on delete RESTRICT] |
| `school_attendance_sessions` | `created_by` | uuid | Not null | school_attendance_sessions_created_by_fkey -> auth.users.id [on delete RESTRICT] |
| `school_attendance_sessions` | `updated_by` | uuid | Not null | school_attendance_sessions_updated_by_fkey -> auth.users.id [on delete RESTRICT] |
| `study_plans` | `user_id` | uuid | Not null | study_plans_user_id_fkey -> auth.users.id [on delete CASCADE] |
| `study_topics` | `user_id` | uuid | Nullable | study_topics_user_id_fkey -> public.profiles.id [on delete CASCADE] |
| `subjects` | `user_id` | uuid | Nullable | subjects_user_id_fkey -> public.profiles.id [on delete CASCADE] |
| `survey_responses` | `user_id` | uuid | Nullable | survey_responses_user_id_fkey -> auth.users.id [on delete SET NULL] |
| `sync_revisions` | `user_id` | uuid | Not null | sync_revisions_user_id_fkey -> auth.users.id [on delete CASCADE] |
| `tasks` | `user_id` | uuid | Nullable | tasks_user_id_fkey -> public.profiles.id [on delete CASCADE] |
| `teacher_invites` | `created_by` | uuid | Not null | teacher_invites_created_by_fkey -> auth.users.id [on delete CASCADE] |
| `teacher_learner_conversations` | `learner_id` | uuid | Not null | teacher_learner_conversations_learner_id_fkey -> auth.users.id [on delete CASCADE] |
| `teacher_learner_conversations` | `teacher_id` | uuid | Not null | teacher_learner_conversations_teacher_id_fkey -> auth.users.id [on delete CASCADE] |
| `teacher_learner_messages` | `sender_id` | uuid | Not null | teacher_learner_messages_sender_id_fkey -> auth.users.id [on delete CASCADE] |
| `teacher_tutorial_reviews` | `reviewer_id` | uuid | Not null | teacher_tutorial_reviews_reviewer_id_fkey -> auth.users.id [on delete CASCADE] |
| `teacher_tutorials` | `author_id` | uuid | Not null | teacher_tutorials_author_id_fkey -> auth.users.id [on delete CASCADE] |
| `teacher_tutorials` | `published_by` | uuid | Nullable | teacher_tutorials_published_by_fkey -> auth.users.id [on delete SET NULL] |
| `timetable` | `user_id` | uuid | Nullable | timetable_user_id_fkey -> public.profiles.id [on delete CASCADE] |
| `topic_mastery` | `user_id` | uuid | Not null | None |
| `traction_events` | `user_id` | uuid | Nullable | traction_events_user_id_fkey -> auth.users.id [on delete SET NULL] |
| `user_achievements` | `user_id` | uuid | Not null | user_achievements_user_id_fkey -> auth.users.id [on delete CASCADE] |
| `user_careers` | `user_id` | uuid | Not null | None |
| `user_cortex` | `user_id` | uuid | Not null | None |
| `user_past_paper_state` | `user_id` | uuid | Not null | user_past_paper_state_user_id_fkey -> auth.users.id [on delete CASCADE] |
| `user_profiles` | `user_id` | uuid | Not null | user_profiles_user_id_fkey -> auth.users.id [on delete CASCADE] |
| `user_question_attempts` | `user_id` | uuid | Not null | user_question_attempts_user_id_fkey -> auth.users.id [on delete CASCADE] |
| `user_roles` | `assigned_by` | uuid | Nullable | user_roles_assigned_by_fkey -> auth.users.id [on delete NO ACTION] |
| `user_roles` | `user_id` | uuid | Not null | user_roles_user_id_fkey -> auth.users.id [on delete CASCADE] |
| `user_saved_questions` | `user_id` | uuid | Not null | user_saved_questions_user_id_fkey -> auth.users.id [on delete CASCADE] |

## Identity columns without a declared FK

These require explicit ownership and retention/deletion treatment:

- `curriculum_verification_events.reviewer_id` (uuid, nullable)
- `daily_focus.user_id` (uuid, not null)
- `exam_logs.user_id` (text, not null)
- `generated_course_approvals.approved_by` (uuid, not null)
- `generated_course_drafts.approved_by` (uuid, nullable)
- `generated_course_drafts.user_id` (uuid, not null)
- `insights_archive.user_id` (uuid, nullable)
- `learning_events.user_id` (uuid, not null)
- `platform_channel_identities.external_user_id` (text, not null)
- `platform_channel_identities.user_id` (uuid, not null)
- `platform_channel_link_codes.user_id` (uuid, not null)
- `platform_channel_message_receipts.external_user_id` (text, not null)
- `platform_channel_message_receipts.user_id` (uuid, nullable)
- `revisions.user_id` (uuid, not null)
- `topic_mastery.user_id` (uuid, not null)
- `user_careers.user_id` (uuid, not null)
- `user_cortex.user_id` (uuid, not null)

## Comparison with PR #721's manifest

The PR manifest describes a prior-branch baseline of 98 identity-bearing columns across 95 tables and marks it provisional. This live snapshot finds 108 columns across 98 tables under the broader explicit pattern above. The counts are not directly interchangeable unless both inventories use exactly the same pattern, but the live result confirms that the prior manifest cannot be treated as current production truth. The live list also surfaces identity-like fields such as `created_by`, `updated_by`, `related_user_id`, `subject_user_id`, `external_user_id` and `approved_by` that must be explicitly classified.

The current production migration ledger ends at `20261220134822`; the account-deletion migration series proposed in PR #721 is not present in this applied migration list. This snapshot does not apply or deploy those migrations.

## Limitations and next checks

This snapshot does not identify personal information embedded in JSON, free text, content payloads, object metadata, logs, local device storage, caches, or external processors. A foreign key does not prove ownership, and a missing FK does not mean a row should be deleted.

Before any destructive executor is approved:
1. Expand the inventory to JSON/text payloads, secondary identifiers, Storage objects, local databases, caches, logs and processors.
2. Inspect every FK delete action, trigger, RLS policy, security-definer function and writer path.
3. Reconcile the exact live schema with the repository migration baseline and proposed PR migrations.
4. Build disposable two-account A/B tests proving account A is erased while account B and shared institutional/curriculum records survive.
5. Keep destructive execution disabled until an independent review signs off the ownership and retention manifest.

