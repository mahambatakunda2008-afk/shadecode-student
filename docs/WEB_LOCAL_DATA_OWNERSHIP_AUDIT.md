# Web local-data ownership audit

**Scope:** `feat/web-owner-scoped-erasure-primitives`  
**Purpose:** Record which browser-local data classes have an exact account owner, which are covered by the account-erasure coordinator, and which legacy records must remain untouched until ownership can be established.

This is an implementation audit, not a claim that every browser-managed copy or every server-side personal-data source has been inventoried.

## Ownership and cleanup status

| Data class | Ownership model | Erasure treatment | Status |
|---|---|---|---|
| Local-first records, operations and conflicts | Exact `userId` columns and owner indexes | `localFirstDB.clearUser(userId)` | Owner-scoped |
| Offline lessons, notes, quizzes, progress, tasks and subjects | Exact owner indexes | `offlineStorage.clearUser(userId)` | Owner-scoped |
| Durable mutation queue | Exact `ownerId` and owner index | `mutationQueue.clearOwner(userId)`; queue writes pause behind the erasure barrier | Owner-scoped |
| Cortex Verify v2 attempts | Exact `ownerId` and owner index | `cortexQueue.clearAll(userId)` | Owner-scoped |
| Learner baseline attempts and pending responses | Exact `ownerId` indexes in both IndexedDB stores | `baselineLocalStore.clearOwner(userId)` clears both stores in one transaction; normal writes use the shared account write barrier | Owner-scoped |
| Cortex Verify captures/artifacts | Exact `userId` index | `clearVerifyArtifacts(userId)`; save/delete operations use the shared write barrier | Owner-scoped |
| Imported marking resources | Exact `ownerId` index | `clearImportedMarkingResources(userId)`; save/delete operations use the shared write barrier | Owner-scoped |
| Marking-resource review drafts | Exact `ownerId` index | `clearMarkingResourceReviewDrafts(userId)`; draft writes use the shared write barrier | Owner-scoped |
| Cortex Verify result cache | Exact `userId` index | `clearCachedVerifyResults(userId)`; cache mutations use the shared write barrier | Owner-scoped |
| Cortex AI browser runtime cache | Exact request scope includes request type and `userId` | `clearCortexRuntimeCacheForOwner(userId)` removes only the two verified request-type prefixes; browser writes use the shared account write barrier and reads are blocked while erasure is pending | Owner-scoped browser cache |
| Cortex Verify learner model | Account-specific localStorage key: `shadecode:cortex:verify-learner-model:v1:<encoded-userId>` | `clearVerifyLearnerModel(userId)`; reads/writes are blocked while erasure is pending | Owner-scoped |
| Cortex Verify learning-event outbox | Account-specific key: `shadecode:cortex:verify-learning-outbox:v1:<userId>` | Enqueue and acknowledged flush use the account write barrier; exact-owner cleanup removes the key under the erasure marker | Owner-scoped |
| Legacy Cortex event queue | Shared key `shadecode:cortex:event-queue`; each event carries `userId` | Enqueue and acknowledgement use the per-owner lifecycle lock followed by a shared queue-wide Web Lock; mutations fail closed when Web Locks are unavailable. Reads hide events while that owner is erasing; cleanup takes the same shared lock and removes only exact-owner events, failing closed on malformed/unowned records | Owner-tagged shared queue |
| Exam workspace recovery cache | Account-specific key: `shadecode-exam-workspace:<userId>` | Exact key removed and verified by local erasure coordinator | Owner-scoped |
| Original exam paper blobs | Exact `userId` field and owner index | `clearExamPaperBlobs(userId)`; save/delete operations use the shared write barrier | Owner-scoped |
| StudySpace work objects and sessions | New records carry `ownerId`; both stores have owner indexes | Owner-aware reads/writes/deletes; `clearStudySpaceOwner(userId)` clears both stores in one transaction. Exam, lesson-evidence, project-worker, adaptive-recommendation and submission call sites now pass the authenticated owner ID | New records owner-scoped; legacy ownerless records preserved |
| ShadeNet saved research memory | New records carry `ownerId`; research store has owner index and composite `<ownerId>:<resourceHash>` keys | Owner-aware save/read/list/delete/use; `clearResearchOwner(userId)` clears only the owner saved research | New records owner-scoped; legacy ownerless research preserved |
| ShadeNet shared resource cache | Content-hash keyed public/reference resources; no account ownership | Retained during account erasure because it is shared content cache, not learner research memory | Shared, not account-owned |
| Offline papers | Exact owner argument and barrier-protected writes | Owner-scoped paper cleanup | Owner-scoped |
| Dashboard read cache | Account ID embedded in each cache key: `shadecode:dashboard-cache:v1:<userId>:<slice>` | `clearDashboardCache(userId)` removes only exact-prefix keys | Owner-scoped |
| Discovery home and activity caches | Account ID embedded in `shadecode:discovery:home:v3:<userId>` and `shadecode:discovery:activity:v4:<userId>:<activityId>` | Home-cache writes use the account barrier; activity-cache writes and reads are guarded; online progress upserts and offline progress enqueue use the account write barrier; learning-event cleanup removes the exact home key and activity prefix | Owner-scoped |
| Lesson activity outbox | Account ID and lesson ID embedded in `shadecode:lesson-activity:v1:<userId>:<lessonId>` | Enqueue and acknowledged flush hold the account write barrier; exact-owner cleanup removes only that account prefix | Owner-scoped |
| Project Studio local projects | `ownerId` field and IndexedDB owner indexes | Exact-owner cleanup in both Project Studio stores | Owner-scoped |
| Project recovery snapshots | `ownerId` field and owner index | Exact-owner cleanup | Owner-scoped |
| Generic local project records | Optional `ownerId`; new writes use exact owner | Exact-owner cleanup; legacy ownerless rows preserved | Forward migration |
| Project Studio localStorage cache | Account-specific v2 key | Exact account key removed | Owner-scoped |
| Service-worker private caches, including downloaded lesson assets | Shared cache buckets, not per-row account indexed | Explicit service-worker clear handshake deletes page, RSC, lesson-page and lesson-asset caches; immutable static shell retained | Cleanup acknowledged or reported unresolved |

