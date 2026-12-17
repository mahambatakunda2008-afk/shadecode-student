# Windows Native Client Implementation Roadmap

**Status:** Active implementation track  
**Started:** 2026-12-17  
**Branch:** `native/windows-foundation`  
**Product:** Shadecode Student / Cortex OS

## Product constraints

- Build a genuinely native Windows 10/11 application with C#, WinUI 3, and the Windows App SDK.
- Do not use WebView2, Electron, Tauri, or the Next.js UI as the application shell.
- Keep the existing web client intact. The website is for public information, downloads, and documentation, not a runtime dependency.
- Work in parallel with Android hardening; do not block Windows foundation work on emulator availability.
- Keep the Windows client offline-first: local content and student work remain usable without network access after initial sign-in/content acquisition.
- Never put provider API secrets in the distributed client.
- Reuse versioned product/API/data contracts. Do not duplicate business rules in platform-specific UI code.
- Native Windows must have its own release, installer, update, and verification process.

## Target architecture

- **UI:** WinUI 3 with XAML, MVVM, accessible controls, keyboard-first navigation, adaptive window layouts, and Windows system integration.
- **Language/runtime:** C# on a supported .NET LTS release, pinned consistently in the solution and CI.
- **Application packaging:** MSIX for installation and distribution; signing and update provenance must be verified before release.
- **Local persistence:** SQLite with schema migrations; repository layer; transactional outbox for mutations.
- **Settings:** Windows app-local settings with explicit export/import behavior where appropriate.
- **Networking:** typed API clients behind interfaces; cancellation, bounded retries, idempotency keys, and explicit sync state.
- **Cortex:** provider-neutral contracts and local-first orchestration. Cloud model calls go through trusted server routes.
- **Notifications:** Windows App SDK / Windows notification facilities with user-controlled categories and quiet hours.
- **Files/media:** native file pickers, camera/microphone permissions, import/export, and local media processing where supported.

## Proposed solution layout

```
windows/
  ShadecodeStudent.sln
  Directory.Build.props
  README.md
  src/
    Shadecode.Student.App/          # WinUI 3 shell, pages, app lifecycle
    Shadecode.Student.Core/         # Domain models, use cases, contracts
    Shadecode.Student.Data/         # SQLite, migrations, repositories, outbox
    Shadecode.Student.Platform/     # Notifications, files, permissions, OS adapters
  tests/
    Shadecode.Student.Core.Tests/
    Shadecode.Student.Data.Tests/
  docs/
    WINDOWS_VERIFICATION.md
```

Keep platform services behind interfaces so domain and data behavior can be tested without a Windows UI session.

## Delivery stages

### W0 - Repository and toolchain baseline
- Confirm the current Windows project conventions and supported Windows minimum version.
- Pin the .NET SDK and Windows App SDK versions after checking the available build environment.
- Add the solution, build properties, app project, and test projects.
- Add Windows CI that restores, builds, and runs platform-independent tests.

### W1 - Native shell
- Create a WinUI 3 application with a real native window and navigation.
- Establish the visual system, app identity, theme, typography, icons, responsive window behavior, and keyboard navigation.
- Add shell destinations for Home, Learn, Courses, Study Plan, Past Papers, Exam Sim, Tasks, Focus, Timetable, Insights, and Settings.
- Clearly distinguish implemented screens from placeholders. No fake functionality.

### W2 - Local-first foundation
- Add SQLite migrations and durable repositories.
- Add a transactional outbox with stable operation IDs, idempotency keys, retry state, server revision, and conflict metadata.
- Persist student work before attempting network calls.
- Add restart/force-close recovery tests and schema migration tests.

### W3 - Identity and curriculum
- Implement authentication using the existing trusted backend contracts.
- Keep previously downloaded learning content and local work available after token expiry or loss of connectivity.
- Reuse the canonical curriculum, subject, lesson, and student identity contracts.

### W4 - Student-critical learning
- Deliver lesson catalogue and lesson reader, notes, progress, assessments, exam attempts and recovery, study planning, focus, timetable, and Cortex learning support.
- Keep each feature independently testable and genuinely usable offline when its data is present.

### W5 - Windows integration
- Add Windows notifications, file import/export, camera and microphone capture, printing, accessibility, scaling, keyboard shortcuts, and supported background work.
- Permission-denied and unsupported-device paths must be graceful.

### W6 - Distribution and verification
- Build and validate MSIX packages.
- Verify signing, install, launch, upgrade, rollback, uninstall, data retention, and clean reinstall behavior.
- Test offline launch, interrupted sync/download, duplicate delivery, conflicts, low disk space, and app termination during writes.
- Record actual Windows versions and hardware used. A successful CI build alone is not release verification.

## Definition of done

The Windows edition is not complete until it is a native application, stores student work durably, opens downloaded learning material offline, recovers after termination, synchronises safely, exposes native notifications and file workflows, passes accessibility and keyboard checks, and ships as a verified signed Windows package.

## Immediate implementation order

1. Inspect the current repository contracts and Windows build environment.
2. Establish the WinUI 3 solution and CI baseline on this branch.
3. Build the native shell and SQLite/outbox foundation before adding feature screens.
4. Keep Android work moving independently.
