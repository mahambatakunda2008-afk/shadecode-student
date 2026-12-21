# Production Account-Identity Schema Snapshot

**Snapshot date:** 2026-12-21  
**Environment:** Live ShadeCode Student Supabase production schema, metadata only  
**Method:** Read-only `information_schema` query. No row values, Auth identities, Storage objects, secrets, or user content were queried.

## Summary

- Public base tables: **138**
- Candidate account/identity columns using the documented suffix/name pattern: **108**
- Tables containing at least one such column: **98**
- Columns with a declared foreign key on that exact identity column: **8**
- Columns with no declared foreign key on that exact identity column: **100**

This is a schema snapshot, not a complete personal-data inventory. It does not identify personal information hidden in JSON, free text, content payloads, object metadata, external services, logs, device storage, caches, or indirect relationships. A foreign key also does not establish whether a row is user-owned or should be deleted.

## Identity-column inventory

| Table | Column | SQL type | Nullability | Declared FK |
|---|---|---|---|---|
| `academic_contexts` | `user_id` | uuid | Not null | None |
| `achievements` | `user_id` | uuid | Nullable | achievements_user_id_fkey -> profiles.id [CASCADE] |
| `ai_anomalies` | `user_id` | uuid | Nullable | None |
| `ai_usage_logs` | `user_id` | uuid | Nullable | None |
| `app_notifications` | `user_id` | uuid | Not null | None |
| `canonical_learning_projection_ledger` | `user_id` | uuid | Not null | None |
| `challenge_attempts` | `user_id` | uuid | Nullable | None |
| `challenges` | `challenger_id` | uuid | Nullable | None |
| `community_uploads` | `contributor_id` | uuid | Not null | None |
| `content_reviews` | `reviewer_id` | uuid | Not null | None |
| `cortex_events` | `user_id` | uuid | Not null | None |
| `cortex_generation_jobs` | `user_id` | uuid | Not null | None |
| `cortex_insights` | `user_id` | uuid | Nullable | cortex_insights_user_id_fkey -> profiles.id [CASCADE] |
| `cortex_memory` | `user_id` | uuid | Not null | None |
| `cortex_verify_intervention_assessment_links` | `user_id` | uuid | Not null | None |
| `cortex_verify_intervention_receipts` | `user_id` | uuid | Not null | None |
| `curriculum_verification_events` | `reviewer_id` | uuid | Nullable | None |
| `daily_challenges` | `user_id` | uuid | Nullable | None |
| `daily_focus` | `user_id` | uuid | Not null | None |
| `exam_completion_outbox` | `user_id` | uuid | Not null | None |
| `exam_logs` | `user_id` | text | Not null | None |
| `exam_mastery_projection_ledger` | `user_id` | uuid | Not null | None |
| `exam_question_topic_proposals` | `reviewer_id` | uuid | Nullable | None |
| `exam_result_questions` | `user_id` | uuid | Not null | None |
| `exam_results` | `user_id` | uuid | Nullable | None |
| `exam_submission_ledger` | `user_id` | uuid | Not null | None |
| `exams` | `user_id` | uuid | Nullable | exams_user_id_fkey -> profiles.id [CASCADE] |
| `experiment_assignments` | `user_id` | uuid | Nullable | None |
| `export_logs` | `user_id` | uuid | Nullable | None |
| `feedback` | `user_id` | uuid | Nullable | None |
| `focus_sessions` | `user_id` | uuid | Not null | None |
| `generated_course_approvals` | `approved_by` | uuid | Not null | None |
| `generated_course_drafts` | `approved_by` | uuid | Nullable | None |
| `generated_course_drafts` | `user_id` | uuid | Not null | None |
| `generated_lessons` | `user_id` | uuid | Not null | None |
| `insights` | `user_id` | uuid | Not null | None |
| `insights_archive` | `user_id` | uuid | Nullable | None |
| `learn_lessons` | `user_id` | uuid | Not null | None |
| `learner_baseline_attempts` | `user_id` | uuid | Not null | None |
| `learner_baseline_response_operations` | `user_id` | uuid | Not null | learner_baseline_response_operations_attempt_id_user_id_fkey -> learner_baseline_attempts.id [CASCADE]; learner_baseline_response_operations_attempt_id_user_id_fkey -> learner_baseline_attempts.user_id [CASCADE] |
| `learner_brain_events` | `user_id` | uuid | Not null | None |
| `learner_curriculum_assessment_attempts` | `user_id` | uuid | Not null | None |
| `learner_curriculum_objective_progress` | `user_id` | uuid | Not null | None |
| `learning_events` | `user_id` | uuid | Not null | None |
| `learning_paths` | `user_id` | uuid | Not null | None |
| `learning_signals` | `user_id` | uuid | Not null | None |
| `lesson_activity_events` | `user_id` | uuid | Not null | None |
| `lesson_notes` | `user_id` | uuid | Not null | None |
| `lesson_quiz_attempts` | `user_id` | uuid | Not null | None |
| `lesson_votes` | `user_id` | uuid | Not null | None |
| `native_ai_generation_limits` | `user_id` | uuid | Not null | None |
| `native_exam_attempts` | `user_id` | uuid | Not null | None |
| `native_exam_papers` | `user_id` | uuid | Not null | None |
| `native_lesson_changes` | `user_id` | uuid | Not null | None |
| `notification_preferences` | `user_id` | uuid | Not null | None |
| `paper_learning_attempts` | `user_id` | uuid | Not null | None |
| `paper_learning_sessions` | `user_id` | uuid | Not null | None |
| `paper_learning_transfer_questions` | `user_id` | uuid | Not null | None |
| `platform_channel_identities` | `external_user_id` | text | Not null | None |
| `platform_channel_identities` | `user_id` | uuid | Not null | None |
| `platform_channel_link_codes` | `user_id` | uuid | Not null | None |
| `platform_channel_message_receipts` | `external_user_id` | text | Not null | None |
| `platform_channel_message_receipts` | `user_id` | uuid | Nullable | None |
| `platform_group_members` | `user_id` | uuid | Not null | None |
| `platform_institution_members` | `user_id` | uuid | Not null | None |
| `platform_user_relationships` | `approved_by` | uuid | Nullable | None |
| `platform_user_relationships` | `created_by` | uuid | Nullable | None |
| `platform_user_relationships` | `related_user_id` | uuid | Not null | None |
| `platform_user_relationships` | `subject_user_id` | uuid | Not null | None |
| `primary_activity_progress` | `user_id` | uuid | Not null | None |
| `project_evidence` | `user_id` | uuid | Not null | None |
| `project_milestones` | `user_id` | uuid | Not null | None |
| `projects` | `user_id` | uuid | Not null | None |
| `push_device_tokens` | `user_id` | uuid | Not null | None |
| `recommendation_cache_invalidation_events` | `user_id` | uuid | Not null | None |
| `recommendation_cache_versions` | `user_id` | uuid | Not null | None |
| `revision_queue` | `user_id` | uuid | Not null | None |
| `revisions` | `user_id` | uuid | Not null | None |
| `school_announcement_recipients` | `user_id` | uuid | Not null | None |
| `school_announcements` | `author_id` | uuid | Not null | None |
| `school_attendance_records` | `learner_id` | uuid | Not null | None |
| `school_attendance_sessions` | `created_by` | uuid | Not null | None |
| `school_attendance_sessions` | `updated_by` | uuid | Not null | None |
| `study_plans` | `user_id` | uuid | Not null | None |
| `study_topics` | `user_id` | uuid | Nullable | study_topics_user_id_fkey -> profiles.id [CASCADE] |
| `subjects` | `user_id` | uuid | Nullable | subjects_user_id_fkey -> profiles.id [CASCADE] |
| `survey_responses` | `user_id` | uuid | Nullable | None |
| `sync_revisions` | `user_id` | uuid | Not null | None |
| `tasks` | `user_id` | uuid | Nullable | tasks_user_id_fkey -> profiles.id [CASCADE] |
| `teacher_invites` | `created_by` | uuid | Not null | None |
| `teacher_learner_conversations` | `learner_id` | uuid | Not null | None |
| `teacher_learner_conversations` | `teacher_id` | uuid | Not null | None |
| `teacher_learner_messages` | `sender_id` | uuid | Not null | None |
| `teacher_tutorial_reviews` | `reviewer_id` | uuid | Not null | None |
| `teacher_tutorials` | `author_id` | uuid | Not null | None |
| `teacher_tutorials` | `published_by` | uuid | Nullable | None |
| `timetable` | `user_id` | uuid | Nullable | timetable_user_id_fkey -> profiles.id [CASCADE] |
| `topic_mastery` | `user_id` | uuid | Not null | None |
| `traction_events` | `user_id` | uuid | Nullable | None |
| `user_achievements` | `user_id` | uuid | Not null | None |
| `user_careers` | `user_id` | uuid | Not null | None |
| `user_cortex` | `user_id` | uuid | Not null | None |
| `user_past_paper_state` | `user_id` | uuid | Not null | None |
| `user_profiles` | `user_id` | uuid | Not null | None |
| `user_question_attempts` | `user_id` | uuid | Not null | None |
| `user_roles` | `assigned_by` | uuid | Nullable | None |
| `user_roles` | `user_id` | uuid | Not null | None |
| `user_saved_questions` | `user_id` | uuid | Not null | None |

