# Account Deletion: Reviewer and School-Relationship Audit, Part 3

**Date:** 2026-12-22  
**Scope:** Auth-linked reviewer history, curriculum audit events, teacher invites, user relationships, teacher conversations and tutorial history.  
**Production inspection:** read-only schema and aggregate counts. No row contents were inspected.

## Live snapshot

| Table | Rows | Relevant identity behavior |
|---|---:|---|
| `content_reviews` | 83 | 83 rows attributed to one current Auth reviewer; direct Auth FK originally CASCADE |
| `curriculum_verification_events` | 1 | Reviewer ID is nullable, has no Auth FK; current row has NULL reviewer |
| `teacher_invites` | 0 | Creator Auth FK CASCADE; used_by Auth FK SET NULL |
| `platform_user_relationships` | 0 | Both participant IDs cascade; created_by and approved_by set null |
| `teacher_learner_conversations` | 0 | Both teacher and learner Auth FKs cascade in live schema |
| `teacher_tutorials` | 0 | Author Auth FK CASCADE in live schema |
| `teacher_tutorial_reviews` | 0 | Reviewer Auth FK CASCADE in live schema |

These are point-in-time counts. Zero rows do not remove the need to fence future writes or test deletion semantics.

## Content review history: 83 rows

- Live `content_reviews` has 83 rows, one distinct reviewer, and all 83 reviewer IDs currently match an Auth user.
- The writer is `src/app/api/teacher-review/route.ts`. It calls `getReviewer()`, then writes through `reviewer.supabase.from("content_reviews").upsert(...)`. `getReviewer()` uses the authenticated server Supabase client and admits teachers/admins. This is not a service-role write.
- The draft account lifecycle migration already changes the reviewer FK to nullable and retains review verdicts with neutral `reviewer_label` attribution. This avoids losing shared moderation history.
- **Bug fixed in this branch:** the lifecycle trigger previously required `auth.role() = service_role` for every insert/update. That would reject the actual authenticated teacher-review API route after the migration was installed. The trigger now has an explicit authenticated-owner mode for this table: actor must equal `reviewer_id` and must have a teacher/admin role. All other reviewer lifecycle tables remain service-role-only unless explicitly opted in.
- **Privacy improvement:** on account departure, the reviewer's free-text `note` is now nulled while verdict/history remain. Notes are user-authored free text and should not be retained without a separate retention basis.
- The SQL contract now tests an authenticated admin insert, frozen-account rejection, exact reviewer neutralisation, note redaction, and preservation of another reviewer's row.

## Curriculum verification events: one row

- Live schema: nullable `reviewer_id` has no Auth FK; `notes` is text and `evidence` is JSONB. RLS denies direct anon/authenticated Data API access.
- The one live event has a NULL reviewer. The application source scan and live function-body scan found no active writer for this table. The admin curriculum API updates curriculum versions, objectives and coverage records but does not insert into this event table. Treat the current row as legacy or externally produced until its producer is established.
- The draft migration installs a service-role-only reviewer lifecycle trigger and neutralises reviewer ID on account departure. It currently retains notes/evidence. Those payloads may be shared curriculum evidence, but could contain personal information. Their retention needs a content-level policy and producer trace before any broader cleanup is approved.

## Teacher invites

- Live table is empty. `created_by` references Auth with ON DELETE CASCADE; `used_by` references Auth with ON DELETE SET NULL.
- `src/app/api/teacher/invites/route.ts` creates an invite through the authenticated Supabase client after `getReviewer()` verifies admin status. The plaintext code is returned once; only its SHA-256 hash is stored.
- **Freeze gap fixed in this branch:** the draft migration did not previously fence invite creation. A new BEFORE INSERT trigger uses the reviewer lifecycle barrier with authenticated-owner mode. The authenticated creator must match `created_by` and hold teacher/admin role; the route's existing RLS/admin check still requires admin. A frozen creator cannot mint new invites.
- The schema-faithful fixture and contract now cover creator-owned invite cascade, another creator's invite surviving while the departing redeemer is nulled, authenticated admin creation and frozen-account rejection.

## Relationships and conversations

- `platform_user_relationships` is empty. Both `subject_user_id` and `related_user_id` cascade from Auth; `created_by` and `approved_by` are set null. Deleting either participant removes that relationship row, while the unrelated relationship survives. Its JSONB metadata still needs payload review if it can contain personal notes.
- `teacher_learner_conversations` is empty. Both teacher and learner IDs cascade from Auth in the live schema. The existing shared-record retention migration deliberately changes the account-departure behavior to archive the conversation, neutralise the departing participant and preserve the other participant's shared history. The existing SQL contract tests teacher departure and learner departure separately.
- The existing membership/relationship contract checks A/B participant isolation and preserves an unrelated C-to-D relationship. The existing conversation contract verifies neutral participant labels and preserves unrelated conversations.

## Teacher tutorial history

- Live tutorial and review tables are empty.
- The draft `20261220250000_teacher_tutorial_deletion_retention.sql` changes author/reviewer FKs to SET NULL, preserves published content under a neutral author label, removes private drafts, and redacts reviewer notes while preserving verdict/history where policy permits.
- Dedicated disposable PostgreSQL workflow and contract exist. They cover departing author/reviewer, published content, manual-review holds, media cleanup keys and unrelated review history.
- These contracts run against synthetic fixtures. They are not evidence that any production migration has been applied.

## Current draft-branch changes

In `20261220280000_account_deletion_database_write_barrier.sql`:

1. Authenticated reviewer writes are now allowed only for explicitly opted-in tables and only when actor equals the reviewer and has teacher/admin role.
2. `content_reviews` opts in because its actual route uses the authenticated Supabase client.
3. Teacher invite creation now has an authenticated creator lifecycle fence.
4. Content review notes are redacted on reviewer departure while verdict and neutral audit attribution remain.
5. Other reviewer identity surfaces remain service-role-only unless separately reviewed.

The write-barrier SQL contract fixture now includes teacher invites with the live creator-CASCADE / redeemer-SET-NULL FK semantics. The test exercises authenticated content review and invite creation, freeze rejection, and A/B Auth-deletion behavior.

## Remaining decisions

- Decide the retention/redaction policy for `curriculum_verification_events.notes` and JSONB `evidence`; trace the external or legacy producer.
- Review whether relationship JSONB metadata and shared conversation message content can contain personal information requiring selective redaction.
- Keep the teacher invite and content review authenticated-writer tests as release gates. A passing synthetic SQL contract does not replace route-level integration tests against Supabase Auth/RLS.
- No production migration, policy, trigger, Auth account, row or Storage object was changed. PR #721 remains draft and manual-review-only.
