# Remote push notifications (FCM)

## Current state

Shadecode Student already supports local Android notifications through Android
NotificationManager and WorkManager. Those reminders work without Firebase.

Remote push is a separate capability. It is required for server-originated
announcements, exam results, lesson-ready events and other notifications while
the app is backgrounded or closed.

Firebase project identifiers have not yet been supplied to the Android build. Remote push therefore remains dormant until the matching Firebase apps and service-account credentials are configured.

Do not treat local WorkManager reminders as a substitute for remote push.

## Implemented groundwork (2026-12-15)

- Added and applied the `push_device_tokens` migration to the Shadecode Student Supabase project.
- Verified row-level security is enabled, authenticated users cannot read or write token rows directly, and the service role can manage them.
- Deployed `register-push-device` with JWT verification enabled. It authenticates the caller, derives the user ID from the verified session, and supports token registration/rotation and device unregistration. Raw tokens are not returned or logged.
- Added Firebase Messaging SDK, an optional programmatic Firebase initializer, a native messaging service, and authenticated token registration on sign-in/token refresh.
- Added canonical-notification fetch on data-message receipt. The client ignores push title/body payloads, fetches the stored notification by ID, applies the learner's global/category preferences, and opens the relevant native destination.
- Added and deployed `send-push-notification`, an internal-only FCM HTTP v1 sender. It accepts only a notification ID, reads the recipient and preferences from Supabase, skips notifications already read or expired before delivery, sends a data-only payload, and removes unregistered tokens.
- Added a durable `push_delivery_outbox`. An insert trigger queues each new in-app notification exactly once; atomic claims, leases, exponential retries and a dead-letter state protect delivery from worker overlap and transient failures.
- Added and deployed `dispatch-push-outbox`, protected by a random credential stored in Supabase Vault. Only its SHA-256 hash is stored in a service-role-only table.
- Corrected the exam-result producer to associate notifications with the claimed job's authenticated `user_id` rather than an undefined variable.
- Corrected the Firebase messaging service callback lifecycle: Firebase service callbacks are not broadcast receivers and cannot call `goAsync()`; the callbacks now perform their bounded IO work on an IO dispatcher.
- Added a remote-delivery activation gate. The scheduled worker leaves queued notifications untouched until Firebase credentials are configured and an operator explicitly enables delivery.
- Scheduled the dispatcher every minute with `pg_cron` and `pg_net`. The schedule and a manual invocation were verified; the manual invocation returned successfully with an empty queue.
- Connected the exam-completion outbox processor to create an idempotent `exam_result` notification after the result has been durably processed. The notification trigger automatically queues its push.
- Added and applied event-driven producers for generated lessons becoming ready, completed focus sessions (10+ minutes), achievement unlocks, new Cortex insights, newly created active study plans, and completed lesson quizzes. Each producer uses a stable deduplication key, a relevant in-app destination, and the canonical notification outbox.
- Added preference routing for the new `study_session`, `study_plan_ready`, and `lesson_progress` notification types. They respect the existing study-reminder and lesson-ready category controls.
- Added a scheduled re-engagement worker that scans onboarded learners inactive for at least 24 hours. It prioritizes resuming a partially completed lesson, then the learner's current daily-focus topic, then a gentle short-session suggestion. It uses each learner's stored timezone and quiet hours, caps retention reminders at three per rolling seven days, deduplicates to one per learner-local day, and expires stale nudges after 36 hours.
- The Android notification-preference client now stores the device's IANA timezone and initializes quiet hours to 21:00–08:00 local time. Engagement reminders follow the study-reminder preference; no extra category toggle is needed.
- Verified the first scheduled engagement run: it scanned 31 inactive learners and created 31 deduplicated retention notifications. All 31 corresponding push jobs remain safely queued because the Firebase activation gate is still off; a second invocation created no duplicates.
- The sender remains inactive until `FCM_SERVICE_ACCOUNT_JSON` is configured. Android token registration remains dormant until Firebase build configuration is supplied. No Firebase secrets or JSON config are committed.

