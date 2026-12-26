# Native Release Validation Checkpoint

**Date:** 2026-12-21  
**Validated branch:** `feat/windows-kmp-foundation`  
**Validated commit:** `e0334cf34b558b1ba69f7fb27a197a6c98d7eb92`  
**Pull request:** [#717](https://github.com/mahambatakunda2008-afk/shadecode-student/pull/717)  
**Status:** Automated build and packaging gates passed. This is not a public release approval.

## Verified on this commit

| Area | Evidence | Result |
|---|---|---|
| Shared Kotlin | Windows Native Foundation run [#333](https://github.com/mahambatakunda2008-afk/shadecode-student/actions/runs/50851118043), shared tests | Passed |
| Windows local storage | Run #333, local-learning storage tests | Passed |
| Windows desktop | Run #333, native desktop compilation | Passed |
| Windows installers | Run #333, MSI and EXE packaging and artifact upload | Passed |
| Windows MSIX lifecycle | Run #333, temporary test certificate, signature verification, install, launch, uninstall and deregistration | Passed |
| Windows Store package | Windows Store MSIX run [#65](https://github.com/mahambatakunda2008-afk/shadecode-student/actions/runs/50851117667), unsigned MSIX structural validation and upload | Passed |
| Android unit/instrumentation | Android emulator run [#612](https://github.com/mahambatakunda2008-afk/shadecode-student/actions/runs/50851117775) | Passed |
| Android emulator launch | Run #612, Pixel 6 emulator install and launch | Passed |
| Android release packaging | Android App run [#4802](https://github.com/mahambatakunda2008-afk/shadecode-student/actions/runs/50851117616), signed APK and AAB creation, signature and package metadata checks | Passed |
| Web quality | CI run [#11459](https://github.com/mahambatakunda2008-afk/shadecode-student/actions/runs/50851117569), Cortex bundle parity, typecheck, lint, tests and production build | Passed |
| Offline web navigation | Offline navigation run [#693](https://github.com/mahambatakunda2008-afk/shadecode-student/actions/runs/50851117548) | Passed |

## Build artifacts

The workflow artifacts are available from their corresponding GitHub Actions runs and expire according to GitHub's artifact retention policy.

- Windows MSI/EXE and Windows test evidence: artifact `shadecode-student-windows-foundation-333`.
- Windows CI MSIX lifecycle package: artifact `shadecode-student-msix-validation-333`.
- Windows Store-format package: artifact `shadecode-student-store-msix-0.0.0.1-x64`.
- Android signed APK: artifact `shadecode-student-android-release-4802`.
- Android Play Store AAB: artifact `shadecode-student-android-aab-4802`.
- Android checksums: artifact `shadecode-student-android-checksums-4802`.

The Android workflow reported signing configuration present and verified the generated APK/AAB signatures. These are CI artifacts, not a Play Store publication.

## Important distinction: Windows Store

Two different MSIX checks passed:

1. A CI-only MSIX was temporarily signed with an ephemeral test certificate, signature-verified, installed, launched, and uninstalled on the Windows runner.
2. A separate unsigned Store-format MSIX and Partner Center upload archive were structurally validated and uploaded as CI artifacts.

The production Store identity, publisher certificate, Partner Center reservation, certification, listing, and publication have **not** been completed. The CI test identity must not be submitted as the production app identity.

## Remaining release gates

- Implement and validate Windows OS-level reminder notifications, including delivery while the app is closed, before claiming full reminder support.
- Complete remaining Windows learning workflows, media rendering, and file integration.
- Complete shared-contract adoption in Android where still outstanding, without replacing Android's existing Room/DataStore storage.
- Perform physical-device and real-learner acceptance on Android and Windows, including offline, reconnect, sign-in, account switching, progress recovery, planner, and update/install paths.
- Confirm production app identity, publisher/legal account path, Store reservation, privacy/support details, and certification requirements before Microsoft Store submission.
- Confirm the public Android release metadata, store listing, privacy disclosures, and Play Console submission before Google Play publication.
- Review release notes, support channel, update strategy, and public download page.

## Release decision

**Do not describe this checkpoint as a public release.** The PR remains draft and unmerged. No production deployment, Microsoft Store submission, or Google Play publication was performed by these validation runs.

## Windows reminder delivery implementation update

A follow-up implementation is now committed on this PR:

- Future study reminders are registered as per-reminder Windows Task Scheduler jobs under the current interactive user.
- A small PowerShell helper uses the Windows notification-area balloon API to display the reminder while Shadecode Student is closed.
- Reminder payloads stay in the user's local application-data directory. Task names are stable hashes of learner and session identifiers rather than exposing those identifiers.
- On app startup and during the running reminder poll, a delivery marker prevents a reminder already shown by Windows from being surfaced a second time inside the app.
- Cancellation and session completion remove the corresponding scheduled task and local payload.

**Validation status:** source and tests are committed, but this implementation is not yet release-verified. The Windows CI build/test run must pass, and an interactive Windows test must confirm scheduling, display while the app is closed, cancellation, rescheduling, and recovery after sleep/sign-out.

**Platform limitation:** this first implementation uses the Windows notification-area balloon mechanism, not a packaged-app Windows toast with Action Center history. Task Scheduler can defer a missed task until the user signs in, but it cannot guarantee delivery while the PC is powered off or override Windows notification suppression.



## Follow-up validation on 2026-12-22

**Validated commit:** `b0622ae9106982a4795661bde1088a115603a07f`  
**Pull request:** [#717](https://github.com/mahambatakunda2008-afk/shadecode-student/pull/717)  
**Result:** all six workflow runs completed successfully on this exact commit.

| Area | Run | Result |
|---|---:|---|
| Android emulator install and launch | [50880546755](https://github.com/mahambatakunda2008-afk/shadecode-student/actions/runs/50880546755) | Passed |
| Android release build and signing | [50880546812](https://github.com/mahambatakunda2008-afk/shadecode-student/actions/runs/50880546812) | Passed |
| Windows native foundation and tests | [50880546839](https://github.com/mahambatakunda2008-afk/shadecode-student/actions/runs/50880546839) | Passed |
| Windows Store-format MSIX package | [50880547653](https://github.com/mahambatakunda2008-afk/shadecode-student/actions/runs/50880547653) | Passed |
| Offline navigation | [50880546761](https://github.com/mahambatakunda2008-afk/shadecode-student/actions/runs/50880546761) | Passed |
| Web CI | [50880546703](https://github.com/mahambatakunda2008-afk/shadecode-student/actions/runs/50880546703) | Passed |

### Android release artifact evidence

The Android workflow executed all production signing steps, not just debug packaging:

- Production keystore preparation completed.
- Signed release APK and Play Store AAB build completed.
- APK signature verification and AAB signature verification completed.
- Package name, version code/name, minimum SDK and target SDK checks completed.
- Signed APK, AAB and SHA-256 checksum artifacts were uploaded.

Artifacts from run 50880546812:

- `shadecode-student-android-release-4825` (signed APK, 84,970,713 bytes).
- `shadecode-student-android-aab-4825` (Play Store bundle, 114,557,970 bytes).
- `shadecode-student-android-checksums-4825` (SHA-256 manifest).
- `shadecode-student-android-debug-4825` (debug APK).

These are signed CI build artifacts. They have **not** been uploaded to Google Play, and the workflow did not publish a public GitHub release.

### Windows artifact evidence

Artifacts from Windows Native Foundation run 50880546839:

- `shadecode-student-windows-foundation-357` (Windows distributable output).
- `shadecode-student-msix-validation-357` (CI-only MSIX validation package).
- `windows-local-learning-test-reports-357` (test reports).

Artifact from Windows Store MSIX run 50880547653:

- `shadecode-student-store-msix-0.0.0.1-x64` (unsigned Store-format MSIX).

The Store-format artifact uses the workflow's CI fallback identity and version because this was a pull-request validation run. It is **not** the reserved production Partner Center identity and must not be submitted to the Store.

### Artifact retention

GitHub Actions reported the following expiry dates at validation time:

- Android signed release APK, AAB and checksums: 2027-01-20.
- Windows distributable: 2027-01-04.
- Windows CI-only MSIX validation package: 2026-12-24.
- Windows Store-format MSIX: 2027-01-04.
- Android instrumentation report: 2026-12-28.

Download and archive required release candidates before these dates. CI artifacts are temporary and are not a permanent distribution channel.

### Current release decision

The six automated workflows are green on the validated commit, including Android signed artifact generation. The PR remains draft and unmerged. Windows Task Scheduler reminder delivery remains experimental and requires interactive Windows verification; the production Store-native notification implementation is still outstanding. Physical-device acceptance, public store listings, Partner Center identity/certification, Google Play submission and public publication remain incomplete.
