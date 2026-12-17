# Windows Native Client Implementation Roadmap

**Status:** Active implementation track  
**Started:** 2026-12-17  
**Branch:** `native/windows-foundation`  
**Product:** Shadecode Student / Cortex OS

## Architecture decision

Use **Kotlin Multiplatform (KMP) with Compose Multiplatform** for the shared application foundation and Windows desktop client. Keep Android as a native Android application and Windows as an independently installable desktop application.

This replaces the initial WinUI 3/C# proposal. The WinUI scaffold on this branch is a superseded experiment, not a second product target. Do not continue feature development in both stacks.

Why this is the selected direction:
- The existing Android client is already Kotlin + Jetpack Compose, with Kotlin 2.3.21, AGP 8.12.1 and Gradle 8.13.
- Kotlin 2.3.21 is documented as compatible with Gradle 7.6.3–9.3.0 and AGP 8.2.2–9.0.0, so the current Android toolchain is within the supported range for a careful KMP introduction. Compose Multiplatform supports stable desktop targets, including Windows.
- Shared Kotlin domain logic, data contracts, validation, Cortex orchestration interfaces and selected Compose UI reduce platform drift.
- Android and Windows retain platform-specific services, lifecycle, permissions, notifications, file access, background execution and packaging.

Official compatibility references:
- https://kotlinlang.org/docs/gradle-configure-project.html
- https://kotlinlang.org/docs/multiplatform/compose-compatibility-and-versioning.html
- https://kotlinlang.org/docs/multiplatform/faq.html

## Non-negotiable product constraints

- Windows must be an independently installable desktop application. No WebView2, Electron, Tauri, browser shell or hosted website runtime.
- The official website is for public information and downloads, not a runtime dependency.
- Keep the Windows client offline-first. Student work must be persisted locally before network operations.
- Never put provider API secrets in a distributed client.
- Use versioned contracts and shared business rules. Do not fork Cortex or curriculum logic by platform.
- Windows must have its own release, installer, update and verification process.
- Android hardening continues. Do not destabilize the existing Android release path to accelerate Windows.

## Target architecture

- **Shared Kotlin modules:** domain models, use cases, validation, learning rules, Cortex contracts/orchestration, sync protocol and portable repository interfaces.
- **Shared UI:** Compose Multiplatform components and screens where platform UX remains appropriate. Do not force identical navigation or interaction where desktop and mobile differ.
- **Android:** existing Kotlin/Jetpack Compose app remains the production entry point. Keep Room, DataStore, WorkManager, Android notifications, camera/media APIs and Android lifecycle platform-owned initially.
- **Windows:** Compose Multiplatform desktop application packaged as a Windows installer. Add Windows-specific notifications, file workflows, keyboard shortcuts, window management, printing and OS integration behind platform adapters.
- **Persistence:** preserve the existing Android Room database and all migrations. Do not replace or migrate learner data as part of the first KMP milestone. Evaluate a shared persistence layer only after schema, migration and account-isolation audits.
- **Sync:** durable local writes, transactional outbox, stable operation IDs, idempotency, retry state and conflict handling.
- **Cortex:** provider-neutral interfaces and local-first orchestration. Remote model calls go through trusted server routes.

## Existing toolchain baseline

Repository inspection on 2026-12-17 found:
- Kotlin Android plugin: 2.3.21
- Kotlin Compose compiler plugin: 2.3.21
- Android Gradle Plugin: 8.12.1
- Gradle wrapper: 8.13
- Android app currently uses Jetpack Compose and Room 2.7.0.
- Android is currently a single `:app` Gradle module. There is no existing KMP module or Windows target.

The versions are compatible with Kotlin 2.3.21's documented Gradle/AGP range. This is a compatibility check, not proof that a newly added KMP build already compiles.

## Delivery stages

### K0 - Shared foundation (implemented; Android CI passed on initial integration commit)
- Added `android/shared` as a Kotlin Multiplatform module with Android and JVM targets.
- Extracted canonical subject matching into shared Kotlin and retained an Android compatibility facade.
- Added common tests for aliases and exact subject matching.
- Connected `:app` to `:shared` without changing Room entities, schema or migrations.
- Initial GitHub Actions run for the shared tests and Android Kotlin compilation passed. The expanded build including the Windows app remains under verification.
- Introduce a dedicated KMP shared module without moving or rewriting the existing Android application.
- Start with pure Kotlin domain types, validation, learning contracts and platform-neutral interfaces.
- Add unit tests that run without Android or Windows UI.
- Keep the Android app build and Room schema unchanged; consume the shared module only after parity tests pass.

