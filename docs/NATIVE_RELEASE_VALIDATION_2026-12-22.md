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
