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

This is an adapter and persistence milestone, **not yet a complete migration of Android lesson workflows**. Existing Android lesson screens and the existing sync worker still use their current Room DAO/outbox paths. Before switching those call sites, the shared adapter must be connected to the existing authenticated sync acknowledgement path so that the durable `syncPending` flag and server upload lifecycle cannot diverge.

The Windows client remains the other implementation of the shared contract. No production database, server policy, cloud deployment, or learner data was changed.

## Verification status

- Source changes committed to the draft PR branch.
- Fresh Android, shared Kotlin, Windows, web CI and offline-navigation workflows were triggered for the resulting head.
- Instrumentation test execution, Room migration-from-v10 verification, emulator behaviour and physical-device acceptance remain pending until the fresh workflow results are reviewed.
- Do not treat this milestone as release-ready until those checks pass and the adapter is wired into the Android learning workflow.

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
