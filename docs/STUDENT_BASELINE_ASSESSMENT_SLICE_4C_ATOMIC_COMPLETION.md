# Student baseline assessment: Slice 4C atomic completion

Date: 2026-12-09

## Delivered

- Added `complete_learner_baseline_attempt(uuid)`, an authenticated atomic completion RPC.
- Completion locks the learner-owned attempt, is idempotent for already-completed attempts, and refuses abandoned or incomplete attempts.
- It requires a full set of saved responses and validates every stored item, answer selection, unique item ID, and exact verified curriculum topic mapping again at completion time.
- The server grades against the immutable answer key stored in the attempt. The client never submits an answer key or a score.
- The result includes the bounded overall snapshot score, question review, and per-topic counts/scores. It explicitly marks the result as a bounded baseline snapshot, not whole-subject mastery.
- The transaction projects one topic-level mastery observation per topic using the existing idempotent exam projection ledger, and writes canonical Cortex completion and per-question events before marking the attempt completed.
- Added `POST /api/learner/baseline/complete` to authenticate the learner and invoke the RPC.

## Still not ready for broad student use

- The new migrations are committed but not verified as applied to production.
- No local IndexedDB answer queue/reconnect replay has been integrated into the student UI.
- The optional onboarding entry point and assessment-taking UI are not yet connected.
- No successful CI, build, or deployment is confirmed.
- Production data must confirm the exact verified 9702 version and knowledge rows before enabling this pilot.

## Evidence rules

The snapshot can inform topic-level Cortex estimates only for the exact verified topic mappings carried by its items. Uncovered topics remain unobserved. The result is not a Cambridge grade prediction, a full syllabus diagnostic, or a definitive mastery label. Subsequent learning evidence should refine the estimate.

## Production database status (2026-12-09)

All three baseline migrations have now been applied to the active `shadecode-student` Supabase project. Live catalog checks confirm both tables, both RPCs, and RLS on both tables. Privilege checks confirm `anon` cannot call either RPC, `authenticated` can call the owner-checked RPCs, authenticated users cannot directly select attempt rows, and `service_role` can create attempts. This verifies schema installation and privilege shape, not end-to-end behavior for a real learner attempt.
