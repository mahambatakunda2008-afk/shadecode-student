# Shadecode Student native platform foundation

See [Windows feature parity and migration register](WINDOWS_FEATURE_PARITY.md) for current capability gaps, implementation order, and release gates.

This is the isolated Kotlin Multiplatform foundation for the native Windows client. It lives outside the existing Android Gradle build so the current Android app and release pipeline remain untouched.

## Projects

- `:shared`: Kotlin Multiplatform domain contracts compiled for JVM today, with common source sets and common tests.
- `:desktopApp`: native Compose Desktop application. On Windows it can produce MSI and EXE distributions.
- `FileLocalLearningStore`: Windows/JVM adapter for cached lessons and learner progress.
- `ProtectedCredentialVault`: DPAPI-backed Windows refresh-credential storage, separate from academic files.

## Windows distribution and Microsoft Store

The Windows release plan is Store-first: build a dedicated MSIX package from the Compose Desktop distributable, while retaining MSI/EXE outputs as a separate direct-distribution/testing lane. MSIX is produced and validated by a separate workflow, not by the Compose packaging configuration.

Microsoft Partner Center account type must match the publisher's legal status. Shadecode is not yet incorporated, so do not create an Individual account merely as a workaround if the intended publisher is Shadecode as a business. Account creation, app reservation, certification, and submission are not claimed as complete.

See [Windows Store distribution](WINDOWS_STORE_DISTRIBUTION.md), [Windows study reminders](WINDOWS_REMINDER_SERVICE.md), and the [Windows offline narration runtime contract](WINDOWS_NARRATION_RUNTIME.md). The Store-first package identity is also the preferred foundation for scheduled Windows notifications.

## Windows local learning storage

The desktop adapter stores lesson and progress records below the application data directory supplied by the desktop app. Each record filename is a SHA-256 digest of the learner and lesson identifiers, so raw identifiers are not exposed in filenames and different learners cannot overwrite one another's records.

Writes are staged in the same directory and atomically replace the previous record when the filesystem supports atomic moves. Records use a small versioned binary format with length-prefixed UTF-8 strings, avoiding the 65 KB limit of Java's `writeUTF`. File operations run on the coroutine IO dispatcher. A malformed or unsupported record raises an error rather than silently being treated as absent.

