# Exam Attempt CAS: Safe “Keep Cloud” Resolution Design

**Status:** Android Room v13 archive schema, transactional Keep-cloud DAO, coordinator validation, UI choice and instrumentation regression tests are implemented. Windows now has an atomic active-record + archive implementation, coordinator validation, UI choice and store regression tests. Current-head CI/emulator verification is pending. User-facing archive recovery screens remain open.
**Date:** 2026-12-28
**Scope:** Android Room and Windows desktop file-store parity for exam-attempt compare-and-swap (CAS) conflicts.

## Why this design is needed

The current clients deliberately retain the learner's local active attempt and the cloud conflict snapshot. They offer an explicit **Keep local** action, which rebases the local payload against the observed cloud revision. They do not yet offer **Keep cloud**.

A naive Keep cloud implementation that replaces the active local attempt would destroy answers that may exist only on that device. The local attempt must first become a durable, recoverable archive. Only then may the cloud snapshot become the active working copy.

This is a data-loss prevention requirement, not merely a UI feature.

## Required user-visible behavior

When a conflict is detected:

- Keep local remains available and behaves as it does today.
- Keep cloud is available only when a complete, valid cloud snapshot is present.
- Choosing Keep cloud clearly warns that the cloud copy becomes active on this device and the displaced local copy is retained in a recoverable archive.
- The action must never silently discard either copy.
- If validation or persistence fails, the current local attempt and conflict state remain unchanged and the user receives a retryable error.
- After success, the cloud attempt is active at the observed server revision; the displaced local snapshot is available from a recovery/history surface.

## Android implementation boundary

Android uses Room database version 13. The current active attempt is in `exam_attempts`; conflict metadata is in `exam_attempt_sync_state`. The existing `restoreIfAbsent` method is intentionally non-destructive and must not be weakened.

The Android implementation adds the `exam_attempt_conflict_archive` table with:

- A stable archive identifier (UUID primary key).
- Learner/account ID and attempt ID.
- The complete displaced local attempt payload, not only the small conflict metadata JSON.
- The observed cloud server revision.
- Archive timestamp and resolution reason.

The Keep cloud operation must execute in one Room transaction:

1. Read the active local attempt and its sync-state row.
2. Confirm the row is still in conflict and that the selected cloud snapshot matches the recorded attempt ID and observed server revision.
3. Revalidate the complete cloud payload (learner identity, attempt ID/status, subject, paper/questions/answers JSON, submitted report requirements, and payload-size limit).
4. Insert the complete local attempt into the archive table. Do not use a replace operation that can overwrite an existing archive.
5. Replace the active attempt with the validated cloud attempt.
6. Set the sync-state server revision to the selected cloud revision and clear pending-operation and conflict fields.
7. Commit all changes together.

Any failed step must roll back the transaction. The archive should be immutable from the normal exam-editing path. A separate explicit restore action should be required to bring an archived local copy back into the active slot.

The database change includes Room migration 12→13 and a migration test proving existing active attempts, completed history, and CAS state survive unchanged. An instrumentation test also exercises stale-snapshot rejection and successful archive/activation/conflict clearing. These tests still require a passing emulator run.

## Windows implementation boundary

Windows stores each attempt as one encrypted (when the Windows credential protector is available), atomically replaced JSON record. The record now carries the active attempt and an optional list of displaced-local archive entries. Older records remain readable because the archive field is optional; writes preserve existing archive entries.

The Keep-cloud store operation holds the per-record mutex, verifies that the complete current local attempt still equals the snapshot captured by the coordinator, verifies the recorded cloud conflict JSON and server revision, then writes the cloud attempt plus the full local snapshot archive in one atomic record replacement. It does not use two independent file writes. If a learner edit arrives after the coordinator captured the local snapshot, the operation returns false without replacing the active attempt or adding an archive.

The Windows coordinator validates learner/attempt identity, status, paper/questions/answers JSON, submitted report requirements and payload size before calling the store. The conflict panel now exposes **Keep cloud version**. Store tests cover successful archive + cloud activation across store recreation and rejection of a stale local snapshot. These tests still require current-head Windows CI execution.

The current record format version remains compatible with prior records; `conflictArchives` is an additive optional field. A separate user-facing archive inspection and restore surface is still required.

## Cross-platform acceptance tests

