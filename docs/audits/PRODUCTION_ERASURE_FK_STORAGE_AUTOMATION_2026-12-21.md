# Production Account-Erasure Relationships, Storage and Automation Snapshot

**Snapshot date:** 2026-12-21  
**Environment:** Live ShadeCode Student Supabase production project  
**Method:** Read-only PostgreSQL catalog and configuration metadata. No user row values, Auth identity records, Storage object names/metadata, secrets, or content were queried. No production changes were made.

## 1. Auth-user foreign-key relationships

The live catalog reports **100 foreign-key column relationships referencing `auth.users`**:

| Delete action | Relationships |
|---|---:|
| CASCADE | 76 |
| SET NULL | 15 |
| NO ACTION | 4 |
| RESTRICT | 5 |

The 9 NO ACTION / RESTRICT relationships are direct deletion blockers unless a reviewed lifecycle step resolves them before the Auth identity is deleted:

| Table | Column | Delete action | Required treatment |
|---|---|---|---|
| `exam_question_topic_proposals` | `reviewer_id` | NO ACTION | Clear reviewer attribution or retain via a documented non-identifying reference |
| `exam_results` | `user_id` | NO ACTION | Decide whether personal exam history is erased or retained in a genuinely de-identified form; do not preserve a direct account identifier |
| `feedback` | `user_id` | NO ACTION | Define support/abuse/legal retention and de-identification policy |
| `school_announcements` | `author_id` | RESTRICT | Preserve school announcement content only with safe author attribution treatment and institution approval |
| `school_attendance_records` | `marked_by` | RESTRICT | Preserve the audit record while replacing the direct staff actor identity with an approved non-personal audit reference |
| `school_attendance_records` | `learner_id` | RESTRICT | Attendance is a learner record. Define school retention, lawful basis, guardian/school process, and whether account closure differs from erasure |
| `school_attendance_sessions` | `created_by` | RESTRICT | Preserve session audit integrity with a documented non-personal attribution strategy |
| `school_attendance_sessions` | `updated_by` | RESTRICT | Same as above; preserve audit integrity without retaining an unnecessary account identifier |
| `user_roles` | `assigned_by` | NO ACTION | Preserve role history only with a documented, non-identifying actor reference |

**Important:** These constraints show why deleting Auth last is necessary but not sufficient. The executor must explicitly resolve all blocking relationships before attempting Auth deletion. A generic cascade or broad `SET NULL` sweep would damage institutional audit history and learner records.

The complete FK inventory should be regenerated from the production catalog during each release review; this document highlights the blocker set and counts rather than duplicating all 100 rows.

## 2. Production Storage inventory

The live project currently has four private buckets:

| Bucket | Public? | Current purpose indicated by name/policies | Deletion treatment |
|---|---:|---|---|
| `community-uploads-pending` | No | User-submitted uploads awaiting moderation; object paths expose the submitter's user ID in the first folder | Delete exact pending objects owned by the account; preserve approved/shared content only under a reviewed retention rule |
| `past-papers` | No | Shared curriculum/exam resources | Do not delete shared content as part of an individual account erasure |
| `shadecode-backups` | No | User local-first backup files; RLS path convention uses user ID as first folder | Delete all exact objects and versions belonging to the account, including archived/versioned objects |
| `teacher-media` | No | Teacher tutorial/media assets; path convention uses author user ID then tutorial ID | Distinguish unpublished drafts from reviewed/published shared tutorials; delete drafts, preserve shared assets only after attribution and institutional-retention review |

The storage object schema contains both `owner` (UUID) and `owner_id` (text), plus `name`, `metadata`, `user_metadata`, version and archive fields. Therefore deletion cannot rely on a single ownership column. It must reconcile owner metadata, path conventions, versions, delete markers, and references from relational records.

The current policies confirm:
- Backup objects are readable/updatable/deletable only by the user whose ID is the first path segment.
- Pending uploads are stored in a user-first-folder convention, with admin access for review.
- Teacher media is stored under author ID / tutorial ID and may be visible to authorised learners once a tutorial reaches review/verified/published states.
- Past papers are shared authenticated resources, not per-user backups.

The Storage service has protective delete triggers on buckets and objects. Do not delete bucket rows or issue broad SQL deletes against Storage metadata. Use the supported Storage object API with exact bucket/key/version targets, and verify object bytes and metadata removal.

## 3. Triggers and background processing

The live catalog includes user-data triggers that create downstream effects, including:
- App notifications enqueue push-delivery outbox work.
- Cortex events invalidate recommendation caches.
- Lesson completion writes Cortex events and curriculum progress.
- Lesson changes write native sync revisions and traction analytics.
- Focus sessions, quiz attempts, announcements, messages, tutorials and achievements create notifications.
- Profile changes update leaderboard projections and subject catalogs.

The account lifecycle must fence these side effects and drain or cancel queued work before final erasure. Otherwise a delayed worker may recreate data, deliver notifications, or write analytics after an account is frozen or deleted.

The current active `pg_cron` inventory contains four jobs:
1. Every minute: dispatch push outbox.
2. Every 30 minutes: generate learning engagement.
3. Every 30 minutes: enqueue task deadline notifications.
4. Every 30 minutes: enqueue streak-protection notifications.

No account-deletion worker schedule was present in this live cron inventory. The proposed PR #721 worker is a manual-review-only queue and is not activated in production.

## 4. Implications for PR #721

Keep PR #721 draft. Before an executor is designed or approved:

1. Add all 9 NO ACTION / RESTRICT relationships to the lifecycle ownership and retention manifest with an explicit, reviewed resolution for each.
2. Define separate account closure and data erasure behavior for school attendance, announcements, role history, feedback and exam records. Institutional records may have a legitimate retention requirement; that does not justify retaining unnecessary account identifiers.
3. Implement exact-key Storage discovery and deletion for each bucket, including object versions and archived objects. Preserve shared past papers and approved learning assets where justified.
4. Fence notification, sync, analytics, cache, and scheduled jobs. Add a durable cancellation/drain barrier before the Auth identity is removed.
5. Test on disposable fixtures with two accounts, shared school records, multiple devices, shared teacher media and retry/failure injection.
6. Verify deletion from database, Storage, external providers, logs/analytics, push tokens, caches, backups and local device stores, with documented retention exceptions.

## 5. Safety boundary

This is a metadata/configuration snapshot, not proof of row-level ownership or content disposition. No production records or object contents were inspected. No migrations, DDL, Storage deletes, cron changes, worker activation, account freezes or account deletions were performed.
