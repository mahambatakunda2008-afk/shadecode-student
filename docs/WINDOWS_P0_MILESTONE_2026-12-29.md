# Windows KMP Foundation — P0 Stabilization Milestone (2026-12-29)

## Scope and Branch State

- **Branch:** `feat/windows-kmp-foundation` (Draft PR #717 targeting `main`)
- **Code commit validated:** `04ab653adff7c7ac4f5bbbdcc39f01ddec7b7e17` (rebased onto `origin/feat/windows-kmp-foundation` at `e30a6512e`)
- **Main branch:** Untouched (`0ad2c310a`). No PRs merged, no database migrations applied, and `cloudSyncReady` remains `false`.

## Upstream Reconciliation (`dabb14e87` -> `e30a6512e`)

Between the initial engineering assessment (`dabb14e87`, 2026-12-28) and pushing P0, 78 upstream commits landed on `origin/feat/windows-kmp-foundation` (`e30a6512e`), including keep-cloud conflict resolution, archived exam recovery copies, and Android CAS hardening. Those upstream commits had already fixed:

- `CloudAttemptPreview` declaration (`07db37bd8`)
- `DesktopExamAttemptStore` method visibility for `stageSync` / `rebaseLocalAfterConflict` (`e1f357135`)
- Illegal `import androidx.compose.foundation.layout.weight` (`4af8a2b61`)
- Keeping `updatedAtEpochMillis` stable during CAS metadata writes (`bfa1745d8`)
- Decoded JSON answer assertion in `DesktopExamAttemptStoreTest` (`899a82e05`)

All 78 upstream commits were preserved. Only the remaining unique P0 fixes were rebased onto `e30a6512e` as `04ab653ad`.

## Changes Included in `04ab653ad`

1. **`platform/desktopApp/src/main/kotlin/com/shadecode/student/desktop/DesktopExamSimulation.kt`**
   - Extracted `buildExamCheckpointSnapshot(current, latestAnswers, nowEpochMillis)` so the periodic 15-second checkpoint, expiry save, manual save, and Back-navigation flush all derive remaining time, `taking`, and `answersJson` from `latestAnswers` rather than a stale closure over `answers`.
   - Guarded checkpoint/expiry UI updates so stale in-flight saves cannot overwrite a different or already-submitted attempt.
   - Extracted `flushActiveExamBeforeBack(...)` with `ExamBackNavigationResult` (`Closed` / `PersistFailed`) and wired the `"Back to Exam Simulation"` button to flush active answers before clearing UI state. On write failure, navigation fails closed and keeps the exam open with an error message.
2. **`platform/desktopApp/src/main/kotlin/com/shadecode/student/desktop/DesktopExamAttemptCasCoordinator.kt`**
   - Added `casPayloadContentMatches(left, right)` using order-independent `JSONObject.similar(...)` after stripping `savedAt`, preventing metadata-only timestamp updates or JSON key-order differences from triggering a spurious second CAS sync request after `acknowledgeSync(...)`.
3. **`platform/desktopApp/src/test/kotlin/com/shadecode/student/desktop/DesktopExamSimulationTest.kt`** (new, 7 tests)
   - Regression coverage for `latestAnswers` checkpointing, deadline expiry stopping the timer, submitted attempts staying non-running, preserving pending CAS metadata during checkpoint saves, Back-navigation flush before close, fail-closed Back navigation on persistence failure, and skipping flush for submitted/missing attempts.
4. **`platform/desktopApp/src/test/kotlin/com/shadecode/student/desktop/DesktopExamAttemptCasCoordinatorTest.kt`**
   - Added `editDuringInFlightSyncTriggersFollowUpOperation` regression test verifying that edits made during an in-flight CAS sync still trigger a second sync request with the updated answer.
5. **`platform/Invoke-GradleLocal.ps1`** (new)
   - Reproducible local Gradle invocation script using existing `E:\Java\jdk-17` (Oracle JDK `17.0.8+9-LTS-211`) and `E:\Tools\gradle-8.13`, redirecting `GRADLE_USER_HOME` (`E:\.gradle`) and `TEMP`/`TMP`/`java.io.tmpdir` (`E:\.tmp`) onto `E:` to protect the constrained `C:` drive.
   - Passes `-Djavax.net.ssl.trustStoreType=Windows-ROOT` so JDK 17 verifies Maven Central and Gradle Plugin Portal TLS chains against the Windows root store (the bundled 2023 `cacerts` fails PKIX validation on this machine).
6. **`platform/.gitignore`** (new)
   - Ignores `.gradle/`, `**/build/`, and `*.log` under `platform/` so local build artifacts remain untracked.

## Local Build & Test Verification (`04ab653ad`)

Command run: `platform\Invoke-GradleLocal.ps1 :shared:allTests :desktopApp:test :desktopApp:compileKotlin --offline`

- **Result:** `BUILD SUCCESSFUL in 3m 42s` (exit code `0`)
- **`:shared:allTests` (`jvmTest`):** 11 / 11 passed (0 failed, 0 errors, 0 skipped)
- **`:desktopApp:test`:** 129 / 129 passed (0 failed, 0 errors, 0 skipped)
- **`:desktopApp:compileKotlin`:** 0 errors (4 pre-existing/upstream non-fatal warnings in `DesktopExamSimulation.kt:256-285`)
- **Disk space after build:** `C:` `1.54 GB` free (no toolchains or caches installed on `C:`), `E:` `164.91 GB` free

Note: Earlier during initial Gradle 8.13 bootstrapping, Gradle wrote ~small native metadata under `C:\Users\HomePC\.gradle\native` before `-g E:\.gradle` was passed explicitly in `Invoke-GradleLocal.ps1`. All dependency/artifact caches live in `E:\.gradle`.

## Hosted GitHub Actions Verification (`04ab653ad`)

Because PR #717 currently has merge conflicts against `main` (`mergeable: CONFLICTING`, `mergeStateStatus: DIRTY`), automatic `pull_request` triggers did not fire on push. Both Windows CI workflows were dispatched explicitly against `feat/windows-kmp-foundation`:

| Workflow | Run ID | Head SHA | Conclusion | Duration | Key Verified Steps |
|---|---|---|---|---|---|
| `Windows native client` (`windows-native.yml`) | [`52519372267`](https://github.com/mahambatakunda2008-afk/shadecode-student/actions/runs/52519372267) | `04ab653ad` | **success** | 9m 36s | `:shared:allTests`, `:desktopApp:test`, `:desktopApp:compileKotlin`, MSI & EXE packaging, Compose app image, .NET 10 notification bridge publish & smoke test, CI-only MSIX build/validate, **MSIX install/launch/uninstall**, artifact uploads |
| `Windows Store MSIX package` (`windows-store-msix.yml`) | [`52519381326`](https://github.com/mahambatakunda2008-afk/shadecode-student/actions/runs/52519381326) | `04ab653ad` | **success** | 3m 44s | Kotlin tests & Compose distributable, .NET 10 notification bridge publish & smoke test, unsigned MSIX (`ShadecodeStudentCITest` / `0.0.0.1` / `x64`, CI-only identity) build/validate & upload |

The MSIX artifacts produced by these runs use CI-only test identities and are **not** Partner Center submission packages.

## Remaining Blockers & Follow-Ups

- **PR #717 conflicts with `main`:** `mergeable: CONFLICTING` — must be resolved before merge and to restore automatic PR workflow triggers.
- **Exam CAS cloud sync gated off:** `cloudSyncReady` remains `false` pending approval and deployment of `supabase/migrations/20261219230000_exam_attempt_server_revision_cas.sql` (and follow-up pagination/retention review).
- **Pre-existing/upstream compiler warnings:** 4 unnecessary safe-call / always-true warnings in `DesktopExamSimulation.kt:256-285`, 2 in `DesktopStudyPlanner.kt`, and 1 in `FileLocalLearningStore.kt` (intentionally deferred to keep P0 minimal).
- **Next engineering slice (P1):** Remove duplicate `DesktopLocalExamAttempts` panel from `Main.kt`, preserve `subjectId`/saved progress when opening offline cached lessons, remove duplicate `HorizontalDivider()`, stop `Build-StorePackage.ps1` from mutating `$appImage` in place, and reconcile `WINDOWS_REMINDER_SERVICE.md` with the actual WinRT XML implementation.
- **Local environment limits:** `.NET 10 SDK` and `Windows 10/11 SDK` (`makeappx.exe`, `signtool.exe`, WACK) are not installed locally; hosted Windows CI handles MSIX and notification-bridge builds. `C:` remains critically low (~1.54 GB free).
- **Vercel status check:** Blocked on account-level deployment notice (`why-is-my-account-deployment-blocked`), unrelated to Windows KMP code.
