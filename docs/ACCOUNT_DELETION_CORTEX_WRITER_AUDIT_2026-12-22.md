# Account Deletion: Cortex Writer Audit

**Date:** 2026-12-22  
**Branch:** integration/account-erasure-clean-main  
**Status:** evidence addendum; not a deployment approval

## Confirmed learner_brain_events writers

The live deployment registry reports two active Edge Functions writing the 705-row table:

1. **native-learn-memory (ACTIVE, version 2).** Authenticates through the Supabase user context, resolves the caller's allowed subject, and uses a service-role client to insert a row with the verified user ID. POST events are lesson-open, check-in, section-view and reading-time. The function also reads this table to construct private learner context. It checks event IDs before insert; the live partial unique index on (user_id, metadata->>'eventId') is the concurrency-safe duplicate guard.
2. **native-past-paper-activity (ACTIVE, version 1).** Validates the bearer token with Supabase Auth, derives the user ID from the verified user, validates the paper against the shared catalogue and syllabus, then uses a service-role client to insert a past_paper_completed event. Metadata includes paper and syllabus IDs, board, level, session, year, paper number, variant, duration and unmarked-score status. This event does not store a marked score.

Both paths use service-role clients. RLS denial for authenticated INSERT is therefore not sufficient to fence them.

## Production fence gap confirmed

The draft migration declares BEFORE INSERT/UPDATE/DELETE account_deletion_write_barrier triggers for learner_brain_events and cortex_generation_jobs. Its generic trigger is designed to cover service-role writes by taking the per-owner advisory lock and rejecting writes for frozen accounts.

A fresh read-only production catalog check found:
- No non-internal triggers on learner_brain_events or cortex_generation_jobs.
- public.account_deletion_lifecycle does not exist.
- account_deletion_private.cleanup_permits does not exist.

Therefore the branch barrier is not installed in production. The two active Edge Function writers are not protected by that proposed lifecycle design in the current deployment.

## Cortex generation queue

The live function definitions identify three service-role routines:
- claim_cortex_generation_job
- checkpoint_cortex_generation
- reconcile_cortex_generation_job

The queue has 168 rows. The checkpoint path can insert or update learn_lessons. Freeze must serialize with claim, checkpoint and reconciliation, and cleanup must drain or invalidate active leases before deleting job and lesson state. Deleting a job row alone is not enough if a lease can still recreate a lesson.

## Required integration tests

1. With disposable A and B accounts, verify both native memory and past-paper activity writes work for active A and B.
2. Freeze A and prove both service-role Edge Function writes are rejected while B remains writable.
3. Race freeze against each Edge Function write and verify the shared advisory lock prevents any post-freeze write.
4. Race freeze against generation claim, checkpoint and reconciliation. A stale lease must not recreate learn_lessons; B's job and lesson must remain intact.
5. Verify duplicate event IDs remain idempotent and frozen responses are terminal rather than endlessly retried.
6. Under the transaction-bound DELETE permit, delete only A's event/job rows and preserve B's events/jobs/lessons plus shared paper and syllabus catalogue.

## Boundaries

The source review confirms writer identity and owner derivation. It does not complete the remaining 14-table disposition review or the full external processor inventory. No production function, trigger, migration, row, Auth user or Storage object was changed. The deletion worker remains manual-review-only and returns deletion_executed=false.