## Target architecture

1. Android obtains an FCM registration token using Firebase Messaging.
2. Android registers or refreshes that token with an authenticated Supabase
   Edge Function. The function derives the learner identity from the verified
   Supabase access token. Never accept a client-supplied user ID as authority.
3. Supabase stores one token per app installation/device, associated with the
   authenticated learner. Token rotation updates the existing installation.
4. A server-side notification producer inserts the in-app notification. A database trigger places its ID in the durable push outbox; the scheduled dispatcher claims it and invokes FCM HTTP v1.
5. The push payload contains only a notification ID and a validated internal
   destination. The app loads the canonical notification from Supabase and
   routes into the relevant native screen.
6. Logout revokes/unlinks the installation token. Invalid/unregistered FCM
   tokens are removed server-side.

## Required Firebase setup

A project owner must create or select a Firebase project and register Android
application ID `com.shadecode.student`.

Required Android build environment (provided securely to the build, never committed):
- `FIREBASE_API_KEY`
- `FIREBASE_APPLICATION_ID`
- `FIREBASE_PROJECT_ID`
- `FIREBASE_MESSAGING_SENDER_ID`

Debug builds use a separate optional set of secrets:
- `FIREBASE_DEBUG_API_KEY`
- `FIREBASE_DEBUG_APPLICATION_ID`
- `FIREBASE_DEBUG_PROJECT_ID`
- `FIREBASE_DEBUG_MESSAGING_SENDER_ID`

The app initializes Firebase programmatically only when all four values for
the active build type are present. This avoids requiring a committed
`google-services.json` or applying the Google Services Gradle plugin. The
Firebase Messaging SDK and native `FirebaseMessagingService` are integrated.

The debug application ID has the `.debug` suffix. If debug builds are expected
to receive push independently, register `com.shadecode.student.debug` as a
separate Firebase Android app and use a matching debug configuration. Do not
reuse a mismatched package configuration.

## Required server configuration

Store the Firebase service-account JSON as a protected Supabase Edge Function
secret, not in source control, Android resources, BuildConfig, or client
preferences. The sender must use FCM HTTP v1 with short-lived OAuth access
tokens. Never ship a service-account private key or FCM server credential in
the Android application.

Recommended secret:
- `FCM_SERVICE_ACCOUNT_JSON`

The service account needs only the Firebase Cloud Messaging send permission
for the target project. Keep the Firebase project ID inside the protected
service-account configuration.

## Token storage and access rules

Recommended table: `public.push_device_tokens`

- `id uuid primary key`
- `user_id uuid not null references auth.users(id) on delete cascade`
- `installation_id text not null` (random app-install identifier, not a hardware ID)
- `platform text not null check (platform = 'android')`
- `fcm_token text not null`
- `updated_at timestamptz not null default now()`
- unique constraint on `installation_id`
- index on `user_id`

Enable RLS. Learners must not be able to read other users' tokens. Prefer
registration, rotation and revocation through an Edge Function that validates
the caller and uses service-role access server-side. Never expose service-role
credentials to Android. Do not log raw FCM tokens.

## Delivery rules

- Respect the learner's global and category notification preferences.
- Persist the in-app notification before attempting push delivery.
- Push failure must not delete the in-app notification.
- Use the notification ID as an idempotency/deduplication key.
- Send minimal, non-sensitive lock-screen text. Do not include marks, private
  teacher messages, or other sensitive content in push payloads.
- Validate destinations against an explicit allowlist. Never accept arbitrary
  URLs or external deep links from notification metadata.
- Remove tokens when FCM reports them as invalid or unregistered.
- Record delivery outcomes without recording raw tokens or credentials.

## Release checklist

