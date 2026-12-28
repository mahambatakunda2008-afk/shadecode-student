# Android exam-attempt CAS coordinator (2026-12-28)

## What is now connected

The Android Exam Simulation screen uses the Room-backed attempt store and the authenticated Supabase CAS RPC adapter.

- On recovery of an existing local attempt, the screen attempts a CAS sync.
- A manual **Sync attempt** action is available.
- Android's default-network callback retries the durable pending operation when connectivity returns.
- The coordinator serializes sync per learner/attempt in-process.
- Each request is staged before network I/O. A retry reuses the same operation UUID, base revision and immutable payload.
- The server's accepted revision is acknowledged only against the exact operation UUID.
- If the learner edits while a request is in flight, the coordinator stages a fresh operation after acknowledging the earlier snapshot (bounded to two passes per invocation).
- A CAS conflict saves the latest local snapshot and the cloud conflict snapshot separately. No side is silently selected.
- The learner can explicitly keep the local version. That action rebases it onto the observed cloud revision with a new operation UUID and retries.
- Cloud-only attempts are shown in a restore picker. Restore requires an explicit learner action and an atomic Room restoreIfAbsent guard; an existing local attempt is never overwritten.
- Submitted cloud attempts require a final report during restore. The local rebase guard prevents reopening a submitted cloud attempt as active.

## Boundaries still open

- **Keep-cloud conflict resolution is not implemented in this increment.** Both snapshots remain durable; the current UI offers the explicit keep-local path only. A safe keep-cloud action needs a conflict-history retention decision so the displaced local answers remain recoverable.
- The coordinator currently targets the one active exam_attempts Room row. It does not yet synchronise the completed history table as a separate archive feed.
- The cloud restore picker currently loads the RPC's first page (maximum 100 rows); pagination is not yet exposed by the server contract.
- Connectivity callbacks and manual sync are best-effort triggers, not a promise of background execution while Android has killed the app. Durable pending operations remain in Room for the next app open.
- Physical two-device acceptance is still required.

## Server dependency and safety

The native adapter calls get_my_exam_attempts() and sync_exam_attempt_cas(). Their SQL migration is tracked separately in PR #757 (feat/offline-integration-inventory). Until that migration is reviewed, merged and applied to the intended Supabase environment, the native sync RPCs will not be available there. No production migration was applied as part of this Android work.

The native client uses the signed-in learner's access token and the public anon key. It does not use a service-role key, a Next.js API route, or a Vercel endpoint.

## Verification

Added Android instrumentation coverage for:
- Room 11-to-12 CAS-state table and index creation.
- Durable operation ID, base revision and payload persistence across database reopen.
- Atomic cloud restore refusal when a local active attempt already exists.

These tests are committed but must pass on the current PR head before this work is considered verified. A passing Room instrumentation test does not replace a real two-device conflict/restore test.