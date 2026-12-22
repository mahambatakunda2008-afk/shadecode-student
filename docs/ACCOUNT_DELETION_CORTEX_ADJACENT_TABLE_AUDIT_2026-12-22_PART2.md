# Account Deletion: Cortex-Adjacent Table Audit, Part 2

**Date:** 2026-12-22  
**Branch:** integration/account-erasure-clean-main  
**Scope:** ten remaining Cortex-adjacent tables, their live policies/FKs, writer paths, local replay state and contract-test fidelity.  
**Status:** read-only production inspection plus source review. No deletion approval.

## Live row counts

All ten tables below currently contain **zero rows** in the live project. The review used aggregate counts and schema/catalog metadata, not learner row contents. Zero rows do not remove the need to fence future writes or prove deletion behavior.

| Table | Live rows | RLS | Ownership / key |
|---|---:|---|---|
| ai_anomalies | 0 | enabled | nullable user_id; PK id |
| challenge_attempts | 0 | enabled | nullable user_id; PK id |
| cortex_verify_intervention_assessment_links | 0 | enabled | NOT NULL user_id; PK receipt_id; UNIQUE attempt_id |
| cortex_verify_intervention_receipts | 0 | enabled | NOT NULL user_id; PK id |
| daily_challenges | 0 | enabled | nullable user_id; PK id |
| experiment_assignments | 0 | enabled | nullable user_id or anonymous_id; PK id |
| learner_baseline_response_operations | 0 | enabled | NOT NULL user_id; PK (user_id, operation_id) |
| lesson_votes | 0 | enabled | NOT NULL user_id; PK (user_id, lesson_id) |
| native_ai_generation_limits | 0 | enabled | NOT NULL user_id; PK user_id |
| primary_activity_progress | 0 | enabled | NOT NULL user_id; PK (user_id, activity_id) |

## Live policy findings

- **ai_anomalies: security defect.** The live policy named `Admins can manage ai_anomalies` has `USING (true)` and `WITH CHECK (true)` for all authenticated users. The name does not make it admin-only. Any authenticated account with table privileges can satisfy that policy. The draft migration replaces it with `has_role(auth.uid(),'admin')` for both predicates, and the SQL contract checks that repair. The repair is not deployed. The live table is currently empty, but this remains a production policy defect.
- **experiment_assignments:** the live authenticated INSERT policy permits either the caller's own user_id or a NULL user_id. The draft migration tightens authenticated inserts to require `user_id = auth.uid()`; anonymous assignments remain a service-side path. Anonymous rows must not be mistaken for a departed user's rows.
- **challenge_attempts:** authenticated SELECT is limited to the attempt owner or the owner of the referenced challenge. No authenticated INSERT policy was found; application writes use a service-role helper after the route authenticates and derives the user ID.
- **daily_challenges, lesson_votes and primary_activity_progress:** owner-scoped authenticated policies are present. The UPDATE policies for these tables include owner checks in both USING and WITH CHECK.
- **cortex_verify_intervention_assessment_links, cortex_verify_intervention_receipts, learner_baseline_response_operations and native_ai_generation_limits:** RLS is enabled with no authenticated policies. Their intended access path is trusted server/service-role code or narrowly scoped SECURITY DEFINER RPCs, not direct browser table access.

## Foreign-key and shared-data behavior

