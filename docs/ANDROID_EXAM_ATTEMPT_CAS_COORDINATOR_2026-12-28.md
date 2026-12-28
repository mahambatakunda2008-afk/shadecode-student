# Android exam-attempt CAS coordinator (2026-12-28)

## Connected behavior

The Android Exam Simulation screen uses the Room-backed attempt store and the authenticated Supabase CAS RPC adapter.

- On recovery of an existing local attempt, the screen attempts a CAS sync.
- A manual **Sync attempt** action is available.
- Android's default-network callback retries the durable pending operation when connectivity returns.
- The coordinator serializes sync per learner/attempt in-process.
- Each request is staged before network I/O. A retry reuses the same operation UUID, base revision and immutable payload.
- The server's accepted revision is acknowledged only against the exact operation UUID.
- If the learner edits while a request is in flight, the coordinator stages a fresh operation after acknowledging the earlier snapshot (bounded to two passes per invocation).
- A CAS conflict saves the latest local snapshot and the cloud conflict snapshot separately. No side is silently selected.
- The learner can explicitly keep the local version. That action rebases it onto the observed cloud revision with a new operation UUID and retries.
- Cloud-only attempts are listed in a restore picker. Restore requires an explicit learner action and an atomic Room `restoreIfAbsent` guard; an existing local attempt is never overwritten.
- Submitted cloud attempts require a final report during restore. The local restore path validates learner, attempt, status, paper/questions, and payload size before writing.
- A restored attempt records the cloud revision as its next CAS base.

## Verification on commit 529f123ac248a71e856ccc7452a3b476ad700bf1

All six tracked GitHub Actions workflows passed:

- Android App: unit tests passed; Android instrumentation test sources compiled; debug APK built; ARMv7 runtime packaged; signed release APK and Play Store AAB built and signature/package metadata verified.
- Android emulator workflow: debug APK installed and launched on a Pixel 6 emulator, then `connectedDebugAndroidTest` executed 28 instrumentation tests successfully. This includes the three new CAS persistence tests: migration schema/index creation, refusal to overwrite an existing local attempt during cloud restore, and persistence of the operation UUID/base revision/payload across database reopen.
- Windows Native Foundation: shared Kotlin tests, Windows local learning storage tests, desktop compilation, MSI/EXE packaging, and CI-only MSIX install/launch/uninstall passed.
- Windows Store MSIX package: unsigned Store package built and validated.
- Windows Sherpa-ONNX TTS runtime spike passed.
- General CI passed.

**Verification boundary:** the emulator job log explicitly records `connectedDebugAndroidTest`, “Starting 28 tests”, “Finished 28 tests”, and `BUILD SUCCESSFUL`. The Room CAS persistence tests therefore executed in CI. This does not replace a real two-device sync/conflict/restore acceptance test against a test Supabase environment.

## Boundaries still open

- **Keep-cloud conflict resolution is not implemented.** Both snapshots remain durable; the current UI offers the explicit keep-local path only. A safe keep-cloud action needs a conflict-history retention decision so displaced local answers remain recoverable.
- The coordinator currently targets the one active `exam_attempts` Room row. It does not yet synchronise the completed history table as a separate archive feed.
- The cloud restore picker currently loads the RPC's first page (maximum 100 rows); pagination is not yet exposed by the server contract.
- Connectivity callbacks and manual sync are best-effort triggers, not a promise of background execution while Android has killed the app. Durable pending operations remain in Room for the next app open.
- Physical two-device acceptance is still required.
- The Windows CAS adapter is not yet implemented.

## Server dependency and safety

The native adapter calls `get_my_exam_attempts()` and `sync_exam_attempt_cas()`. Their SQL migration is tracked separately in PR #757 (`feat/offline-integration-inventory`). Until that migration is reviewed, merged and applied to the intended Supabase environment, the native sync RPCs will not be available there. No production migration was applied as part of this Android work.

The native client uses the signed-in learner's access token and the public anon key. It does not use a service-role key, a Next.js API route, or a Vercel endpoint.

## Next verification gates

1. Execute the Room instrumentation tests on an emulator, not merely compile their sources.
2. Add and test a durable keep-cloud resolution that archives the displaced local snapshot before replacing the active row.
3. Implement the equivalent Windows durable CAS adapter and conflict UX.
4. Add completed-history synchronisation and cloud-list pagination.
5. Complete a real two-device conflict/restore acceptance test after the server migration is applied to a test environment.
