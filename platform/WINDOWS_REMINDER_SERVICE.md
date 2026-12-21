# Windows study reminder service

## Status

The current implementation is local persistence plus in-app polling. It does not currently deliver reminders while the app is closed.

**Chosen direction: Store-first MSIX plus scheduled local app notifications.** Do not start with a Task Scheduler helper. Windows documents a scheduled app-notification API that can deliver a notification while the app is not running, which is a smaller and more reliable first step for ordinary study reminders.

See [the Windows Store distribution plan](WINDOWS_STORE_DISTRIBUTION.md) for the package identity, build and release gates.

## Notification APIs

Use the Windows App SDK `Microsoft.Windows.AppNotifications.AppNotificationManager` to register the app and build notification content. For future delivery, use the documented scheduled-notification bridge:

- Build the payload with `AppNotificationBuilder`.
- Create a `ScheduledToastNotification` from the payload.
- Schedule it through `ToastNotificationManager.CreateToastNotifier().AddToSchedule(...)`.
- Use opaque, deterministic tag/group values so the app can replace or cancel an existing scheduled notification without exposing learner IDs or session IDs.

Microsoft's current scheduled-notification guidance explicitly combines `Microsoft.Windows.AppNotifications` for content with `Windows.UI.Notifications` for scheduling. This is a narrow use of the scheduling API, not a return to building new notification content on the legacy UWP API.

References:

- https://learn.microsoft.com/en-us/windows/apps/develop/notifications/
- https://learn.microsoft.com/en-us/windows/apps/develop/notifications/app-notifications/app-notifications-dotnet
- https://learn.microsoft.com/en-us/windows/apps/develop/notifications/app-notifications/app-notifications-scheduled

## Delivery behavior and limits

A scheduled app notification can appear while the main application is not running. Windows documents a five-minute delivery window. If the computer is off during that window and remains off for longer than five minutes, Windows may drop the notification.

Therefore:

- Do not promise reminders will appear after the computer has been powered off for a long period.
- On app startup, reconcile scheduled notifications against the local reminder store.
- Surface overdue reminders as missed/reminder summaries on next launch.
- If a reminder was cancelled, rescheduled or completed, remove/replace the corresponding scheduled OS notification.
- If the app is uninstalled, Windows removes the app's notification identity and its scheduled notifications with the package lifecycle.
- If stronger delivery guarantees after long sleep/power-off are later required, assess an MSIX background task with a time trigger separately. Do not assume a time trigger is exact or unrestricted; test its actual scheduling behavior and execution limits.

## Data and privacy rules

- Reminder records remain in the existing local learner-scoped store.
- No title, subject, email address, learner ID or session ID is placed in package/task metadata or notification arguments.
- OS notification content may show the session title because the learner explicitly requested a reminder. Provide a clear control to disable OS notifications and continue in-app reminders.
- Use the existing local locking and recoverable claim-token protocol when reconciling or delivering reminders.
- A failed scheduling operation must leave the local reminder pending and visible in the app.
- No cloud push service, Azure account, cloud reminder storage or telemetry is part of local study reminders.
- Notification scheduling is OFF until the learner explicitly opts in.

## User controls and lifecycle

- Explain that Windows notification settings, Focus Assist, Do Not Disturb, battery/power state and user policy can suppress or delay notifications.
- Enabling notification delivery registers the app and schedules existing eligible reminders.
- Disabling notification delivery cancels the app's scheduled reminders but leaves the local reminder records intact.
- Rescheduling/cancelling/completing a study session updates the corresponding OS schedule.
- Startup reconciliation repairs missing schedules only when the learner's preference remains enabled.
- If OS scheduling is unavailable, in-app reminders continue and the UI reports the limitation without deleting reminder data.

## Required verification before release

1. Windows CI builds the MSIX package with the correct reserved identity.
2. Notification registration and first-run setup work on a clean Store-style MSIX installation.
3. A scheduled notification appears with the main app closed and Windows still running.
4. Reschedule and cancel operations replace/remove the matching pending OS notification.
5. A failed scheduling operation does not mark the local reminder delivered or lose the reminder.
6. Reconciliation is idempotent across repeated app launches and concurrent app instances.
7. Notification preference defaults OFF and disabling it cancels OS schedules while preserving local reminders.
8. A computer powered off beyond the documented delivery window is handled as missed on next launch, not described as guaranteed delivery.
9. Upgrade and uninstall behavior are tested on Windows 10/11 versions supported by the package.
10. Notification display content and lock-screen privacy behavior are tested and disclosed.

Until these checks pass on real Windows installations, the feature remains experimental and must not be presented as verified closed-app reminder delivery.