## Legacy data that is deliberately preserved

The following formats do not carry a trustworthy account owner. They must not be assigned to the next signed-in account, bulk-cleared as if they belonged to the current account, or silently imported:

- Legacy Project Studio localStorage key `shadecode-project-studio-v1`.
- Ownerless rows in older Project Studio IndexedDB stores.
- Recovery snapshots without `ownerId`.
- Generic local project records without `ownerId`.
- Cortex Verify v1 attempts.
- Legacy unscoped Cortex learner-memory key. The separate Verify learner model is account-keyed and included in cleanup.
- Cortex learner-memory v2 migration and cleanup remain a separate dependency in PR #722; this branch still uses the legacy v1 producer and deliberately does not report a v2 cleanup as complete.
- Any ownerless legacy mutation queue entries.
- Browser-managed backups outside the application's verified ownership boundary.
- Legacy ownerless StudySpace work objects and sessions remain preserved; new records are owner-scoped.
- Legacy ownerless ShadeNet research-memory records remain preserved; new records are owner-scoped. The shared content-hash resource cache remains because it is not a learner saved-research record.
- Cortex event queue: `shadecode:cortex:event-queue` is a shared key containing events with `userId`. Enqueue and acknowledgement acquire the exact-owner lifecycle lock followed by the shared queue-wide lock. Cleanup acquires that same shared lock while the coordinator holds the owner's erasure barrier, preventing another account's concurrent enqueue from being overwritten. All shared mutations require the browser Web Locks API; unsupported browsers fail closed rather than attempting an unsafe localStorage fallback. Reads hide the exact owner's events while erasure is pending, and cleanup removes only exact-owner events under the durable marker. Malformed or unowned records cause cleanup to fail closed and remain preserved.

A separate review-and-import flow is required before any ownerless project or learning data can be attached to an account.

## Service-worker cache boundary

The service worker's `CLEAR_ACCOUNT_DATA` handler explicitly deletes `shadecode-pages-v10`, `shadecode-rsc-keyed-v10`, `shadecode-lesson-pages-v1` and `shadecode-lesson-assets-v1`. It retains `shadecode-static-v9` so the application shell remains available. The service-worker test exercises this distinction and expects only the static cache to survive. Ordinary sign-out intentionally has a different policy and retains downloaded lesson assets; account erasure does not.

## Newly confirmed legacy queue boundary

`src/lib/offline/syncQueue.ts` stores mutations under the single global localStorage key `shadecode:offline:mutations:v1`. Its `LocalMutation` shape contains an ID, entity, operation, payload and timestamp, but no owner ID. Its read, enqueue and acknowledge functions therefore cannot safely filter records by account.

**Decision:** do not add this queue to account-erasure deletion and do not infer ownership from the currently authenticated session. A focused source review has not yet established any production call site for its three exports, but the repository-wide call-site trace is not complete. Before changing it, finish tracing producers, consumers, dynamic imports and indirect re-exports. If it is still active, migrate new writes to an explicit owner-bearing format and provide a deliberate disposition for old ownerless entries. If it is retired, document that with complete call-site evidence before removing it in a separate change.

The primary durable sync path in `src/lib/offline/mutationQueue.ts` is a different queue and already carries exact `ownerId` ownership. Do not confuse the two stores.

## Remaining audit work

1. Complete a repository-wide call-site trace for the legacy `syncQueue.ts` exports, including dynamic imports and indirect re-exports.
2. Confirm exact-owner browser Cortex runtime cache cleanup in CI; server-process memory remains outside browser-local erasure.
3. Finish the broader producer/consumer trace for legacy queue exports, including indirect re-exports and dynamic imports; the known Cortex event-queue write, acknowledgement, read, and cleanup paths are now owner-barrier protected.
4. ShadeNet's IndexedDB collision is now addressed on this branch by schema version 4. Content resources and binary downloads use separate stores with their correct key paths. The upgrade copies legacy records by shape into the appropriate new store and leaves the original ambiguous `resources` store intact. The migration still needs CI/runtime verification against both historical schema shapes.
5. Verify the owner-aware StudySpace and ShadeNet call-site changes with the next CI run; source-level API alignment is implemented, but no passing build has yet confirmed it.
6. Keep server-side deletion, storage-object ownership, browser backups and any external provider data as separate inventory tracks. This browser-local audit does not certify those systems.

