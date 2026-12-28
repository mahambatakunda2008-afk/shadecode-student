# Windows local exam-attempt persistence foundation

## Implemented

`DesktopExamAttemptStore` provides a Windows/JVM durable local snapshot store for the future native Exam Simulation workspace.

- Every snapshot is keyed by a SHA-256 digest of learner ID + attempt ID. User-supplied identifiers are never used as path fragments.
- The complete paper, question list, answers, timer state, start/deadline timestamps, current question index, status and optional final report are stored together.
- Writes use a temporary file followed by atomic replacement where the filesystem supports it.
- On Windows, snapshots are protected with the current Windows user's DPAPI before they reach disk. The application does not fall back to plaintext if DPAPI protection fails. Stored records use an opaque `.attempt` extension.
- A bounded process-wide mutex set coordinates reads/writes for the same record across store instances in this process.
- Local revisions increase on each accepted save.
- A submitted attempt is terminal: it cannot be changed back to active or deleted through the active-attempt store.
- Invalid JSON, inconsistent submitted/running state, negative counters/timestamps and snapshots above 900 KB are rejected.
- Listing is learner-scoped and skips corrupt/unreadable records rather than hiding healthy attempts.

## Verification added

`DesktopExamAttemptStoreTest` covers:
- recovery after store recreation;
- learner isolation;
- terminal submitted-state protection;
- deletion limited to unsubmitted attempts;
- validation of timer and JSON invariants;
- encrypted-at-rest behavior through an injected test protector.

## Security and scope boundaries

This is local persistence plus a learner-scoped recovery-snapshot inspection panel in the signed-in Windows workspace. The panel can list attempts and inspect saved questions/answers, but it is not yet a Windows Exam Simulation workflow: paper catalogue/download, countdown UI, editable answer workspace, submission/marking integration, cloud synchronisation, CAS conflict resolution and completed-history feed remain unimplemented.

On Windows, answer snapshots are encrypted at rest with user-scoped DPAPI. The same Windows account is required to decrypt them. DPAPI failures stop the write/read instead of silently falling back to plaintext. Credentials remain in the separate DPAPI credential vault and are never written by this store. A test-only reversible protector verifies that the persistence layer never writes readable answer text when protection is enabled; production uses Windows DPAPI.

The next vertical slice is to turn the recovery panel into the full Windows Exam Simulation workflow by reusing the canonical native contracts: `native-exam-sim/generate` for secured paper generation and `native-exam-sim/mark` for submission/marking. Past-paper catalogue access already uses the authenticated `syllabi` and `past_papers` tables plus `native-exam-paper` signed URLs. Add Windows CAS only after the local exam lifecycle is complete. Do not create a second independent marking or scoring implementation.
