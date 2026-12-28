# Windows local exam-attempt persistence foundation

## Implemented

`DesktopExamAttemptStore` provides a Windows/JVM durable local snapshot store for the future native Exam Simulation workspace.

- Every snapshot is keyed by a SHA-256 digest of learner ID + attempt ID. User-supplied identifiers are never used as path fragments.
- The complete paper, question list, answers, timer state, start/deadline timestamps, current question index, status and optional final report are stored together.
- Writes use a temporary file followed by atomic replacement where the filesystem supports it.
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
- validation of timer and JSON invariants.

## Security and scope boundaries

This is local persistence only. It does not yet provide a Windows Exam Simulation screen, paper catalogue/download workflow, countdown UI, answer editor, submission/marking integration, cloud synchronisation, CAS conflict resolution or completed-history feed.

The store itself does not encrypt answer snapshots. It must be placed under the app's private per-user application-data directory with Windows ACL protection. DPAPI encryption of exam snapshots should be evaluated before claiming at-rest encryption. Credentials remain in the existing DPAPI credential vault and are never written by this store.

The next vertical slice is to expose this store in the Windows Exam Simulation UI, then reuse the canonical exam-paper and submission contracts before adding the Windows CAS adapter. Do not create a second independent marking or scoring implementation.