## Safety rule

When ownership is ambiguous, preserve the record and report the unresolved boundary. A safe incomplete erasure report is preferable to deleting another learner's data.


## Cortex queue/cache call-site trace update (2026-12-22)

- The legacy Cortex event queue is written through `enqueueCortexEvent`, exposed by `emitCortexEvent` in `src/lib/cortex/events/emit.ts`. Its shared `shadecode:cortex:event-queue` localStorage mutation is serialized through the exact owner's account write barrier. The returned promise settles after the write attempt; storage/lock failures are contained so event emission does not break the primary caller.
- The separate Intelligence learning-event outbox uses `shadecode:cortex:event-queue:v2` and `shadecode:discovery:progress-queue:v2`. New entries carry exact `ownerId`/`userId`; enqueue, flush and cleanup serialize through a shared queue Web Lock, while each account operation also holds its own lifecycle lock. The Discovery activity writer now uses the shared owner-aware enqueue helper, and the Discovery home screen uses the shared flusher rather than directly rewriting the queue. Queue parsing and writes fail closed rather than replacing malformed or unrecognized queue contents.
- Discovery home cache `shadecode:discovery:home:v3:<userId>` now uses the account write barrier, blocks reads while erasure is pending, and is removed with verification by the local erasure coordinator.
- Lesson activity events are stored under an exact account-and-lesson key. Enqueue and delivery now hold the account lock, queue parsing fails closed, and the coordinator removes only keys with the exact account prefix.
- Cortex Verify learning evidence uses an account-specific outbox key. Enqueue and replay now hold the account write lock; malformed records are preserved; the coordinator removes only the exact owner key.
- The older Cortex event queue remains a shared localStorage object, but each event has an explicit `userId`. Enqueue and acknowledgement now coordinate with both the owner lock and a shared queue-wide lock, pending erasure hides that account's events, and cleanup removes only exact-owner entries under the shared lock. If the shared object contains an unowned or malformed entry, cleanup fails closed and reports the failure rather than guessing.
- The runtime cache producer/consumer trace identified `src/lib/cortex/runtime/ai-gateway.ts` as the browser cache consumer. Both supported request types construct scopes containing the exact `userId`; the gateway now rejects blank or whitespace-padded IDs. Browser writes use the shared account write barrier, reads fail closed while erasure is pending, and `clearCortexRuntimeCacheForOwner` removes and verifies only the exact owner's known request-type prefixes. A test covers preservation of another user's keys.
- The runtime cache also has a server-process in-memory map. It is keyed by the same user-scoped cache key but cannot be reached by browser-local erasure; it is ephemeral process memory and remains outside this local coordinator.
- GitHub code-search requests for the event queue exports returned zero matches with `incomplete_results: true`. The repository tree confirms the event emitter and queue modules, but the available search result is insufficient to certify a complete producer/consumer trace, including indirect exports and dynamic imports.
- **Decision:** the browser runtime cache, newer Intelligence learning-event outboxes, and legacy Cortex event queue have exact-owner cleanup. The legacy queue's enqueue and acknowledgement operations are barrier-protected, reads hide the exact owner during pending erasure, and the coordinator clears only that owner's records. A complete repository-wide producer/consumer trace, including indirect exports and dynamic imports, remains unverified.
- The previous CI failure was one stale ShadeNet source-contract assertion that expected the owner index in `store.ts` after schema ownership moved to `database.ts`; the latest branch updates that assertion. The new Cortex runtime cache changes and ShadeNet v4 migration still require fresh CI verification.
## Encrypted cloud backup boundary

`src/lib/local-first/backup.ts` uploads a client-encrypted sync bundle to the Supabase Storage bucket `shadecode-backups` at the exact account path `<userId>/latest.scsync`. This object is not browser-local data and is not removed by `eraseAccountLocalData`. The account-deletion backend must inventory this bucket, verify the object path is constrained to the requested account, delete the object under its server-side deletion authorization, and record/verify the result before claiming complete account erasure. The browser coordinator deliberately does not attempt cloud object deletion.
## Cortex learner-memory branch integration

The `src/lib/cortex/localLearnerMemory.ts` implementation on this branch still uses the unscoped `shadecode:cortex:learner-memory:v1` key. PR #722 separately changes that module to an exact-owner `shadecode:cortex:learner-memory:v2:<userId>` key and exports an exact-owner clear helper, but PR #722 is not merged into this branch. The coordinator intentionally does not attempt to remove a v2 key that this branch's producer does not yet create, and its report keeps `cortexLearnerMemoryV2Cleared` false. After the migration is integrated, add and test the exact-owner v2 cleanup under the existing durable erasure barrier. Keep the v1 key untouched because its owner cannot be established. The account-deletion manifest on PR #721 has been corrected to record this branch difference.
