# Windows scheduled notification bridge

This Windows-only helper implements the Store-packaged scheduling route and is called by the Kotlin reminder scheduler when it is included in the MSIX app image.

- Builds toast XML with the Windows Runtime `Windows.Data.Xml.Dom.XmlDocument` API.
- Schedules and manages notifications with `Windows.UI.Notifications.ToastNotificationManager`, `ToastNotifier`, and `ScheduledToastNotification`. It does not currently use the Windows App SDK `AppNotificationBuilder` API.
- Uses an opaque 1–16 character tag and a fixed group. No learner or session identifiers enter Windows notification metadata.
- Replaces an existing schedule with the same tag and supports cancellation/listing.
- Has no network, push, cloud, or account dependency.
- Requires the app to run under its installed MSIX package identity for the Store-path acceptance test.

The five-minute Windows scheduled-notification delivery window means a notification can be dropped if the PC remains off beyond that window. Shadecode must reconcile overdue local reminders when it next starts.

The Kotlin scheduler uses the helper in the MSIX build. If the packaged helper cannot schedule, the reminder remains local and is still checked while the app runs. The PowerShell/Task Scheduler compatibility path is reserved for unpackaged builds where this helper is absent. Windows CI is configured to activate the hidden helper app entry by package identity and verify schedule registration/cancellation. Interactive display, notification settings and real-device sleep/wake behavior still require a real Windows desktop session.