- `ai_anomalies.user_id` and `resolved_by` both use ON DELETE SET NULL. The draft Auth-departure trigger retains an anomaly row but clears user attribution, replaces its description with a neutral retention label and clears the recommendation.
- `challenge_attempts.user_id` uses ON DELETE SET NULL; `challenge_attempts.challenge_id` references shared `challenges` with ON DELETE CASCADE. The draft Auth trigger anonymizes the departing learner's attempt display name and neutralizes the departing challenger's name on the shared challenge before the Auth FK clears challenger_id. This preserves battle history instead of deleting another learner's attempt. Tests must verify that deleting a challenger does not erase other learners' attempts.
- `cortex_verify_intervention_assessment_links` references both the receipt and the lesson quiz attempt with ON DELETE CASCADE; its user_id also cascades from Auth. It has a receipt_id primary key and a unique attempt_id.
- **Schema drift:** live `cortex_verify_intervention_receipts.consumed_attempt_id` references `lesson_quiz_attempts(id)` with ON DELETE RESTRICT, while the repository migration `20261202180000_cortex_verify_intervention_receipts.sql` declares ON DELETE SET NULL. The live constraint must be reconciled against the migration history before any Auth deletion test is treated as representative. With RESTRICT, a consumed receipt can block deletion of its linked attempt unless the receipt/link cleanup order and constraint behavior are proven.
- `daily_challenges.user_id` cascades from Auth. The completion RPC also updates `profiles.xp/level`; the profile identity key is `profiles.id`, so the separate profile write barrier must be exercised in the same completion-versus-freeze race test.
- `experiment_assignments.user_id` cascades from Auth; `experiment_id` cascades from the shared `experiments` catalogue. Delete only account-linked assignment rows. Preserve anonymous assignments and the shared experiment definition.
- `learner_baseline_response_operations` has a composite FK to `learner_baseline_attempts(id,user_id)` with ON DELETE CASCADE and a separate Auth-user cascade. The operation log stores the submitted response JSON and is idempotency state, not a shared curriculum record.
- `lesson_votes.user_id` cascades from Auth; `lesson_id` references shared `lesson_library` with ON DELETE CASCADE. Its AFTER INSERT/UPDATE/DELETE SECURITY DEFINER trigger adjusts the shared lesson helpful_up/helpful_down counters. Account cleanup must delete only that learner's vote and verify that the aggregate is decremented exactly once. Never delete the shared lesson to remove a vote.
- `native_ai_generation_limits.user_id` is the primary key and cascades from Auth. Its service-role-only `consume_native_ai_generation_slot(uuid)` RPC upserts the rolling generation counter. The Edge Function validates the bearer token and derives the user ID before calling it; the RPC itself accepts an explicit user ID and therefore depends on its restricted EXECUTE grants and caller validation.
- `primary_activity_progress` uses a composite (user_id, activity_id) primary key. The activity FK cascades to shared `primary_activities`; account cleanup must remove only the learner's progress, never the shared activity or curriculum pack.

## Writer and replay paths

### Baseline assessment response operations

- `src/app/api/learner/baseline/attempt/route.ts` validates the bearer token with Supabase Auth, derives the owner from the verified user, then uses a service-role client to create/resume a baseline attempt.
- `src/app/api/learner/baseline/response/route.ts` validates the bearer token and calls `save_learner_baseline_response`. The SECURITY DEFINER RPC requires auth.uid(), locks the exact owner-bound attempt, validates the item and response, inserts the idempotency operation and updates the attempt in one transaction.
- `src/app/api/learner/baseline/complete/route.ts` calls `complete_learner_baseline_attempt`. Completion projects topic mastery and canonical Cortex events before marking the attempt complete, in one database transaction. The draft write barrier covers the response-operation table, baseline attempts, topic mastery and canonical Cortex event stores. Freeze races must cover attempt creation, response save/replay and completion, including the downstream projection writes.

### Cortex Verify intervention receipts

- The browser tracker stores only a receipt pointer plus subject/topic context; it deliberately does not store the question, answer, image or explanation text.
- The receipt and assessment-link tables have no authenticated policies and are service-role/server-owned. The draft barrier covers both.
- Test issue: reconcile the live RESTRICT versus migration SET NULL FK before testing receipt consumption and deletion. Test both unconsumed and consumed receipts, and verify no receipt or link for account B is touched.

### Daily challenges and XP

- `src/app/api/challenges/today/route.js` authenticates using verified claims, scopes reads and upserts to that user_id, and writes daily_challenges.
- `src/app/api/challenges/today/complete/route.js` verifies ownership of the selected row before calling `complete_daily_challenge`.
- The SECURITY DEFINER completion RPC locks the challenge row, verifies the caller identity (or service role), marks completion and updates XP/level on `profiles`. A freeze test must race this RPC with account freeze and prove both the daily challenge and profile XP path are fenced; otherwise a late RPC could mutate profile state after the lifecycle snapshot.

### Primary activity progress and browser-local replay

