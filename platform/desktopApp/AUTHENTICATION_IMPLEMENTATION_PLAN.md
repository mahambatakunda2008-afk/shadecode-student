# Windows authentication implementation plan

Status: DPAPI vault, Supabase session engine, packaged public Supabase configuration, native sign-in/session UI, authenticated learner profile/subject/lesson reads, native lesson reader and local progress persistence implemented; remote progress sync and fresh CI verification pending.

## Existing Android contract (source of truth)

The current Android client authenticates directly against the configured Supabase Auth endpoint:

1. `NativeApi.signIn(email, password)` submits the password-grant request to `/auth/v1/token?grant_type=password`.
2. The response parser requires a returned user and extracts the access token, refresh token, user ID and email.
3. `NativeStore` persists the session and keeps learner caches and pending operations scoped by user ID.
4. On an authentication failure during queued sync, `NativeSyncWorker` refreshes the session, checks that the same learner is still active, persists the rotated tokens, then retries the operation.
5. Sign-out removes credentials but deliberately retains account-scoped academic caches and queued work.

Relevant implementation:
- `android/app/src/main/java/com/shadecode/student/NativeApi.kt`
- `android/app/src/main/java/com/shadecode/student/NativeStore.kt`
- `android/app/src/main/java/com/shadecode/student/NativeSyncWorker.kt`
- `android/app/src/main/java/com/shadecode/student/MainActivity.kt`

## Security finding to carry forward

Android currently stores access and refresh tokens as string values in Preferences DataStore. DataStore provides durable app-private storage, but it is not itself an encryption layer. Windows must not copy that storage pattern or place credentials in the lesson/progress files.

The Windows implementation uses current-user Windows DPAPI through JNA, with interactive prompts disabled. `ProtectedCredentialVault` stores only the refresh token, learner ID and email in a versioned payload, protects the bytes before writing, and atomically replaces a ciphertext-only file separately from academic data. Access tokens remain memory-only. The implementation fails closed when protection or unprotection fails. There is no plaintext fallback. The test-only fake protector is explicitly not cryptographic; a Windows-only test exercises the real DPAPI API on the Windows runner.

## Windows implementation boundaries

- Implement `LearnerSessionProvider` in the desktop platform module; keep the shared contract free of platform APIs.
- Keep the Supabase HTTP client independent of Compose UI.
- Never persist the password.
- Persist only the minimum session material required for refresh, protected by the current Windows user.
- Keep access tokens in memory for requests; do not log tokens, passwords, request authorization headers or raw auth responses.
- On restore, read the protected session, refresh it when required, and verify the returned authenticated user ID before publishing `SignedIn`.
- When refresh rotates credentials, atomically replace the protected session only if the same account/session is still active. A stale refresh must not overwrite a newer sign-in or resurrect a signed-out account.
- On sign-out, clear in-memory credentials and delete the protected credential blob. Retain learner-scoped academic cache and pending work, matching the existing Android sign-out policy.
- Never accept a learner ID supplied by the UI as proof of authentication. The authenticated user ID must come from the validated Supabase response.
- Treat network unavailability, expired/revoked refresh credentials, missing configuration and unexpected responses as distinct unavailable states.

## Implementation completed in this milestone

- Added `WindowsDpapiCredentialProtector` using the JNA `Crypt32Util` current-user DPAPI functions with `CRYPTPROTECT_UI_FORBIDDEN`.
- Added `ProtectedCredentialVault` with bounded/versioned serialization, ciphertext-only temporary files, atomic replacement, corruption rejection and explicit clearing.
- Wired the vault into the desktop composition root only on Windows; the native sign-in UI restores sessions, signs in and signs out through the session provider.
- Added lifecycle tests for save/load, ciphertext-at-rest, corruption, replacement and clearing, plus a Windows-only real DPAPI round-trip test.

## Session engine implemented in this milestone

