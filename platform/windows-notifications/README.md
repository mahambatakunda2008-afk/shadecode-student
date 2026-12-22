# Windows scheduled notification bridge

This isolated Windows-only helper proves the documented Store-packaged scheduling route before the Kotlin app is switched over.

- Builds notification content with Windows App SDK `AppNotificationBuilder`.
- Schedules it through Windows' documented `ScheduledToastNotification` API.
- Uses an opaque 1–16 character tag and a fixed group. No learner or session identifiers enter Windows notification metadata.
- Replaces an existing schedule with the same tag and supports cancellation/listing.
- Has no network, push, cloud, or account dependency.
- Requires the app to run under its installed MSIX package identity for the Store-path acceptance test.

The five-minute Windows scheduled-notification delivery window means a notification can be dropped if the PC remains off beyond that window. Shadecode must reconcile overdue local reminders when it next starts.

This is a prototype bridge, not yet wired into the Kotlin reminder scheduler. CI should prove compilation, package inclusion, schedule registration and cancellation before integration. Interactive notification display and click behavior still require a real Windows desktop session.