### Android
- A valid conflict archives the full local attempt and activates the cloud snapshot in one transaction.
- The archive survives database close/reopen with all answer, timer, question-index, paper, and submission fields intact.
- A malformed, oversized, wrong-user, wrong-attempt, or invalid submitted cloud payload changes neither the active attempt nor conflict state.
- A simulated failure before transaction commit leaves the original local attempt and conflict state intact.
- Repeating the same user action cannot create duplicate archives or silently replace an existing archive.
- Room 12→13 migration preserves active attempt, completed history, and CAS state.

### Windows
- Keep cloud writes one atomic versioned record containing both the new active attempt and displaced local archive.
- The archive survives process restart and can be restored explicitly.
- Corrupt or invalid cloud payloads leave the original record unchanged.
- Crash/failure injection around serialization and replacement never leaves a half-resolved conflict.
- Existing record versions remain readable and are upgraded without losing attempts.

### Shared behavior
- Android and Windows produce equivalent active-attempt and archive outcomes for the same local/cloud fixtures.
- Keep local remains unchanged.
- No sync is attempted from a conflict until the learner explicitly resolves it.
- The selected cloud revision is the new CAS base; the next edit stages a fresh operation ID from that revision.

## Rollout order

1. Verify the Android archive migration and transactional Keep-cloud instrumentation tests on an emulator.
2. Verify the Windows backward-compatible atomic active+archive record, Keep-cloud coordinator/UI and restart/stale-write tests in CI.
3. Add archive inspection and explicit local-copy recovery surfaces on both platforms, with restore-as-copy safeguards.
4. Run the full Android, Windows, offline, and general CI suites on the final head.
5. Keep server migration/deployment and physical two-device acceptance as separate gates.

## Explicit non-goals for this checkpoint

- No production database migration.
- No backend RPC or server schema changes.
- No automatic conflict resolution.
- No destructive overwrite of local answers.
- No claim of physical-device acceptance.
- No PR merge, release, Store submission, or deployment.


## Cross-platform archived-attempt recovery checkpoint

Windows now exposes archived local snapshots and can recover one as a fresh local attempt ID while preserving the active cloud-backed attempt and original archive.

Android now has a version-14 Room migration that creates a separate `exam_attempt_recovery_copies` table. The Exam Simulation recovery panel lists conflict archives and lets the learner create a separately identified local copy. The recovery operation validates learner and source-attempt identity, requires the essential exam content, preserves the archived answers and exam state, and never overwrites the single active `exam_attempts` row or creates a cloud sync operation. After Keep-cloud conflict resolution, the screen refreshes its archive list immediately so the newly displaced local attempt is available without leaving and reopening Exam Simulation.

Each recovery copy can be reviewed before opening. Its expanded details show answered-question count, total questions, saved time, remaining time, and submitted/in-progress state. **Open copy** uses the existing Room `restoreIfAbsent` transaction: it succeeds only when the learner's active-attempt slot is empty. If an active cloud or local attempt exists, activation is refused and that attempt's answers remain untouched. The original recovery copy remains in the recovery table after activation. Opening it is local-only; no cloud write occurs until the learner explicitly requests sync. An instrumentation regression test checks that activation refuses to replace an active attempt and succeeds after the active slot is cleared.

Commits: `1dd5e4f` (Room v14 recovery-copy storage), `eb55424` (validated recovery coordinator), `d4e8e86` (Exam Simulation recovery panel), `5a4e591` (active-attempt preservation test), `695df5d` (migration test), `4b0e88d` (review details), `05d49da` (guarded activation coordinator), `a03768e` (open-copy UI), `dc493c6` (activation regression test). Current-head CI is pending; no test pass is claimed for these new Android changes.

## Windows archived-attempt recovery checkpoint

The Windows desktop client now exposes archived local snapshots in a recovered-exam-history section. A learner can recover an archive as a separate local attempt with a fresh UUID. The recovery path validates the archive against the signed-in learner and source attempt, resets cloud CAS metadata on the copy, and leaves both the active cloud-backed attempt and original archive unchanged. The UI selects the recovered copy and reloads its saved answers. A store regression test covers separate identity, answer preservation, clean sync/conflict metadata, archive retention, and rejection of an unknown archive ID.

Commits: `77cbc9b` (store recovery), `8265b4e` (recovery UI), `ff22cc5` (regression test), `a2fe863` (refresh archive list after conflict resolution). Current-head CI validation is pending; no pass is claimed for this recovery checkpoint. Android archive recovery UI remains open work.
