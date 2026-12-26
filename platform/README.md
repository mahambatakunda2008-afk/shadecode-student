# Shadecode Student native platform foundation

See [Windows feature parity and migration register](WINDOWS_FEATURE_PARITY.md) for current capability gaps, implementation order, and release gates.

This is the isolated Kotlin Multiplatform foundation for the native Windows client. It lives outside the existing Android Gradle build so the current Android app and release pipeline remain untouched.

## Projects

- `:shared`: Kotlin Multiplatform domain contracts compiled for JVM today, with common source sets and common tests.
- `:desktopApp`: native Compose Desktop application. On Windows it can produce MSI and EXE distributions.
- `FileLocalLearningStore`: Windows/JVM adapter for cached lessons and learner progress.
- `ProtectedCredentialVault`: DPAPI-backed Windows refresh-credential storage, separate from academic files.

## Windows distribution and Microsoft Store

The Windows release plan is Store-first: build a dedicated MSIX package from the Compose Desktop distributable, while retaining MSI/EXE outputs as a separate direct-distribution/testing lane. MSIX is not currently produced by the Compose packaging configuration; the Store package is a separate implementation and validation milestone.

Microsoft's current Partner Center onboarding flow has no developer registration fee for either Individual or Company accounts. Account type must match the publisher's legal status: Microsoft says an Individual account is for publishing unrelated to a business, while business publishing should use a Company account with the required verification. Shadecode is not yet incorporated, so do not create an Individual account merely as a workaround if the intended publisher is Shadecode as a business. Account creation and app reservation are deliberately not claimed as complete.

See [Windows Store distribution](WINDOWS_STORE_DISTRIBUTION.md) and [Windows study reminders](WINDOWS_REMINDER_SERVICE.md). The Store-first package identity is also the preferred foundation for scheduled Windows notifications. Scheduled app notifications can appear while the main app is closed, subject to Windows' documented five-minute delivery window; a computer powered off beyond that window can miss the notification.

## Windows local learning storage

The desktop adapter stores lesson and progress records below the application data directory supplied by the desktop app. Each record filename is a SHA-256 digest of the learner and lesson identifiers, so raw identifiers are not exposed in filenames and different learners cannot overwrite one another's records.

Writes are staged in the same directory and atomically replace the previous record when the filesystem supports atomic moves. Records use a small versioned binary format with length-prefixed UTF-8 strings, avoiding the 65 KB limit of Java's `writeUTF`. File operations run on the coroutine IO dispatcher. A malformed or unsupported record raises an error rather than silently being treated as absent.

