# Shadecode Student for Windows

## Selected technology

The Windows client will use **Kotlin Multiplatform and Compose Multiplatform Desktop**. It will be a separately installable Windows desktop application, not a website wrapper.

The initial C#/WinUI 3 scaffold on this branch is superseded and must not receive feature work. We are consolidating on one Kotlin application foundation rather than maintaining two competing Windows clients.

## Platform boundaries

- Shared Kotlin: domain rules, learning contracts, Cortex interfaces, sync protocol and suitable Compose UI.
- Android: existing Jetpack Compose app, Room database, DataStore, WorkManager, Android notifications, permissions and device APIs.
- Windows: desktop windowing, keyboard-first navigation, Windows notifications, file workflows, printing, local persistence adapter and installer.
- Shared business rules must not force identical mobile and desktop interaction patterns.
- No WebView2, Electron, Tauri or hosted website runtime.

## Data safety

The Android Room database and its migrations remain authoritative for the existing Android client. The first KMP milestone must not rewrite, replace or migrate that database. Shared modules are introduced alongside the current app and adopted incrementally after tests.

## Build status

The Compose Multiplatform Windows target has **not yet been implemented or build-verified**. The current branch contains an earlier WinUI experiment that is superseded. Follow the [Windows implementation roadmap](../docs/roadmaps/WINDOWS_NATIVE_IMPLEMENTATION.md) for the staged migration and verification gates.