- [ ] Firebase project selected and Android app registered.
- [ ] Production and debug package configurations match their app IDs.
- [ ] Firebase build variables supplied securely for the matching app ID.
- [x] Firebase Messaging SDK and native service added (awaiting configuration).
- [x] Authenticated token registration and token-refresh handling added.
- [x] Logout revocation wired through the native session store.
- [x] Supabase token table and RLS verified.
- [x] FCM HTTP v1 sender deployed with internal service-role authorization and stale-notification suppression.
- [x] Durable push outbox, trigger, retry handling and scheduled dispatcher deployed.
- [x] Activation gate prevents unconfigured push from consuming queued notifications.
- [x] Exam-result producer connected to notification creation.
- [x] Lesson-ready, quiz-completion, focus-session, achievement, Cortex-insight and study-plan event producers connected.
- [ ] `FCM_SERVICE_ACCOUNT_JSON` configured as a protected Supabase Edge Function secret.
- [ ] Enable `push_delivery_settings.enabled` only after Firebase and sender credentials are verified.
- [x] Scheduled behaviour-aware re-engagement nudges with learner-local quiet hours, local-day deduplication, and frequency caps.
- [x] Task deadlines and school announcements have canonical database sources and notification producers.
- [ ] Foreground, background, terminated, denied-permission and token-rotation
      behavior tested on a real Android device.
- [ ] Existing local reminders continue to work if FCM is unavailable.

## Important boundary

Until the Firebase project and its matching Android configuration exist, remote
push cannot be honestly marked operational. Local notifications remain active
and independent.


## Task deadline reminders

- The canonical `public.tasks` record now includes optional `due_date`, `description`, `completed_at`, and `updated_at` fields; the deadline is a date, not an inferred timestamp.
- The native Tasks screen accepts an optional ISO calendar date (`YYYY-MM-DD`), persists it with the task, preserves it in the offline create queue, and schedules a local 08:00 reminder in the device timezone for incomplete tasks.
- Completing a task cancels its local reminder. Refreshing the task list reconciles the device reminder schedule with canonical server state.
- A database scheduler runs every 30 minutes and creates one in-app `deadline` notification for each incomplete task due on the learner's local calendar day, after 08:00 and outside configured quiet hours. It respects global and deadline preferences, uses a stable task/date dedupe key, and automatically enqueues remote push delivery through the existing notification outbox.
- Remote push remains gated off until Firebase credentials and an end-to-end device delivery test are complete. Local Android reminders and in-app notifications do not depend on Firebase.


## Streak protection reminders

- A second 30-minute database scheduler checks the canonical Cortex streak record.
- If a learner has an active streak and studied yesterday but has not studied yet today, one gentle reminder is created from 18:00 in the learner's timezone, outside configured quiet hours.
- The reminder respects global and streak notification preferences, links directly to Focus, and deduplicates by learner and local calendar day.
- It does not send reminders for already-expired streaks or repeatedly notify the learner throughout the evening.


## School announcements and teacher feedback

- Added `public.school_announcements` as the canonical announcement record, scoped to an institution and optionally one class/group.
- Added `public.school_announcement_recipients` as a recipient snapshot with per-recipient delivery and read state. Membership changes after publication do not silently rewrite who originally received an announcement.
- Authenticated publishing is performed through `publish_school_announcement`. It checks active institution membership, permits institution-wide publishing only to administrators/staff, and permits group publishing to active teachers in that group (or institution administrators/staff).
- Recipients are selected from active institution/group memberships, excluding the publisher. The announcement notification is generated from the recipient snapshot, deduplicated per recipient, and expires after 30 days.
- Announcement read state is synchronized from the canonical in-app notification to the announcement recipient record.
- Added an event producer for `teacher_tutorial_reviews`. When a review is recorded, the tutorial author receives a private `teacher_feedback` notification with the review verdict and note, linked to the native Tutorials destination. Review notes are not included in FCM payloads; push carries only the notification ID.
- Both event producers create canonical in-app notifications first, which automatically enter the durable push outbox. The sender now maps `teacher_feedback` to the existing announcements preference category.
- The native notification center displays both announcement and teacher-feedback notifications. Announcement notifications open a native School Communication reader that loads only the signed-in learner's recipient-scoped announcements, supports full announcement detail, and synchronizes read state with the canonical notification. Publishing remains an Administration/Teacher Client responsibility and uses the authenticated database RPC.