This is local persistence only. The desktop composition root now initializes the adapter under `%LOCALAPPDATA%\\Shadecode\\Student` on Windows (falling back to the user's `AppData\\Local` directory if `LOCALAPPDATA` is absent). Other JVM platforms use `~/.local/share/Shadecode/Student`. The path resolver has tests for Windows environment, Windows fallback, and Linux fallback. The adapter is connected to the authenticated Windows lesson catalogue: downloaded lesson blocks are stored under the authenticated learner ID and lesson ID. The shared store contract now includes learner-scoped cached-lesson listing, and Windows can enumerate saved lessons after a network failure while skipping corrupt records and other learners' records. The native lesson reader now parses the same core block fields as Android (content, formulas, worked examples, steps, options and answers), supports section navigation, and saves progress locally. Cached lessons can be opened from the offline list after a network failure. The local store itself does not encrypt academic data; authentication is enforced by the session provider and caller, and authenticated remote lesson-progress synchronization and a durable pending-operation queue are now implemented, including exact-revision acknowledgement and one serialized 401 refresh/retry. Cross-device conflict resolution remains a separate acceptance item. Authentication secrets must never be stored in lesson files. Android continues to use its existing account-scoped Room and DataStore implementation; it should receive a separate adapter over those existing stores rather than a duplicate database.

## Learner authentication boundary

The shared module now defines `LearnerSessionProvider` and explicit session states (`Restoring`, `SignedOut`, `SignedIn`, and `Unavailable`). The shared contract exposes only a `LearnerIdentity`; it does not contain access tokens, refresh tokens, or passwords. Common tests cover the state model.

The desktop module now includes a `JdkSupabaseAuthClient` and `SupabaseDesktopSessionProvider` for the existing Supabase password and refresh grants. The provider serializes restore, sign-in, sign-out and unauthorized-request refresh with a mutex, validates the returned learner ID against the stored account during refresh, rotates the protected refresh credential only after that check, returns a newer in-memory access token when a concurrent request already refreshed it, retains credentials on network failure, and clears rejected/expired or identity-mismatched credentials. Access tokens remain platform-internal and memory-only; password and token-bearing types redact their generated string output. The endpoint must be HTTPS and the HTTP client never includes raw response bodies or credentials in its exception messages. Provider tests cover sign-in, restore/rotation, 401 refresh/stale retries, network retry, rejected refresh, identity mismatch, sign-out, secret redaction and invalid endpoint configuration. The native Windows shell now exposes sign-in, restores the protected session, displays learner identity, loads the learner's profile and selected subjects, retrieves readable lessons, and caches their block payloads locally. The repository uses the current learner's access token, scopes PostgREST queries by learner ID, retries one 401 after a serialized token refresh, and relies on Supabase RLS as the final authorization boundary. It never uses a service-role key. Authenticated remote lesson-progress writes and durable queued synchronization are implemented. Cross-device conflict resolution and a learner-visible conflict-recovery experience remain outstanding. The Android app retains its existing session implementation; a future adapter should bridge it to this contract without duplicating Android credential storage.

See [the Windows authentication implementation plan](desktopApp/AUTHENTICATION_IMPLEMENTATION_PLAN.md) for the traced Android flow, the credential-storage security finding, the Windows implementation boundaries and required tests. In particular, Android Preferences DataStore is durable app-private storage but is not itself an encryption layer; the Windows implementation must not copy that pattern.

## Build and public Supabase configuration

Requires JDK 17 and Gradle 8.13 or compatible installed Gradle. The desktop build packages the public Supabase project URL and anon/publishable key into a generated application resource, so an installed app does not depend on the developer's shell environment. Supply them through Gradle properties or the existing `NEXT_PUBLIC_` environment variables:

```powershell
cd platform
$env:NEXT_PUBLIC_SUPABASE_URL = "https://YOUR-PROJECT.supabase.co"
$env:NEXT_PUBLIC_SUPABASE_ANON_KEY = "YOUR-PUBLIC-ANON-OR-PUBLISHABLE-KEY"
gradle :shared:allTests
gradle :desktopApp:test
gradle :desktopApp:run
gradle :desktopApp:packageReleaseMsi :desktopApp:packageReleaseExe
```

Alternatively, pass `-PsupabaseUrl=... -PsupabaseAnonKey=...` to Gradle. Gradle properties take precedence over environment variables; at runtime, explicit environment values override the packaged defaults. These values are public client configuration, not secrets. Never place the Supabase service-role key or any privileged server credential in a desktop build. If the public values are missing, authentication fails closed rather than falling back to a privileged key.

## Re-running validation on the current branch

Both the repository CI workflow and Windows Native Foundation workflow now support manual runs. In GitHub, open **Actions**, select **CI** or **Windows Native Foundation**, choose **Run workflow**, and select `feat/windows-kmp-foundation`. Run both workflows after the latest branch commit. The CI workflow's main verification job runs TypeScript, lint, tests and build; database contract jobs remain scoped to their intended branches/events. The Windows workflow runs shared Kotlin tests, desktop storage tests, compilation and MSI/EXE packaging.

## Windows credential vault

`ProtectedCredentialVault` stores a versioned record containing only refresh credentials and learner identity. `WindowsDpapiCredentialProtector` uses current-user DPAPI with interactive prompts disabled. If DPAPI is unavailable or fails, the vault fails closed; there is no plaintext fallback. This protects the credential blob, not the rest of the local academic cache. The Windows CI test must pass its real DPAPI round trip before this adapter is treated as verified on Windows. The session provider uses HTTPS-only Supabase Auth requests, checks account identity before saving a rotated refresh token, and serializes sign-in/restore/sign-out to prevent stale refresh from reviving a signed-out session. See [the detailed authentication plan](desktopApp/AUTHENTICATION_IMPLEMENTATION_PLAN.md).

## Deliberate limits

This remains an incremental native-client foundation, not a feature-complete Windows client. The desktop shell now connects sign-in to authenticated profile, subject and lesson reads, and caches lesson payloads locally. The desktop client now syncs lesson progress through an authenticated, durable retry queue and includes local iCalendar import/export plus local in-app reminders. It still lacks full cross-device conflict resolution, Windows OS-level notifications/background delivery, broader file integration, and several learning workflows. Lesson media rendering (images/video/audio) is not yet implemented in the Windows reader. The displayed unknown connectivity state is a contract example, not a live network measurement. The main CI previously reported a TypeScript mock-type failure in `src/lib/ai-core/provider-attempt.test.ts`; the test-double typing has been adjusted, but a fresh main-CI run has not yet reported against the latest branch commit.

The existing Android app remains authoritative and unchanged. Future work must migrate one complete vertical slice at a time. No learner data or production service settings are touched by this module.

## Validation record

Windows Native Foundation workflow run #19 passed on an earlier foundation commit, before the authentication, packaged configuration and learner-data changes described above. It validates only the earlier shared Kotlin tests, local-storage tests, desktop compilation and packaging. No fresh workflow run has yet validated the current branch head; do not treat the current authentication or learner-data additions as compiled or tested until both CI and Windows Native Foundation pass on the latest commit.
