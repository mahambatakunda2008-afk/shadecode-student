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
- Lesson progress is committed locally with a durable, account-scoped outbox operation in the same SQLite transaction.
- Supported lesson-progress outbox operations retry through the authenticated Supabase REST API. An operation is removed only after the server confirms the learner's lesson row was updated.
- Content refresh is learner-triggered after the initial download, avoiding a full lesson download every time the desktop app starts.
- Local-only lesson records are retained when remote lesson snapshots refresh.

## Architecture boundaries

- Shared Kotlin domain logic and contracts live in `android/shared`.
- Android remains the existing Jetpack Compose app with Room, DataStore, WorkManager and Android device integrations.
- Windows has its own desktop UI, installer, local storage adapter, Windows notifications, file workflows, keyboard shortcuts and window integration.
- Other desktop destinations remain scaffolds; they are not represented as finished features.
- Existing Android Room data and migrations must not be rewritten as part of the initial Windows work.
- The Windows SQLite database is currently **not encrypted**. DPAPI protects the saved authentication session, not lesson content or the SQLite database itself.
- The current sync adapter intentionally supports lesson progress only. Unknown outbox operation types are retained, not silently discarded.
- Profile/subject onboarding, full profile editing, timetable, papers, assessments, Cortex and notifications still need native Windows implementations.

## Verification

The Windows GitHub Actions workflow compiles the desktop target, runs JVM persistence tests, packages MSI and EXE installers, and uploads the resulting artifacts. CI packaging is not a substitute for signing or a real-machine installation and usability test.
