# Student baseline assessment: Slice 4D device-local checkpoints

Date: 2026-12-09

## Delivered

- Added `src/lib/learner/baseline/localStore.ts`.
- Uses a dedicated IndexedDB database and two stores: learner-owned attempt snapshots and pending answer operations.
- The owner ID is always supplied by the authenticated caller. The module does not derive identity from localStorage, cookies, or an offline identity hint.
- A response checkpoint and its replay operation are written in one IndexedDB transaction before any network request.
- Pending operations have stable UUIDs, are ordered by creation time, and can be replayed through the authenticated response endpoint.
- Successful operations are removed from the pending queue. Failed or offline operations remain stored.
- Server attempt snapshots are merged with still-pending local responses so a stale server read cannot erase an unsynced local answer.
- Local records are scoped by owner and attempt. A different signed-in owner cannot read another owner's local attempt through the module.

## Student integration

The local store is now wired into `/baseline`. The assessment component:
1. Uses the stable authenticated Supabase user ID and current access token from the app auth provider. Local identity is accepted only for device-local recovery, never for server requests.
2. Calls the attempt creation endpoint, then persists the public question snapshot with `saveAttempt`.
3. On every answer change, calls `checkpointResponse` first, updates the UI only after that promise resolves, and then attempts `flushPending` when online.
4. On reload, recovers the attempt locally first, then refreshes from the owner-scoped server endpoint and merges pending local operations.
5. Completes only after pending operations have synchronized; otherwise it keeps the attempt open and answers locally durable.

The UI must make the diagnostic optional and skippable. It must not block Learn or Verify.
