# Shadecode Student for Windows

This directory is the native Windows client for Shadecode Student / Cortex OS.

## Non-negotiable implementation choices

- C# + WinUI 3 + Windows App SDK.
- Native XAML UI and Windows application lifecycle.
- No WebView2, Electron, Tauri, or website wrapper.
- Offline-first local persistence and a durable sync outbox.
- Shared product contracts with Android and the web backend; platform-specific UI and OS adapters.
- Independently built, packaged, signed, tested, and released Windows application.

## Status

The Windows native track began on 2026-12-17. The solution scaffold and toolchain pinning are the first engineering tasks. Do not claim that a Windows app exists or is buildable until the solution and CI build have been verified on Windows.

See [the implementation roadmap](../docs/roadmaps/WINDOWS_NATIVE_IMPLEMENTATION.md) and [the cross-platform architecture](../docs/architecture/NATIVE_PLATFORM_ARCHITECTURE.md).

## Planned solution structure

```
ShadecodeStudent.sln
src/
  Shadecode.Student.App/
  Shadecode.Student.Core/
  Shadecode.Student.Data/
  Shadecode.Student.Platform/
tests/
  Shadecode.Student.Core.Tests/
  Shadecode.Student.Data.Tests/
docs/
  WINDOWS_VERIFICATION.md
```

The app project owns WinUI screens and lifecycle. Core owns domain contracts and use cases. Data owns SQLite, migrations, repositories, and the transactional outbox. Platform owns Windows-specific notifications, files, capture, printing, and permission adapters.
