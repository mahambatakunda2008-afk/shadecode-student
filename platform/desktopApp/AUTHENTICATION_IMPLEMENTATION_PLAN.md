# Windows authentication implementation plan

Status: design checkpoint; no Windows credentials are stored yet.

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

The Windows implementation must use an operating-system-protected credential mechanism. The initial candidate is Windows DPAPI with user-scoped protection, with the encrypted credential blob kept separately from academic data. The implementation must fail closed when protection or unprotection fails. Do not add a plaintext fallback.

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

## Required tests before connecting the desktop UI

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

- No Windows sign-in form or live Supabase requests.
- No Windows credential persistence implementation.
- No Android authentication refactor.
- No changes to production Supabase configuration, policies or user data.

The Android token-storage finding should be handled as a separate security-hardening change after a migration design is reviewed. Do not silently change the existing Android session format as part of this Windows foundation PR.
