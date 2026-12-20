# Privacy Data-Flow Audit

**Audit date:** 2026-12-20  
**Scope:** Current repository paths and live Supabase project metadata/function source. Read-only inspection only.

## Executive findings

The current privacy notice at `public/privacy.html` is not accurate enough for release. In particular, its statement that ShadeCode does not share personal information with third parties conflicts with active external AI-provider and Firebase push integrations. The notice should not be rewritten until the full web/native speech, telemetry, analytics, and retention inventory is complete.

Account deletion is also not safe to implement as a single Auth-user delete. The live schema has no foreign key from `public.profiles` to `auth.users`, and no delete trigger on `auth.users` was found. Deleting an Auth identity therefore cannot be assumed to remove its profile. Only eight inspected tables reference `profiles.id` with ON DELETE CASCADE; many other tables store user identifiers without a direct profile FK and require an explicit ownership/retention decision.

## Confirmed external data flows

### AI learning generation

The active `native-learn-generate` Edge Function:
- authenticates the caller using Supabase Auth;
- reads the learner's curriculum profile, topic mastery and recent learner-brain events;
- calls Gemini through the shared REST adapter first;
- falls back to Groq and then OpenRouter when needed;
- uses the learner's prompt and supplied learning context to generate the requested learning material.

The health endpoint confirms Gemini, Groq and OpenRouter are the configured provider family and exposes the provider order. Configuration does not prove every request uses every provider. The code does confirm learner prompts/context may be sent to an external provider when generation occurs.

### Push notifications

The active `register-push-device` Edge Function stores `user_id`, `installation_id`, platform and FCM registration token in `push_device_tokens`.

The active `send-push-notification` function:
- reads the user's notification and notification preferences;
- loads their registered FCM tokens;
- exchanges a Firebase service-account assertion with Google's OAuth endpoint;
- sends each FCM token and a notification ID to Google's Firebase Cloud Messaging endpoint.

The push payload inspected contains the notification ID, not the notification title/body. Firebase/Google is nevertheless a third-party processor for device push delivery and the registration token is an identifier that must be disclosed.

The current sender CORS allow-origin is hard-coded to the old `https://shadecodestudent.vercel.app` domain. This is a migration follow-up, not proof of a privacy breach.

## Storage inventory

All four live buckets are private:
- `past-papers`: 58 objects, all with null `owner_id`; treat as shared product/content assets unless object-path review proves otherwise.
- `community-uploads-pending`: 0 objects.
- `shadecode-backups`: 0 objects.
- `teacher-media`: 0 objects.

No objects were deleted or modified. Because object ownership metadata is absent, account deletion must never bulk-delete objects from these buckets by user ID or bucket membership. Inspect upload paths, policies and application semantics before designing any user-owned object cleanup.

## Auth/profile deletion relationship

Live catalog inspection found:
- no public-schema foreign key referencing `auth.users`;
- no foreign key from `public.profiles` to `auth.users`;
- no delete trigger on `auth.users`;
- two insert triggers on `auth.users` create profile-related rows;
- eight tables reference `profiles.id` with ON DELETE CASCADE: `achievements`, `cortex_insights`, `exams`, `leaderboard_profile_projection`, `study_topics`, `subjects`, `tasks`, and `timetable`.

This means Auth deletion alone cannot be relied on to remove the profile or the many other user-linked records. The deletion worker must explicitly handle the profile and the full user-data inventory, preserve shared resources and shared institutional records, and only delete the Auth identity after all verified cleanup stages.

## Privacy notice corrections required after complete inventory

The current `public/privacy.html` says:
- optional profile name/email may be stored;
- anonymous usage statistics may be collected;
- personal information is not shared with third parties;
- users can request deletion;
- uninstalling stops all data collection.

The third-party sharing statement is too broad given AI generation and Firebase push. The uninstall statement is also misleading for server-held data and background services. The current Settings page inspected supports profile editing and sign-out but has no account-deletion control. No current account deletion API route was found at `src/app/api/account/delete/route.ts` or `src/app/api/account/deletion/route.ts`.

Before revising the policy, finish checking web/native speech processing, telemetry/Sentry, analytics, backup/retention, school/institution records, child/guardian handling, and all external processors. State only what the deployed product actually does.

## Next engineering gates

1. Complete table-by-table data ownership classification, including identity-bearing attribution columns and institutional/shared records.
2. Inspect Storage policies and upload/download paths; do not infer ownership from bucket names.
3. Inventory speech, telemetry, analytics and any additional external processors across web and native clients.
4. Design an idempotent deletion worker with recent-auth confirmation, request ownership, bounded leases, retries and manual-review state.
5. Build disposable two-account tests proving one user's deletion preserves another user's records and all shared assets.
6. Verify Auth deletion and profile deletion independently, then verify no owned rows/tokens remain.
7. Only then expose deletion in Web and native Settings and publish a corrected privacy notice.

## Safety boundary

This audit was read-only. No production rows, Auth users, Storage objects, migrations, settings or deployed functions were changed. No account deletion endpoint or user-facing deletion control was implemented.
