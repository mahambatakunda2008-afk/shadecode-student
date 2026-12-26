# Native Release Validation Checkpoint

**Date:** 2026-12-22  
**Validated branch:** `feat/windows-kmp-foundation`  
**Validated commit:** `b0622ae9106982a4795661bde1088a115603a07f`  
**Pull request:** [#717](https://github.com/mahambatakunda2008-afk/shadecode-student/pull/717)  
**Status:** Current automated build, test, packaging and emulator gates passed. This is not a public release approval.

## Verified on this commit

| Area | Evidence | Result |
|---|---|---|
| General web CI | [Run #11559](https://github.com/mahambatakunda2008-afk/shadecode-student/actions/runs/50880546703), typecheck, lint, tests and production build | Passed |
| Offline web navigation | [Run #793](https://github.com/mahambatakunda2008-afk/shadecode-student/actions/runs/50880546761) | Passed |
| Windows native foundation | [Run #357](https://github.com/mahambatakunda2008-afk/shadecode-student/actions/runs/50880546839), shared and desktop tests, compilation, MSI/EXE packaging, MSIX lifecycle | Passed |
| Windows MSIX lifecycle | Run #357, temporary CI certificate, signature verification, install, launch, uninstall and deregistration | Passed |
| Windows Store-format package | [Run #88](https://github.com/mahambatakunda2008-afk/shadecode-student/actions/runs/50880547653), x64 unsigned Store-format MSIX structural validation | Passed |
| Android unit tests | [Run #4825](https://github.com/mahambatakunda2008-afk/shadecode-student/actions/runs/50880546812) | Passed |
| Android instrumentation compilation | Run #4825 | Passed |
| Android emulator install and launch | [Run #635](https://github.com/mahambatakunda2008-afk/shadecode-student/actions/runs/50880546755), Pixel 6 emulator | Passed |
| Android release packaging | Run #4825, signed APK and Play Store AAB creation, signature and package metadata checks | Passed |
| Android native runtime | Run #4825, ARMv7 runtime packaging check | Passed |

## Build artifacts

Artifacts are CI outputs, not public releases. They expire according to the dates shown below.

| Artifact | Workflow run | Expiration |
|---|---|---|
| Windows MSI/EXE and foundation evidence: `shadecode-student-windows-foundation-357` | [Windows Native #357](https://github.com/mahambatakunda2008-afk/shadecode-student/actions/runs/50880546839) | 2027-01-04 |
| Windows MSIX lifecycle package: `shadecode-student-msix-validation-357` | [Windows Native #357](https://github.com/mahambatakunda2008-afk/shadecode-student/actions/runs/50880546839) | 2026-12-24 |
| Windows Store-format x64 MSIX: `shadecode-student-store-msix-0.0.0.1-x64` | [Store MSIX #88](https://github.com/mahambatakunda2008-afk/shadecode-student/actions/runs/50880547653) | 2027-01-04 |
| Android signed APK: `shadecode-student-android-release-4825` | [Android App #4825](https://github.com/mahambatakunda2008-afk/shadecode-student/actions/runs/50880546812) | 2027-01-20 |
| Android Play Store AAB: `shadecode-student-android-aab-4825` | [Android App #4825](https://github.com/mahambatakunda2008-afk/shadecode-student/actions/runs/50880546812) | 2027-01-20 |
| Android checksums: `shadecode-student-android-checksums-4825` | [Android App #4825](https://github.com/mahambatakunda2008-afk/shadecode-student/actions/runs/50880546812) | 2027-01-20 |

The Android workflow reported signing configuration present and verified generated APK/AAB signatures. The artifacts have not been published to Google Play.

## Important distinction: Windows Store

Two different MSIX checks passed:

1. A CI-only MSIX was temporarily signed with an ephemeral test certificate, signature-verified, installed, launched and uninstalled on the Windows runner.
2. A separate unsigned Store-format MSIX was structurally validated and uploaded as a CI artifact.

The production Store identity, publisher certificate, Partner Center reservation, certification, listing and publication have **not** been completed. The CI test identity must never be submitted as the production app identity.

## Remaining release gates

- Complete Windows learning workflows that remain absent or partial: lesson media rendering, file integration, cross-device progress conflict resolution, Cortex desktop, assessment/exam simulation, Virtual Lab, tasks, school communication, notification centre, finance, speech and full timetable.
- Validate Windows reminder delivery interactively, including scheduling, display while the app is closed, cancellation, rescheduling and recovery after sleep/sign-out. Current Task Scheduler/notification-area implementation is not equivalent to packaged Windows toast history.
- Complete physical-device and real-learner acceptance on Android and Windows: offline startup, reconnect, sign-in, account switching, progress recovery, planner, reminders and update/install paths.
- Review Android credential-at-rest hardening separately; current Android session persistence uses app-private Preferences DataStore, which is not an encryption layer. Do not silently change the session format.
- Complete authenticated end-to-end validation of the canonical Cortex chat backend after the backend is separately approved and deployed. No production Supabase deployment is authorized by this checkpoint.
- Confirm production app identity, publisher/legal account path, Store reservation, privacy/support details and certification requirements before Microsoft Store submission.
- Confirm Android release metadata, store listing, privacy disclosures and Play Console submission before Google Play publication.
- Prepare release notes, support channel, update strategy and stable public download page.

## Release decision

**Do not describe this checkpoint as a public release or full feature parity.** PR #717 remains draft and unmerged. No production deployment, Microsoft Store submission or Google Play publication was performed by these validation runs.

The successful automated checks establish a repeatable native build and packaging baseline. They do not establish full Windows feature parity, production backend readiness or real-learner acceptance.

## Follow-up validation on 2026-12-22

**Validated commit:** `e1eb31d20daebb49335b7290bb55e728ac46f55a`

The Windows package test harness was corrected to call `IApplicationActivationManager.ActivateApplication` through a C# helper. The test now exercises activation of the packaged notification bridge under the installed package identity.

| Area | Workflow run | Result |
|---|---:|---|
| Windows Native Foundation | [51063917668](https://github.com/mahambatakunda2008-afk/shadecode-student/actions/runs/51063917668) | Passed |
| Windows Store-format MSIX | [51063917622](https://github.com/mahambatakunda2008-afk/shadecode-student/actions/runs/51063917622) | Passed |
| General web CI | [51063917683](https://github.com/mahambatakunda2008-afk/shadecode-student/actions/runs/51063917683) | Passed |
| Offline navigation | [51063917620](https://github.com/mahambatakunda2008-afk/shadecode-student/actions/runs/51063917620) | Passed |
| Android emulator install and launch | [51063917599](https://github.com/mahambatakunda2008-afk/shadecode-student/actions/runs/51063917599) | Passed |
| Android App packaging and checks | [51063917730](https://github.com/mahambatakunda2008-afk/shadecode-student/actions/runs/51063917730) | Passed |

### Windows lifecycle evidence

The Windows Native Foundation job completed all of these steps successfully:

- Shared Kotlin tests and Windows local-learning storage tests.
- Native Windows desktop compilation.
- MSI and EXE packaging.
- Windows notification bridge compilation and content smoke test.
- CI-only MSIX creation and structural validation.
- Temporary test signing and signature verification.
- MSIX installation and main application launch.
- Packaged notification bridge activation using its package identity.
- Toast scheduling and cancellation confirmation.
- Package uninstall and confirmation that the package was no longer registered.

The job log explicitly reported:
- `PASS: packaged notification bridge obtained package identity, scheduled a toast, and confirmed cancellation.`
- `PASS: MSIX signed, signature verified, installed, and application process observed`
- `PASS: MSIX package was removed and is no longer registered.`

The Store-format workflow separately compiled and smoke-tested the bridge, built the unsigned x64 Store-format MSIX, structurally validated it, and uploaded it as a CI artifact.

### Current boundary

These checks validate the CI build/package lifecycle. They do not establish physical-device acceptance, complete Windows feature parity, production publisher identity, Microsoft Store certification or publication. PR #717 remains open, draft and unmerged. No production deployment or Store submission was performed.

