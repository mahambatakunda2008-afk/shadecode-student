# ADR 0002: Native Windows client technology

- Status: Accepted for implementation
- Date: 2026-12-20
- Scope: Shadecode Student native Windows desktop client.

## Context

The repository currently contains only `windows/ShadecodeStudent.sln`. It references two missing .NET projects under `src/ Shadecode.Student.*`; those project files and directories do not exist. The solution cannot currently build and is not a usable foundation.

The existing Android client is Kotlin with Jetpack Compose. The repository's Windows calendar/time integration specification already describes Windows clock/time-zone handling through the JVM `java.time` APIs and calls for a native desktop reminder scheduler and Windows notifications. The wider product direction requires a real Windows desktop application, not a WebView wrapper or a dependency on the Student website.

## Decision

Build the Windows desktop client with **Kotlin/JVM and Compose Multiplatform Desktop**.

Create a Gradle-based desktop application under `windows/` and a platform-neutral Kotlin/JVM domain module for Cortex contracts and shared business rules. The Android app should consume the same domain module where technically compatible, rather than maintaining independent implementations of the same contract rules.

The Windows application must use native platform adapters for:
- secure credential storage;
- local database and file access;
- notifications and reminder scheduling;
- system clock and time-zone APIs;
- connectivity and offline-state detection;
- file import/export and supported OS integrations.

Compose Desktop is the UI toolkit, not a permission to wrap the web application. No WebView is used for the main product experience.

## Why this choice

- Kotlin is already the Android implementation language and Compose is already in use.
- A Kotlin/JVM shared domain module allows contract validation and non-UI logic to be reused without first converting the entire Android app to Kotlin Multiplatform.
- Compose Desktop provides a native desktop window and desktop input/accessibility model while keeping the UI technology aligned with Android.
- The JVM provides mature time, concurrency, persistence and networking APIs.
- This avoids reviving the currently broken .NET solution with an unrelated second application stack.

## Implementation constraints

- Target a supported LTS JVM and Windows x64 first. ARM64 can be added after dependencies and packaging are verified.
- Keep UI, domain logic and OS adapters in separate modules.
- Keep the shared domain module free of Android, Windows UI and browser dependencies.
- Reuse the versioned JSON contract fixtures as the cross-language source of truth.
- Do not put provider credentials, service-role keys or privileged secrets in the desktop binary.
- Keep local data available offline under the documented account/local-data policy.
- Windows remote Cortex requests use the canonical authenticated Intelligence Fabric service described in ADR 0001. The desktop app must not call the Student website API.
- Package and sign an installable Windows distribution only after clean-machine installation, update, uninstall, offline launch and notification tests pass.

## Migration

1. Add a Gradle settings/build structure under `windows/` and a launchable Compose Desktop shell.
2. Add a shared Kotlin/JVM domain module for v1 request/response/error types and their validation.
3. Make Android consume the shared domain module, preserving its current UI and local inference runtime.
4. Add Windows authentication, local storage and offline shell.
5. Integrate the canonical Cortex service and local model capability reporting.
6. Implement calendar, clock, reminders, native notifications and file integrations in separately tested adapters.
7. Add Windows packaging, signing and clean-machine smoke tests.
8. Retire the stale .NET solution only after the new desktop build is verified and repository references have been updated.

## Exit criteria

- A clean checkout builds the Windows application with documented commands.
- The application launches as a desktop app without a browser or Student website.
- Shared Kotlin contract tests pass on both Android and Windows.
- Core shell, local data and supported local Cortex capabilities work offline.
- Authentication, remote inference, provenance and rate limits use the canonical service.
- Windows notifications and reminder recovery are tested on Windows, not inferred from JVM unit tests.
