# Android Shared Learning Store Adapter

Date: 2026-12-21

## Implemented on `feat/windows-kmp-foundation`

The Android application now has an adapter implementing the shared Kotlin `LocalLearningStore` contract while retaining its existing Room database and per-learner database files.

### Code changes

- Added `AndroidLocalLearningStore`, bound at construction to one non-blank learner ID.
- Every contract read/write checks that the requested learner matches the adapter owner. The underlying Room database is also selected by the existing SHA-256-derived per-account filename.
- Cached lessons preserve their opaque content, subject ID, content version, and cache timestamp.
- Shared `CachedLesson` now includes a defaulted `subjectId` field for compatibility with existing constructors.
- Room schema advanced from version 10 to 11. Migration 10→11 adds cached-content metadata and progress section/revision/sync-pending columns without dropping existing rows.
- Progress writes are transactional and monotonic. Each write advances a local revision, preserves the last known section when no new section is supplied, and marks that exact snapshot pending.
- The progress table is the coalesced local snapshot: one latest row per learner/lesson. Acknowledgement clears pending state only when the uploaded revision still matches the current row.
- Adapter writes now enqueue the matching authenticated `lesson_progress` operation in the existing Room `pending_sync` outbox within the same Room transaction. The outbox is coalesced per learner/lesson, so a newer snapshot replaces older queued snapshots without creating a second sync system.
- The existing `NativeSyncWorker` now acknowledges the exact uploaded revision after the server accepts it. If a newer local revision was written while an older upload was in flight, the old acknowledgement cannot clear the newer pending state. WorkManager is scheduled after the transaction commits.
- The Android lesson reader now restores progress through `LocalLearningStore` and writes section progress through the shared adapter. Its previous direct progress-table/outbox write path has been removed. The reader captures the requested section before launching asynchronous persistence, preventing a quick navigation action from changing the section associated with an earlier save. Normal reader progress now exercises the shared contract and atomic sync bridge.
- Opaque plain-text cache content is wrapped in a normal reader block by the adapter. The native block parser retains its strict malformed-JSON behaviour.

### Added Android instrumentation coverage

`AndroidLocalLearningStoreTest` covers:
- Learner A cannot read or write through a store bound to learner B.
- Separate learner databases do not expose one another's progress.
- Progress cannot regress and section/revision metadata is retained.
- A stale acknowledgement cannot clear a newer pending revision.
- Repeated writes coalesce to one pending progress snapshot per lesson.
- Cached lesson content version and subject survive a round trip.
- A recreated adapter retains durable progress, and a missing learner identity fails closed.

## Integration boundary still open

The primary Android lesson reader is now migrated to the shared contract. This is **not yet a complete migration of every Android lesson workflow**: other lesson-related screens and background paths may still use their existing Room DAO/outbox calls. The next step is to inventory those remaining call sites, migrate them deliberately, and remove duplicate paths only after parity tests pass.

The Windows client remains the other implementation of the shared contract. No production database, server policy, cloud deployment, or learner data was changed.

## Verification status

- Source changes committed to the draft PR branch.
- Fresh Android, shared Kotlin, Windows, web CI and offline-navigation workflows were triggered for the resulting head.
- Previous-head Android app build and main CI passed for `1ec34d7`; the emulator instrumentation run failed during AndroidJUnit4 runner initialization, before the underlying exception was captured. The emulator workflow now uploads instrumentation reports on every outcome so a repeat failure is diagnosable.
- Windows native compilation, storage tests, desktop compilation, MSI/EXE packaging and MSIX construction passed on head `4e7e023`. Its install/launch/uninstall test still timed out after 15 minutes. The test script now emits a separate marker before and after each certificate export/trust operation to identify the blocking command in the next run; SignTool discovery was also changed to avoid a recursive SDK scan.
- Current validation is running against the newer branch head. Do not treat this milestone as release-ready until current-head checks pass, Room migration-from-v10 is verified on emulator, the remaining Android lesson call sites are migrated, and physical-device acceptance is complete.

## Commits

