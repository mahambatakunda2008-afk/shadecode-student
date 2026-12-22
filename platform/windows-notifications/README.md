# Windows scheduled notification bridge

This Windows-only helper implements the documented Store-packaged scheduling route and is called by the Kotlin reminder scheduler when it is included in the MSIX app image.

- Builds notification content with Windows App SDK `AppNotificationBuilder`.
- Schedules it through Windows' documented `ScheduledToastNotification` API.
- Uses an opaque 1–16 character tag and a fixed group. No learner or session identifiers enter Windows notification metadata.
- Replaces an existing schedule with the same tag and supports cancellation/listing.
- Has no network, push, cloud, or account dependency.
- Requires the app to run under its installed MSIX package identity for the Store-path acceptance test.

The five-minute Windows scheduled-notification delivery window means a notification can be dropped if the PC remains off beyond that window. Shadecode must reconcile overdue local reminders when it next starts.

The Kotlin scheduler uses the helper in the MSIX build. If the packaged helper cannot schedule, the reminder remains local and is still checked while the app runs. The PowerShell/Task Scheduler compatibility path is reserved for unpackaged builds where this helper is absent. CI must prove compilation and package inclusion; schedule registration/cancellation and interactive display still require Windows verification.
