# Android Release Evidence Snapshot

**Recorded:** 2026-12-31  
**Source branch:** `test/android-unicode-codec-v2`  
**Source commit:** `78cf1d7dcad529500bfea2ead43dc90337e79363`  
**Related implementation PR:** [#774](https://github.com/mahambatakunda2008-afk/shadecode-student/pull/774)  
**Status:** Build and packaging verified; real GGUF inference and physical-device validation remain open.

This record separates build evidence from runtime and product-release evidence. A successful build is not a public release and does not establish end-to-end product readiness.

## 1. Android CI evidence

Workflow run [#52926139696](https://github.com/mahambatakunda2008-afk/shadecode-student/actions/runs/52926139696) completed successfully for source commit `78cf1d7dcad529500bfea2ead43dc90337e79363`.

Successful steps included:

- Android project validation and unit tests;
- instrumentation-test compilation;
- debug APK build;
- ARMv7, ARM64 and x86_64 native runtime packaging checks;
- emulator install and launch smoke test;
- signed release APK and Play Store AAB builds;
- APK/AAB signature and package metadata verification;
- checksum generation and artifact uploads.

The separate AI execution policy and native Unicode codec workflows also passed on the same commit:

- [AI execution policy run #52926139762](https://github.com/mahambatakunda2008-afk/shadecode-student/actions/runs/52926139762)
- [Native Unicode codec run #52926139640](https://github.com/mahambatakunda2008-afk/shadecode-student/actions/runs/52926139640)

## 2. Available build artifacts

All artifacts below were reported by GitHub as present and unexpired when checked on 2026-12-31.

| Artifact | Artifact ID | Size | Expiry |
|---|---:|---:|---|
| Debug APK | 18316065171 | 92,945,225 bytes | 2027-01-14 |
| Signed release APK | 18315228644 | 84,971,921 bytes | 2027-01-30 |
| Play Store AAB | 18316460303 | 114,578,078 bytes | 2027-01-30 |
| SHA-256 checksums | 18316126037 | 270 bytes | 2027-01-30 |

Download artifacts from the [Android workflow run](https://github.com/mahambatakunda2008-afk/shadecode-student/actions/runs/52926139696). These are GitHub Actions artifacts, not a public application release.

## 3. Explicitly unverified

### Real GGUF inference

The ordinary pull-request workflow skipped the checksum-pinned model download because the opt-in input was not enabled. Consequently, the latest green run does **not** prove that the production llama.cpp JNI runtime loaded Gemma or generated responses.

The manual workflow path must be dispatched on `test/android-unicode-codec-v2` with `run_gguf_inference=true`. Acceptance evidence must include:

- successful model checksum verification and installation into app-private storage;
- `MODEL_READY`;
- `INFERENCE_1_PASS`;
- `INFERENCE_2_PASS`;
- `GGUF_INTEGRATION_PASS`.

If the test fails, retain the `ShadeCodeGGUF` failure marker and stack trace. Do not infer success from an overall test count that does not identify this test.

### Physical Android device

No physical-device inference or end-to-end learner workflow is established by the emulator smoke test. Validate installation, model availability, memory/thermal behavior, cancellation, restart recovery and useful response generation on a supported physical device before claiming device readiness.

## 4. Release posture

- Implementation PR #774 remains draft and unmerged.
- No public Android release is established by this evidence snapshot.
- Store submission and publisher/legal readiness are separate gates.
- The wider Student beta gate remains independent: whole-app offline behavior, durable learner-state recovery, curriculum correctness, privacy/support paths and desktop/mobile coverage require their own acceptance evidence.
- Cloudflare migration is not complete. Keep existing backend dependencies and production services intact until each consumer has been migrated and verified.

## 5. Next acceptance sequence

1. Run the opt-in GGUF workflow and inspect the dedicated inference markers.
2. Validate the Android client and local model on a physical device.
3. Verify native Learn generate → save → process death → reopen → reconnect recovery.
4. Run the agreed offline acceptance workflow, including airplane mode, restart, queued writes and conflict recovery.
5. Reconcile the beta gate against current implementation and test evidence before recruiting external participants.

**Rule:** update this record only when new evidence exists. Never convert a planned test, green compile, emulator launch or uploaded artifact into a claim of verified runtime behavior.


## 6. Native lesson recovery: implementation versus proof

A source inspection of `test/android-unicode-codec-v2` found the following implementation:

- `NativeLessonReader` reads progress from the account-scoped Room progress store when the lesson/account snapshot changes.
- Restored progress is the maximum of the cached local value and the lesson snapshot, bounded to 0–1.
- Progress writes are serialized with a per-reader mutex, persisted to Room, and queued as account-scoped `lesson_progress` sync operations.
- The sync worker requires a connected network, checks the active account before processing queued work, and retries failed delivery.
- Learner-memory event IDs for section views are deterministic and account-scoped, allowing duplicate suppression through `enqueueIfAbsent`.

Existing unit-test evidence:

- `NativeLessonReaderTest` covers progress resume-index calculations, monotonic restoration, reading-duration bounds, and account-scoped event identity.
- `NativeLessonSyncTest` covers progress percentage conversion, payload validation, cloud/local ID handling, and progress monotonicity.

**Coverage limitation:** these are helper and unit tests. The inspected `NativeLessonReaderTest` does not launch an Activity, kill/recreate the process, reopen a lesson from Room, or exercise a real reconnect/sync cycle. Therefore, process-death recovery and end-to-end offline-to-online delivery remain unverified.

### Required recovery test matrix

| Scenario | Required assertion | Current evidence |
|---|---|---|
| Advance lesson, then navigate away | Latest local progress remains in Room | Unit helper coverage only |
| Force-stop process and relaunch | Same account resumes at saved section | Not verified |
| Relaunch offline | Cached lesson and progress remain readable | Not verified end-to-end |
| Reconnect | Queued progress is delivered and removed only after success | Worker implementation inspected; integration not verified |
| Server/local progress conflict | Furthest valid progress is retained | Merge helper unit coverage only |
| Switch accounts | No prior account's lesson/progress is shown or synced | Account guards exist; lifecycle integration not verified |
| Retry after transient failure | Queue remains durable and retries without duplicate completion | Not verified end-to-end |

Do not close the recovery gate based only on the current unit tests. Add Android instrumentation or repository/worker integration tests, then run the lifecycle matrix on a physical device.


### Additional existing persistence coverage

A further source inspection found `NativePracticePersistenceTest.cachedLessonAndAccountScopedProgressRemainAvailableAfterOfflineRestart`. This instrumentation test:

- writes a cached lesson and account-scoped progress row to Room;
- closes the database;
- opens the same database again without requiring network access;
- verifies the cached lesson content and saved progress are readable;
- verifies a different account has no access to the first learner's progress.

This is stronger than helper-only coverage and proves database-close/reopen persistence for the stored lesson and progress records. The same test now also queues a `lesson_progress` Room sync operation for two account IDs, attempts a duplicate enqueue for the first account, closes/reopens the database, and verifies that each account's queued operation and payload survive without cross-account leakage. This verifies durable queue storage and deduplication, not successful remote delivery.

The queue-persistence extension was committed on the implementation branch as `01ddca7dcb9388805b59d1cddda221637d4e8239`. CI for that commit is pending at the time of this documentation update.

It still does **not** prove Android process/activity recreation, that the Compose reader restores its visible section correctly, or that the real sync worker delivers the queued progress after reconnect. Keep those as separate outstanding gates.

### Room sync delivery boundary and retry coverage

The implementation branch now routes Room-backed `lesson_progress` and `learner_memory_event` rows through a small delivery boundary that:

- checks the row belongs to the worker's learner account before delivery;
- checks the active learner account again after the network operation;
- removes the Room row only after the delivery callback succeeds and the same account remains active;
- returns a retry outcome after delivery or database-removal failures, preserving the queued row;
- stops without deleting the row if the learner account changes during delivery or credential refresh.

A new JVM unit test suite, `NativeRoomSyncDeliveryTest`, covers success ordering, network failure retention, account mismatch, account switch during delivery, account switch during credential refresh, and database deletion failure. The worker maps these outcomes to WorkManager success or retry.

Implementation commits: `0dad2c0`, `611a0d0`, and `a918151`. CI for head `a918151a206359fa04a3bfb769f9f20072c073e5` was still running when this note was written. These are deterministic boundary tests using injected callbacks, **not** a live Supabase/network integration test. Successful remote delivery, server-side persistence, WorkManager scheduling/retry behavior, and process-death/reconnect behavior remain unverified.



### Credential-refresh race guard

A follow-up review found that the sync worker refreshed credentials from a session snapshot and then wrote the refreshed session unconditionally. A concurrent sign-in or token refresh could therefore be overwritten by stale credentials from the worker. Both the ordinary pending-operation path and the Room sync path now call `NativeStore.saveSessionIfUnchanged`, which atomically compares the active account ID and refresh token before saving. If another session update has won, the worker stops without using or persisting the stale result.

The existing instrumentation test `NativePracticePersistenceTest.refreshedCredentialsOnlyReplaceTheExactSessionThatRequestedRefresh` verifies successful compare-and-save, rejection after a newer refresh token is stored, and rejection after an account switch. Implementation commit: `dc6d14ceff62f3ecdd121cb0aa4fd5da6d9c8198`. CI for this new head has not yet completed at the time of this update.


### Coroutine cancellation preservation

A further sync-boundary review found that broad `Exception` handling could convert coroutine cancellation into an ordinary retry result. The Room delivery boundary now rethrows `CancellationException` during both network delivery and queue-row removal, allowing WorkManager/coroutine cancellation to propagate instead of being swallowed. `NativeRoomSyncDeliveryTest.coroutineCancellationIsPropagatedInsteadOfConvertedIntoRetry` covers cancellation during delivery and confirms the queue row is not removed.

Implementation commits: `522eae8e5dc4d85f548d0cf390b8764782707e72` and `a75c56a6339e2fc7ee201ea8715a0f6d9e2c0fea`. Android CI for the new head is pending.