- Room schema v11 and migration: `300dc1a7a48a399737eb8eff99d862b1de4e6894`
- Shared cached-lesson subject metadata: `1f92650a5a1805af819bc9b7b6094557dbb854c9`
- Android shared local-learning adapter: `2ad273007c5fb96f910639adcdbdae8abaf79fd1`
- Android adapter instrumentation tests: `8f68300dd7f641a226329b4f2051a3614ea3484b`
- Test constructor correction: `6c272109a0c037e75e08aeca71fcd5b716461c04`
- Shared contract subject validation: `7e861a727ed1d82f23fdca92d468c40aad3c7807`
- Plain-text cache encoding without weakening parser validation: `dce83c02dc9b1e409ebac70eeae335972a153346`
- Regression preservation for malformed native lesson JSON: `fcd023192d8b2d0003bcb35aca8670c8efab1172`
- Plain-text cache rendering test: `3984115a1a06fdb7c3d1178533463f52d2ec32b9`
- Room v10 migration preservation test: `1c7b3959aa751d1159b95a77c426e74176f45bcf`

- Atomic adapter-to-outbox integration and exact-revision worker acknowledgement: `1deda82ff39b9c0edbd1fa5e07fb7149dd0f3130`, `7237f9ebd23ae05e617a70d5068fcdccabc823f2`, `4b0e40ef8ee7f220e8af7296f547feb0e4b89615`
- Coalesced lesson-progress outbox and acknowledgement regression coverage: `a176499a7cd5455fb58e1ffcddbb918048564ec3`, `2ec64ab99d8014353c7d5ad752ea72ab26b16c46`, `0630caf7d195ea61f656787b66368b1f248cb154`

- Atomic shared-adapter progress + existing outbox integration: `1deda82ff39b9c0edbd1fa5e07fb7149dd0f3130`, `7237f9ebd23ae05e617a70d5068fcdccabc823f2`, `4b0e40ef8ee7f220e8af7296f547feb0e4b89615`
- Per-lesson outbox coalescing and exact-revision acknowledgement tests: `a176499a7cd5455fb58e1ffcddbb918048564ec3`, `2ec64ab99d8014353c7d5ad752ea72ab26b16c46`, `0630caf7d195ea61f656787b66368b1f248cb154`
- Android instrumentation report retention: `d12805a668c5a7f49a7f268a9cd5d86fcf4be5ea`
- Windows MSIX lifecycle timeout and efficient SignTool lookup: `9a75fc85d13fb0e27cb80826ea101db22f2a0764`, `db9566f49c5e6e442b1d980b1f433a10ef950444`

- Android lesson-reader migration to the shared progress store: `605e5dae92cae25011ebfcc84659bc323e4d15a9`
- JUnit 4 test return-type correction: `bd31c909032fea088c4738460354e66db7ee43f3`
- Windows certificate trust-step diagnostics: `d9205c5e94a2b6b2ac44e7af3d31133619565a7c`


## Follow-up validation and fixes

- `f503eb257d3f20dea67122375a131690a38130a2`: capture the lesson section ID before asynchronous progress persistence so navigation cannot retarget an in-flight save.
- `9c60d0ad0b501294f60a22ff0dc00171bbfbba30`: replace the hosted-runner `Import-Certificate` trust step in the CI-only MSIX lifecycle test with direct .NET certificate-store operations after the import command stalled. This remains a CI test-path change, not a production signing or trust change.


## Lesson-cache write atomicity refinement

- Wrapped the shared adapter's lesson metadata read-and-replace in one Room transaction. A concurrent remote content refresh can no longer interleave between reading preserved metadata and writing the shared cache record.
- Added Android instrumentation coverage verifying that a shared cache refresh preserves native lesson description, difficulty and progress, updates content-version/cache timestamps, and leaves sibling lessons intact.
- Commits: `14aa2f1eaa8a38ca8bb75264d205e11da7cede38`, `eceb17a6a656e83b3d082a47c7159596bd60261c`.
- Fresh Android emulator and general CI validation for this change are pending. The new test has not yet been reported as passing.

## Exact acknowledgement and outbox retirement

- Tightened `acknowledgeProgressSync()` so clearing the local pending flag and deleting the matching durable `lesson_progress` outbox operation happen in the same Room transaction.
- The delete is keyed by learner, lesson, and exact revision-derived operation ID. A stale acknowledgement cannot remove a newer queued revision.
- Added regression assertions that a stale acknowledgement leaves the queue intact and an exact acknowledgement clears both the pending flag and matching queue row.
- Commits: `d0e40dc597912db003423cf84e48c1a94eaef432`, `11300b88c9efab2e4c6ba822d276d3f149c68c57`, `90de1144052ae3b7e3c69a716dec8546de0522f7`.
- The existing `NativeSyncWorker` now delegates successful lesson-progress acknowledgements to `AndroidLocalLearningStore`, so the normal upload path uses the same atomic contract instead of separately clearing the Room progress row and deleting the outbox record.
- Fresh Android instrumentation and CI validation are pending; this change is not yet reported as passing.
