# Android Exam Attempt CAS Adapter

Date: 2026-12-28
Branch: `feat/windows-kmp-foundation`
Status: storage and authenticated transport primitives implemented; end-to-end sync orchestration and learner acceptance remain pending.

## What changed

Android keeps its existing Room-backed active exam attempt and history. The Room database advances from version 11 to version 12 with a separate `exam_attempt_sync_state` table keyed by `accountId + attemptId`.

The new state row records:
- last server revision;
- the exact pending operation UUID and base revision;
- the immutable status and JSON payload for retry;
- separate local and cloud conflict snapshots.

A separate table avoids changing the existing one-active-attempt-per-account row or rewriting completed attempt history. Migration 11 -> 12 creates only the new metadata table and index; it does not rewrite or delete existing attempt data.

## Authenticated transport

`NativeApi.loadMyExamAttemptSnapshots` calls the `get_my_exam_attempts` Supabase RPC using the signed-in learner's access token.

`NativeApi.syncExamAttemptCas` calls `sync_exam_attempt_cas` with the learner token and validates:
- account identity in the payload;
- attempt ID and status consistency;
- non-negative base revision;
- UUID operation identity;
- device ID length;
- a maximum 900 KB payload.

No service-role key or Next.js/Vercel endpoint is used by the native client.

## Durable operation semantics

`NativeExamAttemptSyncStore.stage` persists the request before network I/O. If a request is already pending, it returns the exact same operation ID, base revision and payload. This is necessary because a retry must be byte-for-byte the same logical operation for server idempotency.

Acknowledgement is conditional on the exact operation UUID. If a later operation replaced it, an old response cannot clear the newer pending request.

Conflicts retain local and cloud snapshots separately. The explicit local-rebase method creates a fresh operation ID at the observed server revision. A submitted server attempt remains terminal because the server CAS RPC rejects updates to submitted rows.

## Deliberate boundaries

This commit provides the Room state model, migration, authenticated RPC transport and durable staging primitives. It does not yet connect every exam lifecycle event to a background/reconnect sync coordinator, render the conflict-resolution UI, or restore cloud attempts into the local active slot. Those steps must be wired without overwriting newer local work or silently replacing a submitted attempt.

The migration has not been applied to production. Native CI compilation and unit tests must pass before this adapter is considered integrated. Physical two-device validation remains required.