- Added an HTTPS-only Supabase Auth client for password and refresh grants. The desktop Gradle build packages only the public Supabase URL and anon/publishable key into a generated application resource, with Gradle-property and environment-variable inputs. The packaged app therefore does not depend on a developer shell having Next.js variables set. Runtime environment values may override the packaged values for development. The service-role key is never accepted or packaged.
- Added a platform-internal session provider. It keeps access tokens in memory, persists only refresh credentials through the DPAPI vault, and exposes only learner identity through the shared contract.
- Serialized restore, sign-in, sign-out and 401-triggered refresh so a late refresh cannot race past sign-out. If concurrent requests present an old rejected access token after another request has already refreshed, the provider returns the newer in-memory token rather than rotating credentials again.
- On restore, refreshed credentials are accepted only when the returned learner ID matches the stored learner. Rotated refresh credentials are saved only after identity validation.
- Network failures preserve the stored refresh credential for retry. Rejected refresh credentials are cleared and reported as expired. Invalid sign-in credentials have a distinct shared state.
- HTTP errors do not include raw response bodies, tokens or passwords in exception messages. The Supabase URL must be HTTPS.
- Added provider tests for sign-in, credential minimization, refresh rotation, stale 401 retries, network retry, expired credentials, account mismatch, sign-out, diagnostic redaction and HTTPS endpoint validation.

## Required tests and remaining implementation

1. Passwords are not persisted and never appear in diagnostics.
2. Protected credential round-trip works for the current Windows user.
3. Corrupt or undecryptable credential data fails closed and does not create a signed-in state.
4. A refresh response for a different user is rejected.
5. Rotated refresh credentials replace the prior protected record atomically.
6. A late refresh cannot overwrite a newer sign-in or restore a signed-out session.
7. Sign-out clears the credential record while preserving academic cache files.
8. HTTP errors do not leak authorization headers, tokens or raw response bodies.
9. Shared tests continue to verify that only learner identity crosses the shared boundary.

## Deliberately not included yet

- The sign-in UI restores the saved session on startup, accepts email/password, displays authenticated learner identity, and supports sign-out.
- `SupabaseDesktopLearningRepository` reads the signed-in learner's profile, selected subjects and lesson rows using the memory-only access token. Queries explicitly scope `profiles.id`, `subjects.user_id`, and `learn_lessons.user_id` to the authenticated learner, and the database RLS policies remain the final authorization boundary.
- A 401 response triggers one serialized refresh through the session provider and retries the request once. The repository never uses a service-role key.
- Readable lesson block payloads are written to the learner-scoped local lesson store. Unknown non-empty block types are preserved rather than discarded, so future lesson formats do not silently disappear.
- The current UI displays the profile summary, selected subjects, lesson catalogue and server-recorded progress percentage. If the network catalogue is unavailable, it lists cached lesson records for the authenticated learner.
- The shared `LocalLearningStore` contract now offers learner-scoped cached lesson listing with a default empty implementation for legacy platform adapters. Windows enumerates its binary lesson records, verifies embedded learner identity, skips corrupt files without hiding healthy records, and sorts by most recently cached.
- `DesktopLessonReader` parses the current and legacy lesson block fields used by Android, supports previous/next section navigation, restores the furthest known section, and saves section/completion progress locally.
- The same reader opens both online lesson payloads and cached lesson payloads after network failure. It preserves the remote progress floor so reopening a lesson does not move progress backwards.
- Remote progress writes, cross-device conflict handling, media rendering and queued synchronization remain outstanding.
- The packaged public Supabase configuration path has tests for packaged fallback, runtime override precedence, and missing-configuration fail-closed behavior.
- DPAPI and session-provider tests are authored but have not yet passed on the latest branch commit.
- No Android authentication refactor.
- No changes to production Supabase configuration, policies or user data.

The Android token-storage finding should be handled as a separate security-hardening change after a migration design is reviewed. Do not silently change the existing Android session format as part of this Windows foundation PR.