### K1 - Windows desktop shell (initial shell implemented; installer verification in progress)
- Added `:windowsApp`, a Compose Multiplatform JVM desktop application under `windows/app`.
- Added a desktop window, navigation rail, first-pass learning workspace and Cortex loop overview.
- Configured MSI and EXE packaging and a Windows CI workflow.
- Removed the superseded C#/WinUI scaffold to leave one Windows implementation path.
- This is a foundation shell only. Feature screens, persistence and OS integrations are not complete.
- Add a Compose Multiplatform desktop target for Windows.
- Create a real desktop window, adaptive navigation, keyboard-first interaction and desktop layouts.
- Establish app identity, theme, typography, icons and accessibility.
- Build an installable Windows distribution. No fake feature screens presented as complete.

### K2 - Windows local-first foundation (initial SQLite adapter implemented; CI tests pending)
- Added a Windows/JVM SQLite adapter under windows/app/src/jvmMain.
- Database files are stored under the current Windows user's LocalAppData directory, in an account-specific file named with a SHA-256 account identifier.
- Initial versioned schema includes subjects, lessons, lesson progress and pending sync operations.
- Progress writes and their sync outbox records commit in one SQLite transaction.
- Added stable operation IDs, idempotent outbox insertion, ordered batch reads and acknowledgement.
- Added tests for close/reopen durability, account separation, cross-account write rejection and duplicate operation handling.
- Added the Windows CI step to run :windowsApp:jvmTest; do not call this verified until that workflow completes.
- This first adapter is not yet wired to a Windows sign-in flow or feature screens. No account identity is fabricated.
- SQLite is not encrypted in this milestone. Windows user-profile access controls apply; local database encryption and recovery/export policy require a separate security design.
- Keep storage adapters separate from shared domain logic.

### K3 - Shared learning features
- Bring across curriculum, lesson reading, notes, progress, assessments, tasks, study planning, focus and Cortex capabilities incrementally.
- Share business logic and suitable UI components, while retaining platform-native interaction patterns.
- Require feature parity tests against the Android behavior before sharing critical rules.

### K4 - Windows integration
- Add Windows notifications, file import/export, printing, keyboard shortcuts, scaling, accessibility and supported background work.
- Handle permission denial and unsupported hardware gracefully.

### K5 - Distribution and verification
- Produce a signed Windows installer.
- Verify clean install, upgrade, rollback, uninstall, data retention and clean reinstall.
- Test offline launch, interrupted sync/download, duplicate delivery, conflicts, low disk space and app termination during writes.
- Record actual Windows versions and hardware. CI success alone is not release verification.

## Definition of done

Windows is not complete until it is an independently installable desktop application, stores student work durably, opens downloaded learning material offline, recovers after termination, synchronises safely, exposes Windows notifications and file workflows, passes keyboard/accessibility checks and ships as a verified signed installer.

## Current verification state

- Shared Kotlin tests and Android `compileDebugKotlin` passed in GitHub Actions for the initial KMP integration commit.
- The expanded Android/shared workflow passed: shared Kotlin tests and Android compileDebugKotlin succeeded, including shared Cortex routing tests.
- Windows desktop compilation, MSI packaging, EXE packaging and artifact upload all passed in run 50062287307.
- The Windows CI workflow now includes the SQLite persistence test task. Its first result is pending.
- Installer artifacts are unsigned CI artifacts, not production-signed releases or real-machine install verification.

## Immediate implementation order

1. Finish CI verification of the Windows SQLite adapter and its recovery tests.
2. Add Windows account/session integration without fabricating learner identities.
3. Connect locally cached subjects and lessons to the desktop UI.
4. Add exam/practice attempt persistence and restart recovery.
5. Add a sync worker around the durable outbox, with idempotency and conflict handling.
6. Keep moving domain behavior into shared code gradually. Do not rewrite working Android features wholesale.