- `src/components/discovery/DiscoveryActivity.tsx` reads and upserts `primary_activity_progress` using the signed-in learner ID. When offline or when the upsert fails, it queues a progress object in localStorage under `shadecode:discovery:progress-queue:v2`; activity attempt/cache state is stored under `shadecode:discovery:activity:v4:<userId>:<activityId>`.
- `src/lib/intelligence/emitLearningEvent.ts` confirms that `flushDiscoveryProgress()` replays only entries whose userId matches the currently remembered account and retains other owners' entries. This is a deliberate multi-account isolation behavior, but the queue and per-user activity caches are still local personal data.
- PR #723's current `eraseAccountLocalData()` coordinator does not clear this owner-indexed discovery progress queue or the per-user discovery activity cache. It also explicitly leaves the separate owner-tagged Cortex event queue unresolved because its enqueue path is not yet protected by the local erasure barrier. These are local-erasure gaps, not production database gaps.
- Before claiming local erasure complete, clear only the departing owner's queue entries, activity-cache keys and owner-keyed cross-product evidence; preserve other owners' entries. The queue producers and flushers must share the same account write barrier so an active tab cannot recreate data after cleanup. Test A/B queue isolation, a concurrent enqueue-versus-erasure race, and a flush-versus-erasure race.

### Lesson votes

- `src/app/api/library/vote/route.ts` authenticates the user, checks subject access and upserts `lesson_votes` on (user_id, lesson_id).
- Its trigger mutates shared lesson vote counters on insert/update/delete. Existing SQL contract coverage checks aggregate changes when a vote is inserted, updated, and manually deleted under a cleanup permit. Add a schema-faithful Auth-cascade case to prove the same decrement occurs once during account deletion.

### Challenge attempts and AI anomalies

- `src/app/api/challenge/attempt/route.ts` and `src/app/api/challenge/mark/route.ts` authenticate the learner and use a service-role helper to write challenge_attempts. The draft retention policy is to keep the shared score/history while replacing the departing learner identity with a neutral label.
- The inspected `src/app/api/admin/ai-anomalies/route.ts` reads ai_usage_logs, computes anomalies and returns them; no write to `ai_anomalies` was found in that route. No active writer for this table was identified in this pass. Treat it as legacy/admin-owned until the complete writer inventory proves otherwise.

## Test fidelity and remaining blockers

The existing `supabase/tests/account_deletion_write_barrier.test.sql` exercises write rejection for these tables, challenge/AI anomaly anonymization, daily challenge cascade, experiment assignment A/B preservation, and lesson vote aggregate reversal. It is useful coverage, but its fixture is **not schema-faithful** for several live tables:

- Fixture `lesson_votes` has a synthetic id primary key; production uses (user_id, lesson_id).
- Fixture `primary_activity_progress` has a synthetic id primary key; production uses (user_id, activity_id).
- Fixture `native_ai_generation_limits` has a synthetic id primary key; production uses user_id.
- Fixture `learner_baseline_response_operations` has a synthetic id primary key; production uses (user_id, operation_id) and the composite attempt/user FK.
- Fixture Cortex Verify tables use generic id/user_id/payload shapes; production has receipt_id and attempt_id relationships, uniqueness and the consumed-attempt FK.

The fixture therefore proves the generic trigger behavior, but not the live composite keys, full FK graph, trigger side effects or Auth-cascade ordering. It also does not currently assert post-Auth-deletion removal for every one of these tables. Add a disposable integration fixture generated from/reconciled to the live DDL and run A/B deletion, actual cascade, consumed-receipt RESTRICT/SET NULL, challenge-history preservation, vote aggregate reversal, baseline replay, and freeze-concurrency cases.

The draft migration declares barriers for these ten tables and includes the ai_anomalies policy repair and experiment-assignment INSERT tightening. Those declarations are not deployed. The live production lifecycle table and cleanup-permit schema remain absent; no production trigger or policy was changed during this audit.

## Required next steps

1. Reconcile the live consumed-receipt FK with migration history and choose one explicit deletion rule.
2. Replace generic fixture table definitions with schema-faithful DDL for composite-key and relationship-heavy tables.
3. Add Auth-cascade assertions for intervention receipts/links, baseline response operations, native generation limits, primary activity progress and lesson votes.
4. Add daily-challenge completion versus freeze tests that cover the profiles XP update.
5. Repair the live ai_anomalies admin policy in a separately reviewed, tested production change; do not assume the draft migration has fixed it.
6. Extend PR #723 local erasure to clear owner-indexed discovery queues/caches and make all queue producers/flushers honor the same local account barrier.
7. Continue the wider inventory for non-user_id owner/actor columns, JSON payload identifiers, provider copies and device-local stores.

No production rows, policies, triggers, migrations, Auth users or Storage objects were changed. PR #721 remains draft and manual-review-only.
