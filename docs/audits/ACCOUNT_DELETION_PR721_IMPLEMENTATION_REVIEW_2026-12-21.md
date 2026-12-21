# Account Deletion PR #721: Implementation Review

**Review date:** 2026-12-21  
**PR:** [#721 Account erasure: clean integration on current main](https://github.com/mahambatakunda2008-afk/shadecode-student/pull/721)  
**Reviewed head:** `17722fd7588a20902a78e881442dd16ee683b76b`  
**Base:** `main` at `669e679f375388100a0aacf769c065f2007913ed`  
**Review type:** Source-level review of the PR description, changed-file inventory, key SQL migrations, Edge Functions, schema manifest and CI run list. No production database was queried or modified.

## 1. Decision

**Keep PR #721 in draft. Do not merge or deploy it as a complete account-deletion feature.**

The branch is a useful clean-main backend foundation. All 15 PR-associated GitHub Actions runs on the reviewed head passed, including PostgreSQL contract suites, typecheck, general CI and offline navigation. The separate Vercel status is still failed because the account/deployment is blocked; it is not one of those GitHub Actions passes.

The PR is deliberately non-destructive: authenticated request intake and a leased queue that places requests into manual review. It does not freeze accounts, execute deletion, remove Storage objects, integrate Web/Android/Windows local cleanup, or run an automatic schedule. That boundary is correct while the ownership and retention inventory is incomplete.

## 2. What is sound in the current foundation

- Request intake validates the bearer token with Supabase Auth and the SQL function independently requires an authenticated JWT with `auth_time` no more than ten minutes old.
- The request RPC uses the authenticated identity rather than accepting a client-supplied target user ID.
- An active-request partial unique index and per-user advisory lock make duplicate submissions idempotent.
- Request reads are RLS-scoped to the owner and the Edge Function also applies an explicit owner predicate.
- The queue uses `FOR UPDATE SKIP LOCKED`, bounded batch size, claim tokens and expiring leases.
- The only worker outcome currently enabled is a manual-review hold. The response explicitly reports `deletion_executed: false`.
- The write barrier and offline-sync fence share the per-account advisory-lock key, so a freeze can serialize with in-flight sync work.
- The migration tests exercise active writes, frozen writes, account separation, stale-auth rejection, duplicate request handling and queue leases.
- Shared school records, announcements, role assignments, published community uploads and teacher tutorials receive explicit retention treatment rather than blind cascade deletion.

These are meaningful foundations, not end-to-end deletion acceptance.

## 3. Merge/release blockers

### A. Refresh the ownership manifest against the actual current base

The included `docs/ACCOUNT_DELETION_CURRENT_SCHEMA_MANIFEST.md` still identifies its source branch as `fix/account-deletion-outbox-fence`. It says its inventory is a prior-branch snapshot and explicitly requires revalidation against current `main`. It lists 98 identity-bearing columns across 95 public tables, but calls that baseline provisional.

Before an executor can be designed or approved:
1. Re-run a read-only schema inventory against the exact current base/migration state.
2. Reconcile all tables, identity columns, FK actions, triggers, RLS policies, RPCs, JSON/free-text payloads, Storage buckets/keys, local databases, caches and external processors.
3. Record exact ownership/disposition and retention rationale for each data class.
4. Build two-account A/B tests for every deletion or anonymisation action, including shared parent and child records.
5. Store the query, timestamp, environment identifier and resulting inventory hash in the repository. Do not put production secrets or personal data in the report.

The current manifest is a useful starting point, not a verified deletion map.

### B. Define retention for deletion metadata and transaction permits

The Auth `BEFORE DELETE` function `purge_account_ai_analytics_before_auth_delete()` inserts rows into `account_deletion_private.cleanup_permits` and `account_deletion_private.retention_permits`. The reviewed function does not remove those rows after the cascading Auth deletion has completed. The request and lifecycle tables also retain the raw account UUID after Auth deletion.

Before release, document:
- Which deletion-request audit fields must be retained, for what purpose, and for how long.
- Whether the lifecycle row should retain a raw UUID or a non-reversible tombstone.
- How transaction-scoped cleanup/retention permit rows are removed after all FK cascades and Auth triggers finish.
- How cleanup is verified without prematurely removing permits needed by cascades.

This is a privacy/data-minimisation and database-hygiene gate. Do not delete permits inside the BEFORE trigger because cascades may still need them; design and test cleanup at a safe point after the cascade work.

### C. Complete the deletion executor only after A and B

The current worker is intentionally manual-review only. A future executor needs explicit, staged and idempotent operations:
1. Re-authenticated request and cancellation/recovery rules.
2. Freeze account and fence every write path, including direct REST, RPC, native sync, background jobs and exam outbox.
3. Drain/cancel in-flight work and push/notification queues.
4. Delete exact account-owned rows and exact object keys only.
5. Neutralise shared-record attribution and preserve other users' data.
6. Verify every stage and record partial-failure state.
7. Delete Auth identity last.
8. Remove local Web/Android/Windows data and revoke sessions/credentials.
9. Verify no personal data remains outside explicitly documented retained records.

No broad bucket deletion, wildcard SQL, or guessed ownership should be allowed.

### D. Add client and lifecycle integration

The PR has no user-facing deletion request/status UI and no local cleanup integration. The companion PRs #719, #722 and #723 are partial components and must be reconciled against one lifecycle contract. The final experience must show pending/manual-review/completed states accurately and must prevent local queues from replaying after a deletion request is approved or an account is frozen.

## 4. Migration coverage gap: three live FK blockers remain unresolved

A direct comparison of the live Auth FK catalog against every account-deletion migration in PR #721 found that the branch does not yet resolve all nine production NO ACTION / RESTRICT relationships.

The shared-school-record migration handles the attendance session and attendance record RESTRICT relationships by making identity references nullable and changing them to `ON DELETE SET NULL`. The announcement migration handles `school_announcements.author_id`. The role-assignment migration neutralises `user_roles.assigned_by`. These are deliberate retention treatments, subject to final privacy and institution review.

However, **three live NO ACTION relationships are not addressed by any migration in the PR's changed-file set**:

| Table | Column | Live delete action | Missing decision |
|---|---|---|---|
| `exam_results` | `user_id` | NO ACTION | Define whether results are erased or retained in a truly de-identified form; preserve learner records only with a documented lawful/institutional retention basis |
| `feedback` | `user_id` | NO ACTION | Define support/abuse retention, redact free-text and attachments as appropriate, and remove direct account linkage before Auth deletion |
| `exam_question_topic_proposals` | `reviewer_id` | NO ACTION | Neutralise reviewer attribution or retain only an approved non-identifying audit reference |

These constraints can prevent the final Auth delete from succeeding. They are not merely future polish. Add dedicated migrations, tests and ownership/retention decisions before treating the backend foundation as migration-complete.

## 5. Implemented a targeted reviewer-attribution fix on PR #721

I added a small migration and an isolated PostgreSQL contract test to the existing PR branch:

- `supabase/migrations/20261220310000_exam_question_proposal_reviewer_retention.sql`
- `supabase/tests/fixtures/account_deletion_exam_question_proposal_reviewer_schema.sql`
- `supabase/tests/account_deletion_exam_question_proposal_reviewer.test.sql`
- `.github/workflows/account-deletion-exam-question-proposal-reviewer-retention.yml`

The migration changes only `exam_question_topic_proposals.reviewer_id` to `ON DELETE SET NULL`. It preserves the proposal, evidence, review status and timestamp, and clears only the departing reviewer's direct Auth reference. The test verifies that the proposal and evidence remain and an unrelated reviewer's attribution is unchanged.

The workflow was observed queued on PR head `d29020d0ec3f901886df99cb041ceefbfd6f4f9d`. **This change is not yet CI-verified.** Do not merge based on the presence of the workflow alone.

Two direct NO ACTION blockers remain without a migration in this PR:
- `exam_results.user_id`
- `feedback.user_id`

Both are nullable in production, but their retention/de-identification treatment requires a product/privacy decision. Exam scores and feedback text may remain personal or identifying even after the user ID is cleared, so I have deliberately not guessed a destructive or retention policy.

## 6. Storage cleanup queue retention gap

The teacher-tutorial retention migration creates `private.account_deletion_storage_cleanup` with raw `account_id` and exact `object_name` fields. The Auth BEFORE DELETE trigger inserts pending/manual-review entries for teacher-media objects and deletes draft tutorial rows, but this migration does not define a post-cleanup retention/erasure policy for those queue rows.

That queue is useful for exact-key cleanup, but it itself contains identifying metadata and may contain the departing account ID in the object path. Define a bounded retention period and post-success action: remove exact object metadata from the queue or replace the account identifier and path with a non-reversible audit reference after Storage cleanup has been verified. Keep unresolved/manual-review records only under an explicit retention rule. The same rule must cover `private.account_deletion_tutorial_markers` and the cleanup/retention permit tables.

## 6. Required verification before marking the backend foundation complete

- Apply the full migration sequence to a clean disposable database built from the current main schema, not only isolated hand-authored fixtures.
- Run every contract test and the full project CI against the final PR head.
- Compare the resulting schema with the inventory manifest.
- Verify all Auth delete triggers and FK cascades in a disposable two-account environment.
- Test failure injection between every deletion stage, retry and lease expiry.
- Verify Storage exact-key deletion and shared-object references.
- Verify retained school conversations, announcements, role history, approved uploads and published tutorials do not expose personal data after attribution is neutralised.
- Verify no stale transaction permits, personal identifiers, tokens, local caches or pending sync jobs remain after the documented retention window.
- Obtain security review and explicit release approval before enabling a destructive executor.

## 5. Current status

| Component | Review status |
|---|---|
| Authenticated request intake | Implemented; contract tests passed |
| Recent-authentication requirement | Implemented; contract tests passed |
| Request ownership/RLS | Implemented; contract tests passed |
| Queue leases and manual-review hold | Implemented; contract tests passed |
| Shared-record retention migrations | Contract tests passed on fixtures; current-schema validation pending |
| Write barrier and sync fence | Contract tests passed on fixtures; full current-schema integration pending |
| Ownership manifest | **Blocked: prior-branch baseline, not refreshed against current main** |
| Permit/audit metadata retention | **Needs explicit cleanup and retention design** |
| Destructive executor | Not implemented |
| Storage cleanup | Not implemented |
| Web/Android/Windows local erasure | Not integrated |
| End-to-end account deletion | Not implemented / not verified |
| Production rollout | Not authorised |

## 6. Live production metadata check (read-only)

A read-only catalog inspection was then performed against the connected live ShadeCode Student Supabase project. No application rows, Auth users, Storage objects, or user content were queried.

- 138 public base tables.
- 108 candidate account/identity columns across 98 tables, using an explicit name pattern that includes user/owner/author/reviewer/teacher/learner/contributor/sender/challenger/approver/publisher/creator/updater/actor/recipient identifiers.
- 91 of those columns have a declared FK on that exact column; 17 do not.
- The 17 no-FK columns include the 13 older manifest entries plus additional identity-like fields such as `generated_course_approvals.approved_by`, `generated_course_drafts.approved_by`, and external channel IDs. These must be dispositioned, not silently ignored.
- The live migration ledger has 245 entries and ends at `20261220134822` (`leaderboard_view_reads_public_projection`). The proposed account-deletion migration series in PR #721 is not present in the live applied ledger.
- The current production `community_uploads.contributor_id` is still NOT NULL; the PR proposes a nullable retained-attribution path. That is a proposed schema transition, not a live behavior today.

The detailed reproducible metadata-only snapshot is [PRODUCTION_ACCOUNT_IDENTITY_SCHEMA_SNAPSHOT_2026-12-21.md](PRODUCTION_ACCOUNT_IDENTITY_SCHEMA_SNAPSHOT_2026-12-21.md).

The live counts use a broader, explicitly documented column-name pattern than the older manifest, so they are not a direct one-to-one count comparison. They demonstrate why the old manifest cannot be treated as the current production inventory. JSON/text payloads, object metadata, device-local data, logs and processors remain outside this column inventory.

## 7. Safety boundary

No PR was merged, no production migration was applied, no worker was activated, no account was frozen or deleted, and no user data was changed during this review.
