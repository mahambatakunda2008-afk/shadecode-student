# Live Account-Deletion Schema Reconciliation

**Audit date:** 2026-12-21  
**Target:** Supabase project `shadecode-student` (`zczdtffwzkctkxwmvalb`)  
**Source:** Read-only live Postgres catalog queries and the draft account-deletion branch at the time of review.  
**Status:** Evidence update only. This file does not authorise production DDL, account freezes, deletion, or worker activation.

## Scope and method

- Confirmed the target Supabase project is `ACTIVE_HEALTHY`.
- Inspected public-schema table metadata and foreign-key constraints through the Supabase database metadata interface.
- Queried `pg_constraint`, `pg_class`, `pg_namespace`, `pg_attribute`, and `information_schema.columns` for foreign keys referencing `auth.users(id)` and identity-like column names.
- Queried only schema metadata for this reconciliation. No learner row values, feedback bodies, attendance notes, message bodies, or Storage object contents were read.
- The public schema currently exposes 138 tables in the metadata listing.
- This is a targeted name-pattern/FK reconciliation, not a complete personal-data inventory. It does not inspect JSON/text payload contents, every alternate identifier, every write path, local device stores, provider retention, backups, or every Storage object.

## Live production Auth foreign-key blockers

The following live production foreign keys still prevent a direct Auth user deletion or require an explicit neutralisation path:

| Table.column | Current live delete action | Draft branch treatment / remaining decision |
|---|---|---|
| `exam_results.user_id` | NO ACTION | Proposed CASCADE in `20261220320000_account_owned_exam_results_feedback_cascade.sql`; two-account contract workflow added. |
| `feedback.user_id` | NO ACTION | Proposed CASCADE in the same migration; raw free-text feedback is account-owned and should not be retained merely by nulling its owner. |
| `exam_question_topic_proposals.reviewer_id` | NO ACTION | Proposed SET NULL in `20261220310000_exam_question_proposal_reviewer_retention.sql`; proposal content/evidence remains a separate privacy review. |
| `school_announcements.author_id` | RESTRICT | Proposed nullable author reference, neutral label, and departure trigger in `20261220210000_announcement_author_deletion_retention.sql`. |
| `school_attendance_sessions.created_by, updated_by` | RESTRICT | Proposed nullable references and neutral labels/timestamps in `20261220200000_shared_school_record_deletion_retention.sql`. |
| `school_attendance_records.learner_id, marked_by` | RESTRICT | Proposed nullable references and neutral labels/timestamps in the same migration. The school-record retention period and lawful basis still require product/legal review. |
| `user_roles.assigned_by` | NO ACTION | Draft migration adds a departure trigger to null the assigner and preserve neutral attribution. Last-admin, institution-owner succession, and role-revocation behavior still require integration tests and policy review. |

The draft branch also adds the separate account-owned exam-results/raw-feedback migration. These are branch proposals only: the live production FK definitions above remain unchanged until an independently approved release.

## Identity-like columns without a direct Auth FK

The live name-pattern query identified the following public columns with no direct FK to `auth.users(id)`. These must be resolved by exact ownership/write-path review, not by a generic UUID sweep:

| Table.column | Live schema note | Required disposition |
|---|---|---|
| `curriculum_verification_events.reviewer_id` | UUID; no FK; event also references curriculum version/objective | Determine whether it is an Auth identity or a durable reviewer record; retain curriculum history without retaining an unnecessary identity. |
| `daily_focus.user_id` | UUID; unique; no FK | Confirm canonical owner semantics and delete only exact account rows. |
| `generated_course_drafts.user_id` | UUID; no FK; approval rows link by draft_id | Trace draft ownership, approval history, generated content and any published copies. |
| `generated_course_drafts.approved_by` | UUID; no FK | Determine reviewer identity semantics and neutralise only after review. |
| `generated_course_approvals.approved_by` | UUID; no FK; FK to draft_id | Trace reviewer identity and approval audit retention. |
| `insights_archive.user_id` | UUID; no FK | Inspect archived insight payloads, derived data, retention and exact ownership. |
| `learning_events.user_id` | UUID; no FK | Trace event producers, identifiers in payloads, and derived analytics before deletion. |
| `platform_channel_identities.user_id` | UUID; no FK; external_user_id is text | Exact unlink/deletion of the user's connected channel identity; inspect provider-side deletion/retention obligations. |
| `platform_channel_link_codes.user_id` | UUID; no FK | Revoke outstanding codes and remove exact account link state. |
| `platform_channel_message_receipts.user_id` | Nullable UUID; no FK; external_user_id is text | Remove exact account-linked receipts and inspect provider IDs/message metadata; do not sweep another external identity. |
| `revisions.user_id` | UUID; no FK | Confirm ownership and content references before deletion. |
| `topic_mastery.user_id` | UUID; no FK | Confirm learner ownership, downstream use and derived aggregates. |
| `user_careers.user_id` | UUID; no FK; separate career_id FK | Delete exact personal associations while retaining shared career catalogue rows. |
| `user_cortex.user_id` | UUID; unique; no FK | Confirm whether this is legacy Cortex state and preserve the existing rule against assigning unscoped memory to another account. |

### Indirect profile references

Several identity-like columns do not reference Auth directly but reference `public.profiles(id)`, whose primary key references `auth.users(id)` with CASCADE. The live catalog showed this pattern for `achievements.user_id`, `cortex_insights.user_id`, `exams.user_id`, `study_topics.user_id`, `subjects.user_id`, `tasks.user_id`, and `timetable.user_id`. This indirect FK path must be recorded in the ownership graph; it is not equivalent to having no FK. The exact parent/child deletion order and any shared subject/catalogue semantics still need tests.

## Important corrections to the earlier manifest baseline

1. The prior 95-table / 98-column baseline is explicitly marked provisional. The live query now finds additional identity-like columns and indirect profile-linked ownership that must be reconciled with it.
2. A direct Auth-FK inventory alone is insufficient. Several platform channel tables, learning/analytics tables and legacy Cortex tables have identity-like columns with no direct Auth FK.
3. A foreign key to `profiles(id)` is an indirect Auth dependency and must not be misclassified as ownerless.
4. The live schema currently contains restrictive school-record FKs. The draft branch proposes neutral attribution, but schema migration success does not settle school retention, child-data, safeguarding, or institutional governance.
5. The draft branch's successful PostgreSQL contract tests prove the isolated fixtures behave as specified; they do not prove that every production table, writer, external processor, or device-local copy is covered.

## Next gates

- Extend the manifest with the exact identity-like columns above and their full FK/trigger/write-path graph.
- Inspect the definitions and source writers for every no-FK identity column before designing exact deletion predicates.
- Add disposable two-account tests for platform-channel unlinking, legacy learning/analytics tables, generated-course draft/approval history, and indirect profile-linked records.
- Resolve school attendance/announcement retention and last-admin succession with explicit policy and integration tests.
- Reconcile JSON/text identifiers, external processors, Storage keys, device-local stores and backup retention.
- Keep the account-deletion worker manual-review-only and do not apply migrations to production until all gates and the separate release decision are satisfied.

**Safety record:** all production inspection for this update was read-only. No production migrations, account changes, Auth deletions, Storage operations, or worker activations were performed.
