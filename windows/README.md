# Shadecode Student for Windows

This is the dedicated native Windows client for Shadecode Student / Cortex OS.

## Native technology

- C# and WinUI 3 using the Windows App SDK.
- .NET 10 LTS, pinned in the repository root `global.json`.
- Windows App SDK 2.7.2 stable.
- Native XAML window and NavigationView. No WebView2, Electron, Tauri, or hosted website runtime.
- A separate platform-independent Core project.
- Windows-targeted development and verification are required. Linux CI may validate portable Core code, but cannot certify the WinUI application.

## Open and build

Open `ShadecodeStudent.sln` in Visual Studio on Windows with the WinUI / Windows App SDK workload installed, or run:

```powershell
dotnet restore .\windows\ShadecodeStudent.sln
dotnet build .\windows\ShadecodeStudent.sln -c Debug
```

The initial project is configured as an unpackaged development app. MSIX packaging, signing, and update verification are later release milestones, not yet implemented.

## Current status

The first native shell is scaffolded: application lifecycle, main window, NavigationView destinations, and the Core navigation enum. Feature pages currently identify themselves as planned; they are not represented as finished features. The app has not yet been built or run on Windows, so the scaffold is **not yet build-verified**.

## Planned solution structure

```
ShadecodeStudent.sln
src/
  Shadecode.Student.App/       # WinUI 3 shell, pages, app lifecycle
  Shadecode.Student.Core/      # Domain models, use cases, contracts
  Shadecode.Student.Data/      # SQLite, migrations, repositories, outbox
  Shadecode.Student.Platform/  # Windows notifications, files, permissions
tests/
  Shadecode.Student.Core.Tests/
  Shadecode.Student.Data.Tests/
docs/
  WINDOWS_VERIFICATION.md
```

The app project owns WinUI screens and lifecycle. Core owns domain contracts and use cases. Data owns SQLite, migrations, repositories, and the transactional outbox. Platform owns Windows-specific notifications, files, capture, printing, and permission adapters.

See [the implementation roadmap](../docs/roadmaps/WINDOWS_NATIVE_IMPLEMENTATION.md) and [the cross-platform architecture](../docs/architecture/NATIVE_PLATFORM_ARCHITECTURE.md).
