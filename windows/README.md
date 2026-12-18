# Shadecode Student for Windows

The selected Windows client is a **Kotlin Multiplatform + Compose Multiplatform desktop application**. It is a JVM desktop program, packaged as Windows MSI and EXE installers.

It is not a web application, WebView2 wrapper, Electron shell or Tauri wrapper.

## Build

Run from the `android/` Gradle root:

```powershell
gradle :windowsApp:run
gradle :windowsApp:packageMsi
gradle :windowsApp:packageExe
```

Requires JDK 17 or later and the repository's Gradle 8.13 toolchain.

## Current implementation

- Native desktop sign-in uses the existing Supabase Auth password and refresh-token endpoints.
- The app accepts the Supabase project HTTPS URL and public anon key on first launch, or reads `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` from the process environment.
- No service-role key is embedded or requested. Supabase RLS remains the data authorization boundary.
- Windows session tokens are protected with the current Windows user's DPAPI profile.
- Each authenticated learner has a separate SQLite database under Windows LocalAppData.
- The Learn area reads the authenticated learner's profile, enrolled subjects and readable lesson blocks from the existing Supabase tables.
- Downloaded lessons and progress are available from local SQLite after the network is disconnected.
- The Tasks area supports creating, completing and deleting learner tasks entirely offline; task records persist across application restarts.
- The Study plan can register one-shot reminders with Windows Task Scheduler, so the app does not need to remain open. Reminders can be cancelled from the same session row.
- Windows reminders use an interactive-user scheduled task and a local PowerShell toast script. Windows may defer delivery while the PC is asleep or the user is signed out; Task Scheduler has minute-level trigger precision.
- The desktop process now assigns the stable `com.shadecode.student.desktop` AppUserModelID during startup, before Compose creates the first window. This gives the running app an explicit Windows process identity for taskbar grouping.
- The Windows MSI packaging pipeline now adds `System.AppUserModel.ID = com.shadecode.student.desktop` to its Start Menu shortcut through the Windows Installer `MsiShortcutProperty` table. The build script fails closed if it cannot identify exactly one Shadecode Student shortcut. The app's scheduled toast script still uses the PowerShell sender identity until the MSI is installed and real toast delivery is verified; the EXE installer path has not yet been proven to carry the shortcut property.
- Lesson progress is committed locally with a durable, account-scoped outbox operation in the same SQLite transaction.
- Supported lesson-progress outbox operations retry through the authenticated Supabase REST API. An operation is removed only after the server confirms the learner's lesson row was updated.
- Content refresh is learner-triggered after the initial download, avoiding a full lesson download every time the desktop app starts.
- Local-only lesson records are retained when remote lesson snapshots refresh.

## Architecture boundaries

- Shared Kotlin domain logic and contracts live in `android/shared`.
- Android remains the existing Jetpack Compose app with Room, DataStore, WorkManager and Android device integrations.
- Windows has its own desktop UI, installer, local storage adapter, Task Scheduler reminder adapter, file workflows, keyboard shortcuts and window integration.
- Other desktop destinations remain scaffolds; they are not represented as finished features.
- Existing Android Room data and migrations must not be rewritten as part of the initial Windows work.
- The Windows SQLite database is currently **not encrypted**. DPAPI protects the saved authentication session, not lesson content or the SQLite database itself.
- The current sync adapter intentionally supports lesson progress only. Unknown outbox operation types are retained, not silently discarded.
- Profile/subject onboarding, full profile editing, timetable, papers, assessments and Cortex still need native Windows implementations. The current reminder scheduler is not yet a complete notification-preferences or recurring-reminder system.

## Verification and release status

The Windows GitHub Actions workflow compiles the desktop target, runs JVM persistence and reminder-adapter tests, packages MSI and EXE installers, and retains generated packages as diagnostic artifacts even if the MSI notification-identity gate fails. A diagnostic artifact is not a release approval. The native Kotlin workflow also builds an installable debug APK and an unsigned releaseApk validation output; neither is a signed Android production release.

**Windows is not yet at web-capability parity.** The current navigation includes destinations that are still scaffolds, and the notification identity/install test remains an open release gate. See [the native platform parity audit](../docs/NATIVE_PLATFORM_PARITY_AUDIT_2026-12-18.md) for the cross-platform capability matrix and release acceptance requirements.

Reminder tests verify task registration commands and generated toast payloads with a controlled process runner; they do not execute Windows Task Scheduler or display a real toast. CI packaging is not a substitute for signing or a real-machine installation and usability test.

For a real Windows acceptance test, install the MSI or EXE, create a study session at least 12 minutes in the future, choose **Remind me**, close Shadecode Student, and confirm the toast appears near the scheduled time. Then schedule another session and choose **Cancel reminder**; verify that no toast appears. Repeat with the PC asleep and after sign-out/sign-in to document Windows delivery behavior.