This is local persistence only. The desktop composition root initializes the adapter under `%LOCALAPPDATA%\\Shadecode\\Student` on Windows (falling back to the user's `AppData\\Local` directory if `LOCALAPPDATA` is absent). Other JVM platforms use `~/.local/share/Shadecode/Student`. The path resolver has tests for Windows environment, Windows fallback, and Linux fallback. The adapter is connected to the authenticated Windows lesson catalogue: downloaded lesson blocks are stored under the authenticated learner ID and lesson ID. The shared store contract includes learner-scoped cached-lesson listing, and Windows can enumerate saved lessons after a network failure while skipping corrupt records and other learners' records. The native lesson reader parses core block fields (content, formulas, worked examples, steps, options and answers), supports section navigation, and saves progress locally. Cached lessons can be opened from the offline list after a network failure. The local store itself does not encrypt academic data; authentication is enforced by the session provider and caller, and authenticated remote lesson-progress synchronization and a durable pending-operation queue are implemented, including exact-revision acknowledgement, serialized 401 refresh/retry, and queue re-reading after each acknowledgement so a newer coalesced progress snapshot can be delivered in the same sync run. Cross-device conflict resolution remains a separate acceptance item.

## Learner authentication boundary

The shared module defines `LearnerSessionProvider` and explicit session states (`Restoring`, `SignedOut`, `SignedIn`, and `Unavailable`). The shared contract exposes only a `LearnerIdentity`; it does not contain access tokens, refresh tokens, or passwords.

The desktop module includes a Supabase auth client and session provider for password and refresh grants. The provider serializes restore, sign-in, sign-out and unauthorized-request refresh with a mutex, validates the returned learner ID against the stored account during refresh, rotates the protected refresh credential only after that check, retains credentials on network failure, and clears rejected/expired or identity-mismatched credentials. Access tokens remain platform-internal and memory-only; password and token-bearing types redact their generated string output. The endpoint must be HTTPS and the HTTP client never includes raw response bodies or credentials in exception messages. The native Windows shell exposes sign-in, restores the protected session, displays learner identity, loads the learner's profile and selected subjects, retrieves readable lessons, and caches their block payloads locally. The repository uses the current learner's access token, scopes PostgREST queries by learner ID, retries one 401 after a serialized token refresh, and relies on Supabase RLS as the final authorization boundary. It never uses a service-role key. Android retains its existing session implementation; a future adapter should bridge it to this contract without duplicating Android credential storage.

See [the Windows authentication implementation plan](desktopApp/AUTHENTICATION_IMPLEMENTATION_PLAN.md) for the traced Android flow, the credential-storage security finding, the Windows implementation boundaries and required tests.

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

Alternatively, pass `-PsupabaseUrl=...` and `-PsupabaseAnonKey=...` to Gradle. Gradle properties take precedence over environment variables; at runtime, explicit environment values override packaged defaults. These values are public client configuration, not secrets. Never place the Supabase service-role key or any privileged server credential in a desktop build. If the public values are missing, authentication fails closed rather than falling back to a privileged key.

## Re-running validation

The repository CI, Android App, Android emulator, Windows Native Foundation, and Windows Store MSIX workflows can be inspected from the repository's Actions tab. Use the `feat/windows-kmp-foundation` branch when manually dispatching the native workflows.

## Deliberate limits

This remains an incremental native-client foundation, not a feature-complete Windows client. The desktop shell connects sign-in to authenticated profile, subject and lesson reads, caches lesson payloads locally, syncs lesson progress through an authenticated durable retry queue, and includes local iCalendar import/export plus local in-app reminders. It still lacks full cross-device conflict resolution, Windows OS-level notifications/background delivery, broader file integration, and several learning workflows. Lesson media rendering (images/video/audio) is not yet implemented in the Windows reader. The existing Android app remains authoritative and unchanged. Future work must migrate one complete vertical slice at a time. No learner data or production service settings are touched by this module.

## Validation record

Latest previously validated branch head: `aad6192c95a654f3057b8861a12cd05e01aacea4`. Current P1 source head at this checkpoint: `f39efa9946c0c05e4cdf016c536928997c9eb02c`.

- General CI run [#51931852909](https://github.com/mahambatakunda2008-afk/shadecode-student/actions/runs/51931852909): passed typecheck, lint, tests and production build on this head.
- Windows Store MSIX validation run [#51931853586](https://github.com/mahambatakunda2008-afk/shadecode-student/actions/runs/51931853586): passed package build and validation using a CI test identity. Artifact SHA-256: `e748f0ddcb52bc4646bcaf826c4e77065150b2481eb2f63860bb7f610e014916`. This is not a Partner Center submission package.
- Android App run [#51931852921](https://github.com/mahambatakunda2008-afk/shadecode-student/actions/runs/51931852921): Android unit tests and instrumentation-test compilation passed; emulator launch and signed release packaging were still in progress when this record was written.
- Android emulator run [#51931852900](https://github.com/mahambatakunda2008-afk/shadecode-student/actions/runs/51931852900): Android unit tests passed; debug APK build and emulator smoke test were still in progress when this record was written.
- Windows Native Foundation run [#51931853106](https://github.com/mahambatakunda2008-afk/shadecode-student/actions/runs/51931853106): shared Kotlin tests, Windows local-learning storage tests and desktop compilation passed; MSI/EXE packaging and subsequent MSIX smoke steps were still in progress when this record was written.
- The Android sync worker now re-reads the learner-scoped pending queue after each acknowledgement, so a newer coalesced progress snapshot is not stranded behind a stale one-shot queue snapshot. Commit: `aad6192c95a654f3057b8861a12cd05e01aacea4`.

CI results are time-specific. Re-check the linked runs before treating any in-progress job as passed. Hosted-runner package validation does not replace physical Windows or Android learner acceptance. This branch remains a draft PR and is not merged.


### P1 continuation update (2026-12-29)

The current P1 source head removes the duplicate Windows exam-attempt panel, restores cached lesson subject IDs and saved progress, removes the adjacent duplicate divider, stages the Store notification helper without modifying the original Compose app image, aligns reminder documentation with the implemented WinRT XML API, and makes exam conflict coordinator outcomes exhaustive.

These changes are committed on `feat/windows-kmp-foundation` and recorded in draft PR #717. **Validation is pending for this exact head**: the last successful Windows Native Foundation and Windows Store MSIX runs are for earlier commits, not this P1 batch. The GitHub connection did not trigger new Actions runs for the commits created through the repository API. Do not treat the earlier green runs as validation of the P1 changes.


### Windows offline narration engine core port (2026-12-29)

- Ported the isolated Sherpa CLI engine core, process runner, strict PCM16 WAV reader, voice-pack metadata model, and engine tests from the validated narration spike branch into the active Windows foundation branch.
- Extended the shared desktop narration capability contract to expose explicit per-language installed defaults. An implicit voice selection is accepted only when that language has an installed, explicitly declared default; otherwise narration fails closed.
- This is an engine-core integration step only. It does not install a runtime or production voice pack, provide playback controls, or connect the lesson reader. No CI/build/test pass is claimed for this port yet.
- Source head at this documentation checkpoint: `d582c13a127113dd7e4a60976d3f1c0826ff27ac`. Fresh Windows validation is required before treating the port as build-ready.


### Windows narration runtime integrity gate (2026-12-29)

- Added a fail-closed runtime verifier used by the Windows narration engine before it advertises offline capability.
- It checks the CLI executable's expected byte length, rejects symlinks, requires the exact two-DLL runtime dependency set, and verifies the pinned byte lengths and SHA-256 values of `onnxruntime.dll` and `onnxruntime_providers_shared.dll`.
- Added focused tests for accepted payloads, unexpected DLLs, modified DLLs, executable-size mismatch, and symlink rejection. The engine tests inject a lightweight fixture verifier so they remain independent of proprietary/large native binaries.
- The upstream archive SHA-256 remains the installer's required trust anchor. A learner-initiated installer and executable hash pin are still outstanding. No build or test run has been executed on this API-authored commit batch.


### Windows narration runtime installer core (2026-12-29)

- Added a Windows-only, explicit-consent installer for the pinned Sherpa-ONNX v2.0.4 archive. It verifies the exact archive byte length and SHA-256 before opening it.
- Uses Apache Commons Compress to stream the TAR.BZ2 archive, rejects absolute/traversal paths and link entries, extracts only the CLI plus the two required ONNX DLLs, checks exact file sizes, bounds total expansion, and rejects duplicate required entries.
- Writes a local runtime manifest including the archive pin and installed CLI SHA-256. The runtime verifier now checks that manifest and executable hash alongside the pinned DLL hashes.
- Installs under the per-user data directory into a versioned folder, then atomically updates the active-runtime pointer only after verification. Existing versions are preserved.
- Added tests for the explicit licence-consent gate and unsupported-platform gate. Full archive extraction, download interruption, rollback and Windows clean-machine tests remain pending. The installer is not yet connected to a learner-facing settings screen. No build or test run is claimed for this commit batch.

The Windows offline narration work now includes a metadata-only voice-pack production policy. A future pack must carry independent model and dataset provenance/licence records, checksums, attribution, redistribution and commercial-use permission, and explicit production approval. This does not add or approve any voice model; see [the narration runtime contract](WINDOWS_NARRATION_RUNTIME.md). Current-branch validation remains pending.



The Windows narration engine now gates every advertised voice on a production-eligible release record and exact SHA-256 matches for its model, tokens and lexicon files. The catalogue remains empty by default; no production voice assets or language packs are included. See [the narration runtime contract](WINDOWS_NARRATION_RUNTIME.md). This source change has not yet been validated on the current branch head.


### Signed voice-pack catalogue trust boundary (2026-12-29)
- Added a detached Ed25519 verifier that authenticates the exact bounded catalogue payload bytes before parsing, using an injected application trust store.
- Unknown keys, revoked keys, duplicate trust IDs, malformed envelopes and modified payloads fail closed. The payload limit is 2 MiB; Ed25519 signatures must be 64 bytes.
- No production signing key, private key, remote catalogue endpoint or voice pack is included. Production key custody, signing, rotation and emergency revocation must be established before a real trust key is shipped.
- This is a verifier primitive only. It is not yet connected to catalogue parsing, network retrieval, voice-pack installation or playback.
- Added ephemeral-key tests for valid signatures, tampering, unknown/revoked keys, malformed transport data and duplicate trust IDs. Current-head CI/build/test validation is still pending.


### Signed voice catalogue loader (2026-12-29)
- Connected the Ed25519 verifier to a strict version-1 JSON catalogue loader. The detached signature is checked against exact payload bytes before JSON parsing.
- Enforces bounded UTF-8 input, exact envelope/payload/release fields, schema version, release-count limit and the existing production approval filter. Duplicate release identities remain rejected by the catalogue.
- Tests cover authenticated loading, blocked-release filtering, tampering, unsupported schema, unknown fields, malformed UTF-8 and size limits.
- This is a byte-input loader only. No live endpoint, production key, network retrieval or voice-pack installation is configured. Current-head CI/build/test validation remains pending.


### Verified voice-pack installation core (2026-12-29)

- Added a consent-gated voice-pack asset installer for model, tokens and lexicon files.
- Requires a production-eligible release, HTTPS asset locations, bounded downloads and exact SHA-256 verification against the authenticated release metadata.
- Uses a fresh staging directory and versioned per-user installation path; other installed versions are preserved and failed staging is cleaned up.
- Added tests for licence consent, successful installation, asset tampering and non-HTTPS URL rejection.
- No catalogue endpoint, production signing key, voice asset URL or production voice is configured. The installer is not yet wired to engine pack discovery, learner-facing consent, playback or the lesson reader.
- Current-head compilation and test execution are pending. Do not treat this source addition as a tested or releasable narration feature.


### Versioned voice-pack engine integration (2026-12-29)

- Updated Windows narration engine discovery to consume the installer’s versioned `voice-packs/<id>/<version>/` layout.
- Requires the install manifest to match the approved release identity, language and all three asset hashes, then independently verifies model, tokens and lexicon bytes before advertising the voice.
- Rejects symlinked pack directories, manifests and assets.
- Updated engine test fixtures for the versioned install layout. The signed catalogue still has no remote endpoint, and learner-facing install/consent and playback controls remain outstanding.
- Current-head build and test execution remain pending. No validation pass is claimed.


- 2026-12-29 narration hardening follow-up: engine rejects symlinked model/tokens/lexicon assets, and installer rejects symlinked install roots before fetching. Regression tests added. Current-head validation remains pending.

- 2026-12-29: integrated an Offline narration status panel into the desktop app. It reflects engine capabilities and clearly distinguishes missing runtime from a runtime with no approved voice packs. The voice-library control remains disabled until signed catalogue metadata and licensed production voice releases are configured; no playback or downloads are claimed.


### Local offline narration playback pipeline (2026-12-29)

- Added a local PCM16 audio player that consumes ordered engine chunks and sends them to the JVM audio output line without writing playback audio to disk.
- The player validates chunk sequence, sample-rate consistency and the final-chunk marker, and closes its audio sink on completion or failure.
- An injectable sink enables tests without a physical audio device.
- This does not enable learner playback yet: the desktop app still has no configured production signing key, remote catalogue endpoint or approved production voice, and the voice-library control remains disabled. Current-head build and tests are pending; no pass is claimed.
- See [the Windows narration runtime contract](WINDOWS_NARRATION_RUNTIME.md).


### Windows lesson narration control (2026-12-29)

The native lesson reader now includes a per-section narration control connected to the local PCM16 audio player. It assembles a bounded request from the current teaching block and enables playback only when the engine exposes an installed default voice for a supported language. Stop/cancellation is wired to the playback session. The production catalogue remains empty, so the control is currently disabled with an explanatory status; no cloud or operating-system speech fallback is used. Section text preparation tests were added. Current-head build/test validation and physical Windows audio acceptance remain pending.


### Windows narration progress checkpoint (2026-12-30)

The Windows narration path now includes the signed catalogue verifier/loader, production-eligibility filtering, bounded HTTPS voice-pack installation, versioned pack discovery in the Sherpa engine, local PCM playback, and lesson-reader controls. The app still has no production catalogue endpoint, production trust key or approved production voice pack, so voice downloads and playback remain unavailable in the shipped configuration. The latest installer hardening checks the voice-pack root for symlinks before creating child paths and validates the install manifest as well as asset hashes. Current-head CI/build/test validation is pending; no pass is claimed. See [the narration runtime contract](WINDOWS_NARRATION_RUNTIME.md).


### Voice-pack installer concurrency checkpoint (2026-12-31)

The voice-pack installer serializes operations for the same pack ID across manager instances and validates an exact package shape: three expected assets plus the manifest, with no extra manifest keys. Regression tests cover concurrent install attempts and unexpected files. No build or test pass is claimed for this source checkpoint; current-head CI and Windows acceptance remain pending.


### Authenticated voice-pack asset descriptors (2026-12-31)

Signed catalogue releases now include the HTTPS URL and exact byte length for each model, tokens and lexicon asset. The installer requires transport locations to match those authenticated URLs and verifies exact signed byte lengths plus SHA-256 before activation. This closes the unsigned-download-location gap. Regression tests cover URL override and size mismatch rejection. No production endpoint, signing key or voice pack is configured; current-head build/test validation remains pending.


### Signed voice catalogue retrieval and cache (2026-12-31)

Added an injected HTTPS catalogue source with redirect rejection, timeouts, bounded streaming reads and strict HTTP 200 handling. The exact signed envelope is cached atomically only after the existing Ed25519 loader verifies and parses it; cached content is re-verified on every read and symlinked cache paths are rejected. The endpoint and trusted key remain application-supplied, with no production values configured. Regression tests cover tampering, invalid signatures, redirects, unsafe endpoints, size limits, absent configuration and symlink cache paths. Current-head build/test validation remains pending.


### Windows narration catalogue settings integration (2026-12-31)

- Connected the signed catalogue source to the learner-facing Windows narration settings panel through explicit dependency injection.
- The panel has distinct not-configured, loading, verified-ready and refresh-error states. A configured source re-verifies its cache on startup and refreshes only after the learner presses the refresh control; network work runs off the UI thread.
- Eligible releases and blocked metadata are displayed separately. Voice installation remains disabled and no release is installed from catalogue metadata alone.
- The shipped app intentionally injects no endpoint and an empty trust store. The panel clearly reports that the catalogue is not configured; no production key, endpoint or voice has been fabricated.
- Added status-state tests. Current-head compilation, test execution and Windows UI acceptance remain pending.


### Learner-facing narration licence review (2026-12-31)

- Eligible voice releases now show model licence, dataset licence, dataset provenance, attribution and the catalogue's redistribution/commercial-use declarations.
- Learners can open the source documents and must acknowledge model and dataset terms separately before the panel records a session-only review acknowledgement.
- The acknowledgement is not persisted and is explicitly not installation consent. Changing the release identity resets it.
- Voice installation remains disabled, including for eligible catalogue entries. No model assets are downloaded.
- Added a focused test for the independent acknowledgement gate. Current-head compilation, tests and Windows UI acceptance remain pending.


### Durable and revocable narration licence-review record (2026-12-31)

- Added a local-only record scoped to exact voice-pack ID/version and exact model/dataset licence and provenance URLs.
- Stores separate model and dataset acknowledgements, timestamp and acknowledged/withdrawn status. No learner identity, account ID, email or device ID is stored.
- Uses same-directory temporary files and atomic replacement; validates schema and release/document identity; rejects symlinked storage roots and record files.
- Learners can withdraw the saved review acknowledgement. Withdrawal is durable; a new review can be recorded later. New versions/document references do not inherit the old acknowledgement.
- This is review history, not legal consent or permission to download/install. Installation remains disabled. Current-head build, tests and Windows acceptance remain pending.


### Pre-download narration installation gate (2026-12-31)

- Added a gate that requires a fresh signed catalogue refresh for every eligibility check/install attempt; cache is never installation authority.
- Requires the exact release to be present in the fresh catalogue's production-eligible list and a local acknowledged review for the exact release and licence/provenance URLs.
- Derives asset URLs from signed metadata; the installer still verifies signed byte lengths and SHA-256 hashes before activation.
- Missing/invalid catalogue, blocked release, absent/withdrawn review or changed licence references fail closed before asset download.
- Added tests for unavailable catalogue, absent release, missing review, successful reviewed install, withdrawal and changed licence reference.
- Gate is not yet wired to a learner-facing install action. Production endpoint/trust key remain unconfigured; build/tests/Windows acceptance pending.


### Narration installation action wiring (2026-12-31)

- Added a per-release installation action to the Windows narration settings, connected to `VoicePackInstallationGate`; the gate remains the only intended route to the low-level installer.
- The action runs installation off the UI thread and reports the result. It relies on fresh signed-catalogue, exact review-record and asset-integrity checks.
- The shipped app explicitly sets `narrationInstallationEnabled = false`. The action is visible but disabled because no production signing key/endpoint is configured and engine runtime discovery/activation is not yet dynamic.
- Constructed the gate and installer in app services without inventing production trust configuration. No voice assets are downloaded. Build/tests/Windows acceptance pending.


### Verified narration inventory refresh (2026-12-31)

- Added synchronized `refreshInstalledVoicePacks` to the Windows Sherpa engine.
- Publishes immutable capability/path snapshots atomically, preventing synthesis from mixing pre-refresh capabilities with post-refresh pack paths.
- Re-discovers only exact eligible releases with one matching installed version directory, matching manifest and three verified non-symlink assets.
- Missing/tampered assets are removed from the next inventory; multiple installed versions fail closed as ambiguous.
- Added tests for discovery, removal refresh, ambiguous versions and asset tampering.
- This is an engine primitive only. The app still supplies no production catalogue trust or runtime profile source and does not call refresh after install. The UI install switch remains disabled. Build/tests/Windows acceptance pending.

### Signed Sherpa runtime profiles (catalogue schema v2, 2026-12-31)

- Signed release records now require an exact `runtimeProfile`: model/tokens/lexicon filenames, sample rate and speaker ID.
- The loader validates the profile only after signature verification, rejects missing/unknown fields and unsafe filenames, and rejects unsupported sample rates or negative speaker IDs.
- Advanced the signed catalogue schema to v2 so older payloads cannot be interpreted with guessed runtime defaults.
- Added a release-to-engine mapping and an engine refresh overload that derives runtime profiles from the same authenticated release records used for asset verification.
- Added tests for profile mapping and rejection of missing/unsafe metadata.
- No production values, key, endpoint or voice asset are configured. App-level refresh/removal lifecycle remains outstanding; installation stays disabled. Build/tests/Windows acceptance pending.

### Version-scoped voice-pack removal primitive (2026-12-31)

- Added `VoicePackInstallManager.remove(release)` under the existing per-pack installation mutex.
- Validates the selected ID/version path, rejects symlinked path components, and requires the exact manifest schema and release identity before deleting.
- Removes only the selected version and preserves other installed versions. Asset corruption can be cleaned up if the manifest still authenticates the selected identity; mismatched manifests fail closed.
- Added tests for version isolation and symlinked version-path rejection.
- No removal UI or app-level engine refresh is wired. Production trust is unconfigured and installation remains disabled. Build/tests/Windows acceptance pending.

### App-level narration install/remove lifecycle wiring (2026-12-31)

- Settings now apply a verified cached catalogue at startup and refresh the engine inventory after explicit catalogue refresh.
- After a successful install or removal, settings fetch a fresh signed catalogue and rebuild the engine's verified installed-voice snapshot. The UI reflects installed state and offers version-scoped removal.
- Removal goes through the gate and requires a fresh signed catalogue identity, but does not require the release to remain production-eligible. This lets learners clean up a withdrawn release safely.
- Signed runtime filenames are constrained to the installer's verified package layout (`model.onnx`, `tokens.txt`, `lexicon.txt`) to prevent a mismatch between downloaded file names and engine paths.
- Production endpoint/key/voice remain unconfigured and the action switch stays disabled. Build/tests/Windows acceptance pending.
