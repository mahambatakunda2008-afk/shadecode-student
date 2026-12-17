# Calendar, clock and reminder integration

Shadecode Student's calendar is a first-class, offline-capable planner. It should connect to the calendars and time services already available on Windows and Android, while keeping the learner's data usable when those services or the network are unavailable.

## Integration principles

1. **One local calendar, multiple sources.** Native Shadecode events, device calendars and subscribed cloud calendars appear in one agenda. Each event retains its source and external identifier.
2. **Use the operating system before adding another account login.** On Android, a Google Calendar account that is already synced to the device is normally available through Android's Calendar Provider after the learner grants permission. Do not ask for a second Google sign-in just to read that calendar.
3. **Offer direct cloud connections where the OS has no universal calendar provider.** Windows does not provide a universal, supported API that exposes every calendar account and its events to arbitrary desktop applications. Offer Google Calendar through Google's OAuth + Calendar API and Outlook/Microsoft 365 through Microsoft Graph OAuth. Keep iCalendar import/export as the provider-neutral bridge.
4. **Do not pretend the Windows Clock app is a general alarm API.** Use Windows system time/time-zone services and Shadecode's own reliable reminder scheduler with native Windows notifications. On Android use system time/time-zone services, AlarmManager or WorkManager as appropriate, and Android notifications. Respect exact-alarm and notification permissions.
5. **Local-first, consent-based sync.** External calendar access is opt-in, scoped to the required permissions, and revocable. Imported events are cached locally. Cloud changes sync when available; offline changes remain queued.
6. **Preserve event identity and provenance.** Store provider/source, external event ID, time zone, all-day state, update timestamp and sync status. Do not duplicate an event when importing the same external ID again.
7. **Time-zone correctness.** Persist instants plus the event's IANA time-zone ID. Render in the learner's chosen display zone. Handle daylight-saving transitions, travel and zone changes explicitly. All-day events are calendar dates, not midnight timestamps shifted across zones.

## Platform adapters

| Capability | Windows desktop | Android |
|---|---|---|
| Current clock and zone | JVM `java.time` backed by Windows system clock and zone | Android system clock and `ZoneId` |
| Existing device calendars | Import/export .ics; connect Google Calendar API and Outlook/Microsoft Graph directly | Android Calendar Provider (`CalendarContract`) can expose device-synced Google, Outlook and other account calendars with permission |
| Google Calendar | Google OAuth and Calendar API; no password collection | Prefer the already-synced device calendar; offer Google OAuth only when the learner wants a separate account connection |
| Outlook / Microsoft 365 | Microsoft Graph OAuth | Device Calendar Provider where the account is synced; Graph OAuth as an optional direct connector |
| Reminders | Native Windows notifications plus a durable scheduler; evaluate Task Scheduler/start-at-login recovery for reminders while the app is closed | AlarmManager for precise user-requested alarms where allowed; WorkManager for deferrable work; notification permission required |
| Interchange | RFC 5545 iCalendar (.ics) import/export | Share/import .ics and device calendar provider |
| Offline operation | SQLite calendar cache and durable reminder records | Local database/cache and OS scheduling |

## Clock, alarms and timers are distinct

- **Clock:** displays local time, selected time zones and date. It follows the operating system clock and zone.
- **Alarm:** a specific wall-clock time, optionally recurring. A missed alarm after shutdown/reboot must be detected and handled according to its configured policy.
- **Task reminder:** relative to a task deadline, with configurable lead time and snooze.
- **Study timer:** a duration-based focus session with pause/resume and completion handling. It must use a monotonic clock for elapsed duration so manual system-clock changes do not distort the timer.
- **Calendar event notification:** based on an event's start time and optional lead time.

## Delivery phases

1. Local SQLite event store and migration (implemented in the calendar foundation branch).
2. Native calendar UI and .ics parser/exporter, including recurrence and time-zone test cases.
3. Windows clock/time-zone display and durable reminder records; native Windows notification delivery and restart recovery.
4. Android Calendar Provider adapter, runtime permission UX, Android alarm/notification adapters.
5. Google Calendar OAuth/API and Microsoft Graph OAuth/API connectors, with incremental sync, conflict policy and disconnect/revoke controls.
6. Shared calendar/task/study-session views and cross-device sync after account-safe conflict handling is designed.

## Safety and correctness gates

- Never request or store a Google/Microsoft account password. Use OAuth and least-privilege scopes.
- Never silently write to an external calendar. Ask for explicit read/write access and identify which calendar will receive an event.
- Never claim a reminder is guaranteed while the app is closed until the relevant OS scheduling and reboot-recovery path has passed tests on a real device.
- Do not rely on the Windows Clock app being installed or exposing an undocumented API.
- Test daylight-saving gaps/overlaps, zone changes, duplicate imports, recurring events, deleted external events, permission revocation, offline edits and restart recovery.
