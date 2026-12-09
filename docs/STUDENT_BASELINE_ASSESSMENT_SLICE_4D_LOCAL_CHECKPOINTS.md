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

## Remaining integration

This is a storage and replay module, not yet wired into a visible assessment-taking component. The next client slice must:
1. Obtain the stable authenticated Supabase user ID and current access token from the existing app auth provider.
2. Call the attempt creation endpoint, then persist the public question snapshot with `saveAttempt`.
3. On every answer change, call `checkpointResponse` first, update the UI only after that promise resolves, and then attempt `flushPending` when online.
4. On reload, recover the attempt locally first, then refresh from the owner-scoped server endpoint and merge pending local operations.
5. Complete only after pending operations have synchronized; otherwise keep the attempt open and answers locally durable.

The UI must make the diagnostic optional and skippable. It must not block Learn or Verify.
