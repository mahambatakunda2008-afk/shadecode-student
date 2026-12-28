# Android Exam Attempt CAS Adapter

Date: 2026-12-28
Branch: `feat/windows-kmp-foundation`
Status: Android and Windows Keep-cloud conflict resolution are implemented in code with platform-native atomic archive paths and stale-local-write guards. Current-head Android instrumentation and Windows store-test verification are pending CI. User-facing archive recovery UI remains open.

## What changed

Android keeps its existing Room-backed active exam attempt and completed history. The Room database advances from version 11 to version 12 with a separate `exam_attempt_sync_state` table keyed by `accountId + attemptId`.

The new state row records:
- last server revision;
- the exact pending operation UUID and base revision;
- the immutable status and JSON payload for retry;
- separate local and cloud conflict snapshots.

A separate table avoids changing the existing one-active-attempt-per-account row or rewriting completed attempt history. Migration 11 -> 12 creates only the new metadata table and index; it does not rewrite or delete existing attempt data.

## Authenticated transport and orchestration

`NativeApi.loadMyExamAttemptSnapshots` calls the `get_my_exam_attempts` Supabase RPC using the signed-in learner's access token.

`NativeApi.syncExamAttemptCas` calls `sync_exam_attempt_cas` with the learner token and validates:
- account identity in the payload;
- attempt ID and status consistency;
- non-negative base revision;
- UUID operation identity;
- device ID length;
- a maximum 900 KB payload.

No service-role key or Next.js/Vercel endpoint is used by the native client.

Room advances from version 12 to version 13 with `exam_attempt_conflict_archive`. The archive stores the full displaced local attempt payload, cloud revision, timestamp and resolution reason. A dedicated DAO performs archive insertion, cloud activation and CAS conflict clearing in one Room transaction, conditional on the exact conflict snapshots and revision still matching.

The Android Exam Simulation screen is wired to `NativeExamAttemptCasCoordinator`:
- recovering a local attempt can trigger a sync;
- a manual **Sync attempt** action is available;
- Android's default-network callback retries the durable pending operation when connectivity returns;
- sync is serialized per learner/attempt in-process;
- cloud-only attempts appear in an explicit restore flow;
- restore validates learner, attempt, status, paper/questions and payload size, then uses an atomic `restoreIfAbsent` guard so an existing local attempt is never overwritten;
- a conflict preserves local and cloud snapshots separately;
- the learner can explicitly keep the local version, which creates a fresh operation ID at the observed cloud revision and retries;
- the learner can explicitly keep the cloud version; Android validates the stored cloud snapshot, archives the full active local attempt, activates the cloud snapshot and clears conflict metadata transactionally. The screen reloads the active attempt after success.

Connectivity callbacks and manual sync are best-effort triggers. They do not guarantee execution while Android has killed the app; durable pending operations remain in Room for the next app open.

## Durable operation semantics

`NativeExamAttemptSyncStore.stage` persists the request before network I/O. If a request is already pending, it returns the exact same operation ID, base revision and payload. This is necessary because a retry must be the same logical operation for server idempotency.

Acknowledgement is conditional on the exact operation UUID. If a later operation replaced it, an old response cannot clear the newer pending request.

If the learner edits while a request is in flight, the coordinator acknowledges the earlier immutable snapshot and performs one bounded follow-up pass for the newer local snapshot.

Conflicts retain local and cloud snapshots separately. The explicit keep-local method creates a fresh operation ID at the observed server revision. A submitted server attempt remains terminal because the server CAS RPC rejects updates to submitted rows. Cloud restore of a submitted attempt requires its final report.

## Current-head validation boundary

Previous verified baseline on commit `3784393e2a365339b8df8989216c79b13b770c99`:
- Android project validation and unit tests passed.
- Android instrumentation test sources compiled.
- Debug APK built, installed and launched successfully on the hosted Android emulator.
- Signed release APK and Play Store AAB built; signature and package-metadata checks passed.
- Release APK, AAB and checksum artifacts uploaded.

The new current-head test adds a 12→13 archive migration check and a transactional Keep-cloud test covering stale-snapshot rejection, local-answer archival, cloud activation and conflict-state clearing. These tests must pass in the Android emulator instrumentation workflow before this work is considered verified. Hosted emulator smoke launch alone is not equivalent to executing them or physical-device acceptance.

## Remaining gaps

- **Current-head verification is pending.** The latest Android transaction guard, Windows atomic active+archive record, coordinator/UI and regression tests must pass the Android instrumentation and Windows Native Foundation workflows before being treated as verified.
- **Android recovery is a preserved local copy, not yet a live exam restore.** The version-14 Room table and Exam Simulation panel can create/list a fresh-ID recovery copy without touching the active cloud attempt. The current single-active-attempt exam engine does not yet open that copy as a live attempt; a multi-attempt selection/activation flow remains open. Windows has a separate recovered-attempt UI.
- Windows archive storage is an additive optional field in the existing record format. A crash/restart regression test covers persistence after a successful Keep-cloud operation; broader failure-injection around atomic replacement remains desirable.
- The coordinator targets the one active `exam_attempts` Room row. It does not synchronise the completed history table as a separate archive feed.
- The cloud restore picker currently loads the RPC's first page (maximum 100 rows); pagination is not exposed by the server contract.
- Physical two-device sync/conflict/restore acceptance remains required against a test Supabase environment.

## Server dependency and safety

The native adapter calls `get_my_exam_attempts()` and `sync_exam_attempt_cas()`. Their SQL migration is tracked separately in PR #757 (`feat/offline-integration-inventory`). Until that migration is reviewed, merged and applied to the intended Supabase environment, the native sync RPCs will not be available there. No production migration was applied as part of this work.

The native client uses the signed-in learner's access token and the public anon key. It does not use a service-role key, a Next.js API route, or a Vercel endpoint.
