# Exam Attempt Sync: Concurrency Contract

Status: design gate for PR #688. This document is a required contract before any migration or cross-device sync release.

## Problem

An Exam Sim attempt is an account-owned mutable document. Local IndexedDB is the source of truth while a learner is offline. Multiple devices may edit the same attempt from different snapshots.

A per-device or per-record counter is not a cloud concurrency authority. In particular, a stale device can accumulate many local edits while offline and submit a numerically higher local counter than the current cloud copy. A server rule that accepts any larger client revision can therefore overwrite newer cloud work with stale-base content.

## Required protocol

Use a server-owned monotonically increasing revision and optimistic compare-and-swap.

Each local pending snapshot must carry:
- `baseServerRevision`: the exact server revision last observed by this device for this attempt. New attempts start at 0.
- `operationId`: a durable unique ID for this snapshot operation, persisted before the network request and reused for every retry.
- `deviceId`: stable device identity for diagnostics only, not conflict ordering.
- `status` and the full validated attempt payload.

The server row stores:
- `server_revision`: monotonically increased only by the database, starting at 1.
- `last_operation_id`: idempotency key for the most recently accepted operation.
- `last_device_id`, `status`, `payload`, and `updated_at`.

### Atomic RPC behavior

Within one transaction, scoped by `auth.uid()` and `(user_id, attempt_id)`:

1. If the supplied operation ID equals the row's last operation ID, return `already-applied` with the current server revision. Do not write again.
2. For a missing row, accept only when `baseServerRevision = 0`; insert at server revision 1.
3. For an existing row, accept only when `baseServerRevision = server_revision`; update the payload and increment `server_revision` by exactly one.
4. A stale or future base revision returns `conflict` with the authoritative server revision and cloud snapshot. It never overwrites the row.
5. A submitted attempt is terminal. No active snapshot may replace a submitted row, even when the base revision matches.
6. An accepted retry returns the same outcome when replayed with its operation ID.

The compare-and-swap must be enforced in SQL, not implemented as a client-side read followed by a separate write. RLS and authenticated-only RPC execution remain mandatory.

## Client behavior

- Save the attempt and its pending operation atomically in IndexedDB before sending.
- Reuse the exact operation ID and base server revision on retries.
- On acceptance, persist the returned server revision as the new base revision, but only acknowledge the exact operation/snapshot that was sent. A newer local edit made during the request remains pending.
- On conflict, preserve the local snapshot and pending operation. Store the cloud snapshot separately and present an explicit recovery choice. Never silently replace either copy.
- On account switching, never send, restore, or display another account's attempt. Clear or isolate account-scoped sync state only after local ownership checks.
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

Do not merge PR #688, apply its migration, or enable production sync until the SQL RPC, route validation, IndexedDB operation persistence, conflict UI, and the tests above agree on this contract. Validate the migration and RPC against a disposable/preview database first.