## No-FK identity columns

The following columns have no declared foreign key on the exact column and therefore require explicit ownership and deletion/retention treatment:

- `academic_contexts.user_id` (uuid, not null)
- `ai_anomalies.user_id` (uuid, nullable)
- `ai_usage_logs.user_id` (uuid, nullable)
- `app_notifications.user_id` (uuid, not null)
- `canonical_learning_projection_ledger.user_id` (uuid, not null)
- `challenge_attempts.user_id` (uuid, nullable)
- `challenges.challenger_id` (uuid, nullable)
- `community_uploads.contributor_id` (uuid, not null)
- `content_reviews.reviewer_id` (uuid, not null)
- `cortex_events.user_id` (uuid, not null)
- `cortex_generation_jobs.user_id` (uuid, not null)
- `cortex_memory.user_id` (uuid, not null)
- `cortex_verify_intervention_assessment_links.user_id` (uuid, not null)
- `cortex_verify_intervention_receipts.user_id` (uuid, not null)
- `curriculum_verification_events.reviewer_id` (uuid, nullable)
- `daily_challenges.user_id` (uuid, nullable)
- `daily_focus.user_id` (uuid, not null)
- `exam_completion_outbox.user_id` (uuid, not null)
- `exam_logs.user_id` (text, not null)
- `exam_mastery_projection_ledger.user_id` (uuid, not null)
- `exam_question_topic_proposals.reviewer_id` (uuid, nullable)
- `exam_result_questions.user_id` (uuid, not null)
- `exam_results.user_id` (uuid, nullable)
- `exam_submission_ledger.user_id` (uuid, not null)
- `experiment_assignments.user_id` (uuid, nullable)
- `export_logs.user_id` (uuid, nullable)
- `feedback.user_id` (uuid, nullable)
- `focus_sessions.user_id` (uuid, not null)
- `generated_course_approvals.approved_by` (uuid, not null)
- `generated_course_drafts.approved_by` (uuid, nullable)
- `generated_course_drafts.user_id` (uuid, not null)
- `generated_lessons.user_id` (uuid, not null)
- `insights.user_id` (uuid, not null)
- `insights_archive.user_id` (uuid, nullable)
- `learn_lessons.user_id` (uuid, not null)
- `learner_baseline_attempts.user_id` (uuid, not null)
- `learner_brain_events.user_id` (uuid, not null)
- `learner_curriculum_assessment_attempts.user_id` (uuid, not null)
- `learner_curriculum_objective_progress.user_id` (uuid, not null)
- `learning_events.user_id` (uuid, not null)
- `learning_paths.user_id` (uuid, not null)
- `learning_signals.user_id` (uuid, not null)
- `lesson_activity_events.user_id` (uuid, not null)
- `lesson_notes.user_id` (uuid, not null)
- `lesson_quiz_attempts.user_id` (uuid, not null)
- `lesson_votes.user_id` (uuid, not null)
- `native_ai_generation_limits.user_id` (uuid, not null)
- `native_exam_attempts.user_id` (uuid, not null)
- `native_exam_papers.user_id` (uuid, not null)
- `native_lesson_changes.user_id` (uuid, not null)
- `notification_preferences.user_id` (uuid, not null)
- `paper_learning_attempts.user_id` (uuid, not null)
- `paper_learning_sessions.user_id` (uuid, not null)
- `paper_learning_transfer_questions.user_id` (uuid, not null)
- `platform_channel_identities.external_user_id` (text, not null)
- `platform_channel_identities.user_id` (uuid, not null)
- `platform_channel_link_codes.user_id` (uuid, not null)
- `platform_channel_message_receipts.external_user_id` (text, not null)
- `platform_channel_message_receipts.user_id` (uuid, nullable)
- `platform_group_members.user_id` (uuid, not null)
- `platform_institution_members.user_id` (uuid, not null)
- `platform_user_relationships.approved_by` (uuid, nullable)
- `platform_user_relationships.created_by` (uuid, nullable)
- `platform_user_relationships.related_user_id` (uuid, not null)
- `platform_user_relationships.subject_user_id` (uuid, not null)
- `primary_activity_progress.user_id` (uuid, not null)
- `project_evidence.user_id` (uuid, not null)
- `project_milestones.user_id` (uuid, not null)
- `projects.user_id` (uuid, not null)
- `push_device_tokens.user_id` (uuid, not null)
- `recommendation_cache_invalidation_events.user_id` (uuid, not null)
- `recommendation_cache_versions.user_id` (uuid, not null)
- `revision_queue.user_id` (uuid, not null)
- `revisions.user_id` (uuid, not null)
- `school_announcement_recipients.user_id` (uuid, not null)
- `school_announcements.author_id` (uuid, not null)
- `school_attendance_records.learner_id` (uuid, not null)
- `school_attendance_sessions.created_by` (uuid, not null)
- `school_attendance_sessions.updated_by` (uuid, not null)
- `study_plans.user_id` (uuid, not null)
- `survey_responses.user_id` (uuid, nullable)
- `sync_revisions.user_id` (uuid, not null)
- `teacher_invites.created_by` (uuid, not null)
- `teacher_learner_conversations.learner_id` (uuid, not null)
- `teacher_learner_conversations.teacher_id` (uuid, not null)
- `teacher_learner_messages.sender_id` (uuid, not null)
- `teacher_tutorial_reviews.reviewer_id` (uuid, not null)
- `teacher_tutorials.author_id` (uuid, not null)
- `teacher_tutorials.published_by` (uuid, nullable)
- `topic_mastery.user_id` (uuid, not null)
- `traction_events.user_id` (uuid, nullable)
- `user_achievements.user_id` (uuid, not null)
- `user_careers.user_id` (uuid, not null)
- `user_cortex.user_id` (uuid, not null)
- `user_past_paper_state.user_id` (uuid, not null)
- `user_profiles.user_id` (uuid, not null)
- `user_question_attempts.user_id` (uuid, not null)
- `user_roles.assigned_by` (uuid, nullable)
- `user_roles.user_id` (uuid, not null)
- `user_saved_questions.user_id` (uuid, not null)

## Comparison with the PR #721 manifest

The PR manifest describes a prior-branch baseline of 98 identity-bearing columns across 95 tables, and marks it provisional. This live production snapshot finds 108 candidate identity columns across 98 tables under the pattern above. The counts are not directly interchangeable unless both inventories use the same exact column-name pattern, but the difference confirms that the manifest must be regenerated and reconciled against the live schema and current migration history before a deletion executor is approved.

The production migration ledger currently contains 245 entries; the latest applied migration returned by the read-only ledger listing is `20261220134822` (`leaderboard_view_reads_public_projection`). The account-deletion migration series in PR #721 is not recorded as applied in that ledger snapshot.

## Required next checks

1. Expand beyond column names to JSON/text payloads, secondary identifiers, Storage objects, local databases, caches, logs and processors.
2. Inspect every FK delete action, trigger, RLS policy, security-definer function and writer path.
3. Reconcile the exact live schema with the repository migration baseline and the proposed PR migrations.
4. Build disposable two-account A/B tests that prove account A is erased while account B and shared institutional/curriculum records survive.
5. Keep destructive execution disabled until an independent review signs off the resulting ownership/retention manifest.

