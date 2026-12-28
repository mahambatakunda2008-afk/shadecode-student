# Exam Attempt CAS: Safe “Keep Cloud” Resolution Design

**Status:** Android Room v13 archive schema, transactional Keep-cloud DAO, coordinator validation, UI choice and instrumentation test are implemented in code. CI/emulator verification is pending. Windows parity remains a design requirement.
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

Windows currently persists a single attempt record as an atomic file replacement. It also retains the active local attempt and conflict snapshots, and exposes Keep local only.

Do not implement Keep cloud as two unrelated file writes (archive first, active replacement second, or vice versa). A process crash between those writes could leave the learner with an ambiguous state.

Before enabling Keep cloud on Windows, evolve the persisted record format to hold the active attempt and its displaced-local archive entries in one versioned envelope, written through the existing atomic replacement mechanism. If backward compatibility requires a sidecar journal, the journal must have explicit recovery semantics and crash-injection tests before it is used.

The Windows implementation must validate the cloud payload with the same rules as Android and preserve the original local attempt bytes/fields in the archive.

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
2. Refactor the Windows attempt record into a backward-compatible atomic envelope and add crash/restart tests.
3. Add Windows Keep-cloud coordinator/UI parity.
4. Add archive listing and explicit local-copy recovery surfaces on both platforms.
5. Run the full Android, Windows, offline, and general CI suites.
6. Keep server migration/deployment and physical two-device acceptance as separate gates.

## Explicit non-goals for this checkpoint

- No production database migration.
- No backend RPC or server schema changes.
- No automatic conflict resolution.
- No destructive overwrite of local answers.
- No claim of physical-device acceptance.
- No PR merge, release, Store submission, or deployment.
