# Windows study reminder service

## Current implementation status

Windows reminders currently have two delivery paths:

1. **In-app reminders:** local reminders are persisted and polled while Shadecode Student is running.
2. **Experimental closed-app reminders:** on Windows, the app registers a one-shot task with Windows Task Scheduler. When the signed-in user session is available, the task starts a PowerShell helper that uses `System.Windows.Forms.NotifyIcon` to show a notification-area balloon.

The Task Scheduler path is implemented in `WindowsScheduledReminderScheduler.kt` and is experimental. It is not the Store-native scheduled app-notification design described below, and it has not yet been verified on a real interactive Windows installation. Do not describe closed-app delivery as release-ready.

## Current Task Scheduler behavior and limitations

- Tasks use the current user's interactive logon and a limited run level.
- The task is configured with `StartWhenAvailable`, `AllowStartIfOnBatteries`, and `DontStopIfGoingOnBatteries`.
- The helper displays the reminder using the Windows notification-area balloon API, then writes a local delivery marker and unregisters the task.
- The task requires the user to be signed in. A powered-off device, sign-out, Windows notification suppression, policy restrictions, or notification-area behavior can prevent or delay delivery.
- `StartWhenAvailable` is not an exact-delivery guarantee.
- The notification helper runs PowerShell with execution-policy bypass for this app-owned local script. This is a security and supportability trade-off that must be reviewed before production release.
- The app retains its local reminder record if task registration fails. In-app polling remains the fallback while the app is open.
- Reminder task names are derived from a SHA-256 digest of learner and session identifiers. Raw identifiers are not used as task names.
- The helper payload contains the reminder title and a generic product subject. It is stored in the app's local data directory.

## Preferred production direction: Store-native scheduled notifications

The preferred production direction remains an MSIX-first implementation using Windows App SDK notifications, rather than a PowerShell/Task Scheduler helper.

Microsoft's documented scheduled-notification bridge uses:

- `Microsoft.Windows.AppNotifications` / `AppNotificationBuilder` to construct notification content.
- `Windows.UI.Notifications.ScheduledToastNotification` to represent a future notification.
- `ToastNotificationManager.CreateToastNotifier().AddToSchedule(...)` to schedule it.
- Opaque, deterministic tag/group values so the app can replace or cancel a pending notification without exposing learner or session identifiers.

This is a narrow use of the documented scheduling API, not a return to building new notification content with the legacy UWP API.

### Isolated implementation prototype

The first Store-native implementation prototype now lives in `platform/windows-notifications/`:

- A small .NET 10 x64 helper builds notification content with `AppNotificationBuilder` from Windows App SDK 2.7.2.
- It schedules and cancels through `ScheduledToastNotification` / `ToastNotificationManager`, matching Microsoft's documented bridge.
- The helper uses only opaque notification tags and a fixed `study` group. It accepts no learner or session identifiers.
- Its Windows App SDK runtime is configured for self-contained deployment so the packaged app does not depend on a separately installed runtime.
- Both Windows CI packaging workflows build the helper. The MSIX packager includes it under the app image and validates that the executable is present after unpacking.

This prototype is intentionally not yet called by the Kotlin reminder service. The existing Task Scheduler path remains the active delivery path until the helper compiles, packages, and passes package-identity scheduling/cancellation tests. It must also be tested on a real interactive Windows desktop before replacing the fallback.

References:

- https://learn.microsoft.com/en-us/windows/apps/develop/notifications/
- https://learn.microsoft.com/en-us/windows/apps/develop/notifications/app-notifications/app-notifications-dotnet
- https://learn.microsoft.com/en-us/windows/apps/develop/notifications/app-notifications/app-notifications-scheduled

Microsoft documents a limited delivery window for scheduled notifications. If the computer is off beyond that window, Windows may drop the notification. The app must therefore reconcile missed reminders on next launch rather than promise delivery after prolonged power-off.

## Data and privacy requirements

- Reminder records remain in the existing local learner-scoped store.
- Do not place learner IDs, session IDs, email addresses, or other account identifiers in task names, notification arguments, or OS metadata.
- OS notification content may show the session title because the learner explicitly requested a reminder. The production implementation must provide a clear control to disable OS notifications while retaining in-app reminders.
- Use the existing local locking and recoverable claim-token protocol when reconciling or delivering reminders.
- A failed scheduling operation must leave the local reminder pending and visible in the app.
- No cloud push service, Azure account, cloud reminder storage, or telemetry is required for local study reminders.
- Notification scheduling must be OFF until the learner explicitly opts in.

## Required verification before release

### Current Task Scheduler experiment

1. Build and test the Windows desktop app and MSIX package in CI.
2. On a real Windows 10/11 installation, schedule a reminder with the app open, then close the app and verify delivery while the user remains signed in.
3. Verify behavior after sleep/wake, sign-out/sign-in, and restart. Record which cases deliver, defer, or miss.
4. Verify cancellation and rescheduling remove or replace the corresponding task and payload.
5. Verify failed task registration leaves the local reminder intact and in-app fallback works.
6. Verify repeated app launches reconcile tasks idempotently and do not create duplicate notifications.
7. Verify notification display content, notification settings, and lock-screen privacy behavior.
8. Review the PowerShell helper and execution-policy approach before production use.

### Store-native production replacement

1. Register the app notification identity correctly for the MSIX package.
2. Verify clean installation, first-run registration, scheduling, display with the main app closed, cancellation, and rescheduling.
3. Verify notification preference defaults OFF and disabling it cancels OS schedules while preserving local reminders.
4. Verify upgrade and uninstall behavior on supported Windows versions.
5. Verify missed notifications are surfaced as overdue/missed on next launch, especially after power-off beyond the OS delivery window.

Until the interactive checks pass, the Task Scheduler path remains experimental. CI compilation and unit tests do not prove that Windows displays the notification in the user's session.
