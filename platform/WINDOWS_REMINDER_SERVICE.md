# Windows study reminder service

## Status

Design decision recorded. The current Windows reminder implementation is local persistence plus in-app polling. It does not wake a closed application and must not be described as an operating-system reminder service.

This document defines the acceptance gate for extending it. No background task is registered by this design until the user explicitly enables the feature.

## Notification API

Use the Windows App SDK `Microsoft.Windows.AppNotifications.AppNotificationManager` for local notifications. Microsoft recommends this API for new desktop applications, including unpackaged Win32 applications. Do not build new functionality on the legacy UWP `ToastNotificationManager` API.

References:

- https://learn.microsoft.com/en-us/windows/apps/develop/notifications/
- https://learn.microsoft.com/en-us/windows/apps/develop/notifications/app-notifications/app-notifications-dotnet
- https://learn.microsoft.com/en-us/windows/windows-app-sdk/api/winrt/microsoft.windows.appnotifications.appnotificationmanager

The notification host must register before displaying notifications and must provide a stable Shadecode Student display identity and local icon. The host must handle activation safely or deliberately expose a notification with no unsupported navigation action.

## Background execution model

The background trigger must execute in the signed-in interactive user's context. Never register it as SYSTEM: an interactive notification must be associated with the learner's desktop session.

The trigger should invoke a small, versioned reminder-delivery entry point. It must not launch the full learning workspace or require a network connection. It must not transmit reminder data.

A single reconciled task is preferred over one task per reminder. The task wakes at the next due reminder; after processing, the service calculates and registers the next wake-up. This reduces stale task accumulation when reminders are edited or cancelled.

## Data and privacy rules

- Reminder records remain in the existing local learner-scoped store.
- Task names and command-line arguments must not contain titles, subjects, email addresses, learner IDs, or session IDs.
- The delivery host reads reminders from the local store and uses the same cross-process locking/atomic-claim protocol as the application.
- A reminder is claimed before display so multiple app instances cannot display it twice.
- A failed notification must not silently mark a reminder as delivered. Delivery state must distinguish claimed, displayed, and failed/retryable outcomes, or use a recoverable lease.
- No cloud push service, telemetry, or remote reminder storage is part of this feature.

## User controls and lifecycle

- Background delivery is OFF until the user opts in.
- Explain that Windows may suppress notifications through Focus Assist, app notification settings, battery saver, or policy.
- Enabling registers the task and validates its action path.
- Disabling removes the task and leaves local reminders intact.
- Uninstall removes the task and notification registration where supported.
- Startup reconciliation removes stale task versions and repairs a missing task only while the user preference remains enabled.
- If task registration fails, in-app reminders continue working and the UI reports the limitation.

## Required verification before release

1. Windows CI compiles and packages the notification host.
2. Unit tests cover safe task names/arguments, opt-in gating, enable/disable idempotency, stale-task reconciliation, and reminder rescheduling/cancellation.
3. Windows integration tests run the task under the current interactive user and verify a real notification appears while the main app is closed.
4. Tests verify duplicate delivery is prevented across app and helper processes.
5. Tests verify a failed notification remains retryable and does not lose the reminder.
6. Tests verify no reminder title or learner data appears in task metadata or process arguments.
7. Installer/uninstaller tests verify task lifecycle and notification registration cleanup.

Until all seven checks pass on Windows, the feature remains experimental and must not be presented as closed-app notification support.
