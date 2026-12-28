# Exam Attempt Sync: Concurrency Contract

Status: client implementation and SQL migration are committed on PR #757. Database application/execution and full end-to-end validation remain release gates.

## Problem

An Exam Sim attempt is an account-owned mutable document. Local IndexedDB is the source of truth while a learner is offline. Multiple devices may edit the same attempt from different snapshots.

A per-device or per-record counter is not a cloud concurrency authority. In particular, a stale device can accumulate many local edits while offline and submit a numerically higher local counter than the current cloud copy. A server rule that accepts any larger client revision can therefore overwrite newer cloud work with stale-base content.

## Required protocol

Use a server-owned monotonically increasing revision and optimistic compare-and-swap.

Each local pending snapshot must carry:
- `baseServerRevision`: the exact server revision last observed by this device for this attempt. New attempts start at 0.
- `operationId`: a durable UUID for this snapshot operation, persisted before the network request and reused for every retry.
- `deviceId`: stable device identity for diagnostics only, not conflict ordering.
- `status` and the full validated attempt payload.

The server row stores:
- `server_revision`: monotonically increased only by the database, starting at 1.
- `exam_attempt_sync_operations`: durable operation ledger keyed by `(user_id, attempt_id, operation_id)`, retaining the accepted request identity and resulting server revision so retries remain idempotent even after later operations.
- `last_device_id`, `status`, `payload`, and `updated_at`.

### Atomic RPC behavior

Within one transaction, scoped by `auth.uid()` and `(user_id, attempt_id)`:

1. Serialize each `(user_id, attempt_id)` transaction, including first insert, with a transaction-scoped advisory lock.
2. If the operation ledger contains the operation ID and the request fields match exactly, return `already-applied` with the original accepted server revision. Do not write again.
3. Reusing an operation ID with a different base, status, or payload is rejected as an idempotency-key mismatch.
4. For a missing row, accept only when `baseServerRevision = 0`; insert at server revision 1.
5. For an existing row, accept only when `baseServerRevision = server_revision`; update the payload and increment `server_revision` by exactly one.
6. A stale or future base revision returns `conflict` with the authoritative server revision and cloud snapshot. It never overwrites the row.
7. A submitted attempt is terminal. No active snapshot may replace a submitted row, even when the base revision matches.
8. Accepted operations are recorded in a durable ledger, so retries remain idempotent after later snapshots have been accepted.

The compare-and-swap must be enforced in SQL, not implemented as a client-side read followed by a separate write. RLS and authenticated-only RPC execution remain mandatory.

## Client behavior

- Save the attempt and its pending operation atomically in IndexedDB before sending.
- Reuse the exact operation ID and base server revision on retries.
- On acceptance, persist the returned server revision as the new base revision, but only acknowledge the exact operation/snapshot that was sent. A newer local edit made during the request remains pending.
- On conflict, preserve the local snapshot and pending operation. Store the cloud snapshot separately and present an explicit recovery choice. Never silently replace either copy.
- On account switching, never send, restore, or display another account's attempt. The web bridge subscribes to auth changes and cancels the current queue loop; the queue rechecks the active session before each item, after the marking response, and before removing the durable queue entry. Clear or isolate account-scoped sync state only after local ownership checks.
- Cloud restore may fill a missing local slot, but must never overwrite existing local work.

## Required acceptance tests

1. Two devices start from revision 4. Device A commits revision 5. Device B submits against base 4 and receives conflict; A's data remains cloud-authoritative.
2. Device B has a very high local edit counter but a stale base revision. It still receives conflict.
3. Retrying the same operation ID after a successful write returns `already-applied` and does not increment the server revision.
4. Reusing an operation ID with a different payload is rejected as an idempotency-key mismatch.
5. A submitted attempt cannot be changed back to active.
6. A newer local edit created while an earlier request is in flight is not marked synced by the earlier response.
7. An account switch cannot sync or restore the previous account's attempt.
8. Conflict recovery preserves both the local and cloud snapshots until the learner chooses an action.

## Release gate

Do not enable production sync until the authenticated route, IndexedDB operation persistence, exact-operation acknowledgement, conflict recovery UI, and the tests above agree on this contract. Validate the migration and RPC against a disposable/preview database first. The migration is committed but has not been applied to any database.

## Implemented client path (2026-12-28)

- `LocalExamAttempt.sync` stores the last server revision and a durable UUID operation ID/base revision with the IndexedDB attempt snapshot. New attempts receive revision-zero operations; legacy attempts are enrolled during reconnect.
- `POST /api/exam-attempt-sync` verifies the Supabase bearer token, validates owner/attempt/status identity and request size, then calls `sync_exam_attempt_cas` using a user-scoped publishable/anon client. The route never uses a service-role key.
- `GET /api/exam-attempt-sync` calls `get_my_exam_attempts` for account-scoped cloud restore. It only fills missing local slots; existing local work is never replaced during hydration.
- Accepted/already-applied responses advance the server revision. The client acknowledges only the operation sent. If a newer local edit exists while the request is in flight, it stays pending with a fresh operation ID rebased onto the accepted server revision.
- Conflicts store the cloud snapshot beside the local attempt and surface an explicit recovery prompt. The learner can restore the cloud copy or keep local work when the cloud attempt is still active. A submitted cloud attempt is terminal and cannot be overwritten by an active local copy.
- Account checks run before restore and before/after each sync request. The existing exam bridge runs sync on reconnect and its periodic retry loop.
- Full cloud-list restoration is throttled to once every five minutes per account in the active page session to avoid repeatedly downloading every saved paper on the 30-second retry loop. Pending local snapshots still retry on the normal sync cadence.
- The CAS migration now revokes direct authenticated table writes. The write RPC is `SECURITY DEFINER` with an explicit `auth.uid()` ownership guard; clients can only read their own main snapshot table through RLS. The operation ledger is not directly exposed.
- Focused client tests cover revision-zero operation creation, accepted revision acknowledgement, conflict preservation, and cancellation before restore. SQL regression tests also assert that direct table writes are denied.

## Current local-write safeguard

The web local attempt writer now uses the IndexedDB store's atomic payload-merge transaction. It rejects an explicitly mismatched account owner and treats an already-submitted attempt as immutable, including duplicate submitted writes. Regression tests cover both behaviors.

The local terminal-state safeguard is now paired with the client CAS adapter described above. Cross-device sync is still not production-enabled: the migration has not been applied or exercised against a disposable database, and two-device end-to-end validation remains outstanding.


## Remaining verification gates (2026-12-28)

- The connected `shadecode-student` Supabase project is active, but its migration history currently does not contain `20261228020000_exam_attempt_server_revision_cas`. The migration is not applied. No production schema changes were made.
- There is no disposable Supabase branch available in the connected project. Do not apply the migration to production as a substitute for a preview database test.
- Run the SQL regression file against a disposable database after applying the migration, then run Supabase security/performance advisors.
- Run the web integration path with two authenticated test accounts/devices: first insert, idempotent retry, stale-base conflict, explicit local/cloud recovery, account switch during request, and submitted terminal-state behavior.
- Native Android and Windows clients are not yet wired to this API. The endpoint contract is shared and ready for their adapters, but cross-platform sync is not complete.
- Deletion is deliberately not part of this CAS protocol yet. The existing `deleteExamAttempt` path is a local tombstone only; it does not delete the cloud row. Do not describe cross-device deletion as supported until a server tombstone operation and restore suppression are implemented and tested.
