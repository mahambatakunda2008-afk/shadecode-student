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

## Architecture boundaries

- Shared Kotlin domain logic and contracts live in `android/shared`.
- Android remains the existing Jetpack Compose app with Room, DataStore, WorkManager and Android device integrations.
- Windows has its own desktop UI, installer, local storage adapter, Windows notifications, file workflows, keyboard shortcuts and window integration.
- The first desktop shell is a foundation only. Placeholder destination screens are not represented as finished features.
- Existing Android Room data and migrations must not be rewritten as part of the initial Windows work.

## Build status

The desktop target has been added and awaits CI compilation and Windows packaging verification. It is not yet a release-ready client.
