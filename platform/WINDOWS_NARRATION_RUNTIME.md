# Windows offline narration runtime contract

**Status:** pinned CI-proven runtime candidate; consent-gated installer core implemented, UI integration and redistribution review remain pending.
**Decision date:** 2026-12-29
**Target:** Windows x64, Sherpa-ONNX CLI, offline synthesis only.

## Verified upstream payload

The isolated Windows runtime spike established this exact upstream archive:

- Upstream release: [sherpa-onnx v2.0.4](https://github.com/k2-fsa/sherpa-onnx/releases/tag/v2.0.4)
- Archive: `sherpa-onnx-v2.0.4-win-x64-shared-MT-Release.tar.bz2`
- Archive size: `33,731,595` bytes
- Archive SHA-256: `111d4a471e049b65137bef589837f4fdcab4d4732cc4e4a7f2412f16063d41bc`
- Verified CLI: `bin/sherpa-onnx-offline-tts.exe`
- CLI size observed in the audit: `3,115,008` bytes
- Verified model inference path: local CLI subprocess. Direct C API and C++ API model creation crashed with Windows access violation `0xC0000005` on this pinned package and must not be used by the desktop app.

The four DLLs in the upstream `lib/` directory were independently hashed in CI:

| File | Bytes | SHA-256 |
|---|---:|---|
| `sherpa-onnx-c-api.dll` | 5,864,960 | `31e8f5556639c8688dee865499f7684f40751bf4b7ffbc506bfdd5d1181991e4` |
| `sherpa-onnx-cxx-api.dll` | 846,848 | `2d5fe0c4ce08d9ef5d605580fa59d0a0bc0cb1b504ab1b65d50b2ab3efe98cee` |
| `onnxruntime.dll` | 17,799,168 | `7f66f939a881baf4f46a2216496798edf4a1429878b646d12674aa62f27d8a25` |
| `onnxruntime_providers_shared.dll` | 104,960 | `551d0e1fe4c227d8542314ba718d52f4379e0c7bfe729a37c59833a884e27b4d` |

The audit's exact DLL-set check and Windows native-load/export test passed in the isolated runtime workflow. The CLI also initialized the pinned CI-only LJSpeech test model and produced a non-silent mono PCM16 WAV. The test voice is not a production voice and must not be bundled.

## Application install layout

The eventual installer must be an explicit learner-initiated optional download. It must:

1. Download only the pinned upstream archive over HTTPS.
2. Verify exact archive byte length and SHA-256 before extraction.
3. Extract into a fresh staging directory using path traversal and symbolic-link protections.
4. Confirm the expected CLI and dependency files exist; reject unexpected or missing files.
5. Verify the four DLL sizes and hashes above before accepting the runtime.
6. Stage the CLI and its verified dependency closure into a versioned per-user directory under `%LOCALAPPDATA%/Shadecode/Student/speech-engine/windows-x64`. The runtime audit identifies the CLI's immediate ONNX DLL dependencies as `onnxruntime.dll` and `onnxruntime_providers_shared.dll`; keep them adjacent to the executable.
7. Write a local runtime manifest recording upstream version, archive hash, installed file hashes, installation time and licence/notice locations.
8. Atomically activate the verified version. Preserve the previous working version until the new version passes a launch/smoke check; rollback on failure.
9. Re-verify installed files before execution. Do not elevate privileges or write to the application install directory.
10. Remove staging files on success, failure or cancellation.

The desktop engine currently expects a normalized runtime directory containing `sherpa-onnx-offline-tts.exe`, `onnxruntime.dll` and `onnxruntime_providers_shared.dll`. `WindowsSherpaRuntimeInstaller` now downloads the pinned archive, verifies its exact byte length and SHA-256 before extraction, rejects unsafe TAR paths and link entries, extracts only the three required files with strict size limits, writes an installer manifest containing the executable SHA-256, verifies the staged runtime, and atomically activates a versioned per-user installation. Installation requires an explicit runtime-licence acceptance argument and is restricted to Windows. The previous version is preserved because new versions are installed into a separate versioned directory. The active pointer is updated only after verification.

## Redistribution and licence gate

The upstream project identifies Sherpa-ONNX as Apache-2.0, but the inspected archive did not contain a complete per-file notice inventory. Before redistributing runtime binaries, the release must include the authoritative upstream licence and all applicable ONNX Runtime notices. Record the source URLs and exact versions in the installed manifest and include notices in the app's legal/about surface.

Runtime permission is separate from model permission. Every model, tokens file, lexicon, phonemizer, sample and source recording requires its own provenance and licence review. The pinned LJSpeech model is a CI-only fixture. Piper Lessac medium is explicitly excluded from commercial evaluation without separate written permission because its underlying dataset licence is research-only.

No Shona, isiNdebele, Zimbabwean English or code-switching voice pack is approved by this document. Do not infer language support from model filenames or generic multilingual labels.

## Required tests before enabling installation

- Archive size/hash mismatch, interrupted download and retry.
- ZIP/TAR path traversal, absolute paths, symlinks, duplicate paths, oversized expansion and unexpected entries.
- DLL filename-set, byte-length and SHA-256 mismatch.
- Missing CLI/dependency, corrupted install manifest and modified installed binary.
- Atomic activation, rollback, concurrent install lock, uninstall and cancellation cleanup.
- Launch and actual synthesis on a clean Windows x64 machine without developer tools or separately installed speech packages.
- Fully offline synthesis after installation, with no network fallback.
- MSI, EXE and MSIX install/upgrade/uninstall validation.
- Cold start, real-time factor, peak RAM, disk footprint and physical-device playback.

The installer core is not yet connected to a learner-facing settings flow. The runtime licence and notices still need to be surfaced for informed acceptance, and a clean Windows test must exercise download, extraction, rollback, cancellation and the active pointer. A successful archive download, unit test, DLL load or hosted CI run alone is not a release-ready narration feature.

## Evidence source

The detailed source audit and CI run references are maintained on the isolated narration spike branch in `docs/architecture/SHERPA_ONNX_WINDOWS_RUNTIME_DEPENDENCY_AUDIT_2026-12-27.md` and `docs/architecture/WINDOWS_SHADECODE_AUDIO_RUNTIME_PLAN_2026-12-26.md`. This contract records the verified pins on the active Windows foundation branch; it does not claim that the installer, voice-pack approval, playback or lesson integration is implemented.

## Voice-pack production approval contract (2026-12-29)

The desktop foundation now includes `DesktopNarrationVoicePackRelease`, a metadata-only policy record for future voice-pack releases. It requires independent model and dataset licence details, HTTPS provenance links, model/tokens SHA-256 values, attribution, redistribution permission, commercial-use permission and an explicit production approval. Its validator reports blockers and fails closed until every gate is satisfied.

This is policy groundwork, not a voice catalogue or a downloadable model. No voice assets are bundled, no language is advertised as supported, and no Shona, isiNdebele or Zimbabwean English pack is approved by this change. The runtime installer consent does not grant permission to use or redistribute a voice model. The release-policy tests have been added but still require execution on the current branch head.



## Metadata-only voice catalogue foundation (2026-12-29)

The desktop module now includes `DesktopNarrationVoicePackCatalogue`. It filters candidate release records through the production approval policy, rejects duplicate ID/version identities, exposes blocked candidates with explicit reasons for diagnostics, and returns selectable releases in deterministic language/ID/version order. The catalogue is intentionally empty by default: no voice is advertised until a future trusted catalogue loader supplies a fully eligible release record. This is not a signed remote catalogue, downloader, installed-pack verifier or playback integration. Tests cover the empty state, filtering, diagnostics and duplicate rejection; current-head execution remains pending.


### Engine enforcement of voice-pack approval (2026-12-29)

The Windows Sherpa engine now requires a production-eligible release record for every installed voice it advertises. It matches the approved release ID, language tag and VITS format, then verifies the installed model and tokens SHA-256 values against that record before exposing the pack through runtime capabilities. Missing, blocked, mismatched or modified packs are omitted and cannot be selected. This closes the previous gap where callers could pass arbitrary local voice-pack metadata directly to the engine. The lexicon is still required to exist but is not yet independently checksum-pinned; a future release manifest must add that before production voice installation is enabled. Tests now include an unapproved-pack rejection case. Current-head compilation and test execution remain pending.


### Lexicon integrity gate (2026-12-29)

The voice-pack release record now requires a lexicon SHA-256 in addition to model and tokens hashes. Before a pack is advertised, the Windows engine hashes all three installed assets and requires exact matches to the production-eligible release record. A modified lexicon therefore removes the pack from runtime capabilities, just like a modified model or tokens file. Regression coverage includes a tampered-lexicon fixture and malformed/missing lexicon checksum metadata. This remains source-level implementation; current-head build/test execution is pending. A signed catalogue and trusted installation flow are still required before any production pack can be distributed.


### Signed voice-catalogue trust boundary (2026-12-29)

The desktop module now has an Ed25519 detached-signature verifier for future voice-pack catalogue transport envelopes. It verifies the exact bounded payload bytes before any parser is allowed to consume them, uses an injected application trust store, rejects unknown or revoked keys and duplicate key IDs, and fails closed for malformed transport data. The payload is capped at 2 MiB and signatures must be exactly 64 bytes.

No production signing key, private key, remote catalogue URL, or approved voice pack is included. A production public key must be added only through a separately reviewed application release after the private-key custody, signing operation, rotation and emergency-revocation process are established. The catalogue format parser must consume the authenticated bytes directly; it must not parse and re-serialize JSON before verification. The verifier is a trust primitive only and is not yet wired to a network loader or installer. Tests use ephemeral keys generated at runtime and do not establish a production trust identity.


### Authenticated catalogue loading format (2026-12-29)

The desktop module now includes `SignedVoicePackCatalogueLoader`, which accepts a bounded UTF-8 JSON transport envelope containing `keyId`, `payloadBase64` and `signatureBase64`. It decodes the envelope, verifies the detached Ed25519 signature over the exact payload bytes, and only then parses the authenticated payload. The signed payload uses schema version 1 and contains a releases array. Every release must provide the complete model/dataset provenance, licence, attribution, redistribution/commercial permission, approval and SHA-256 metadata required by the existing policy record.

The parser rejects malformed UTF-8, trailing JSON content, unknown or missing fields, unsupported schema versions, oversized envelopes/payloads and more than 200 release records. The existing catalogue then filters blocked records and rejects duplicate ID/version identities. Tests cover a valid signed catalogue, production eligibility filtering, tampering, unsupported schema, unknown fields, malformed UTF-8 and size limits. The loader currently consumes supplied bytes only: no production signing key, remote endpoint, network fetch, or voice-pack download is configured. Current-head compilation and test execution remain pending.


### Verified voice-pack installation core (2026-12-29)

Added `VoicePackInstallManager` for three individually pinned assets: model, tokens and lexicon. Installation requires explicit model/dataset licence acceptance and a production-eligible release record. Asset transport locations must be absolute HTTPS URLs without embedded credentials or fragments; redirects are disabled. Downloads are bounded by per-asset limits, must complete successfully, and are checked against the SHA-256 values in the authenticated release record before staging can be activated.

Assets are written into a fresh staging directory, verified again, and moved into a versioned per-user pack directory. Existing other versions are preserved. A failed or cancelled installation cleans its staging directory. The manager does not invent or configure a catalogue endpoint, signing key or voice asset URL. The caller must supply transport locations for a release already obtained from the authenticated catalogue; the signed release hashes remain the content-integrity authority.

This is installer-core groundwork only. It is not yet connected to the signed catalogue network source, installed-pack discovery/activation in the narration engine, learner-facing licence UI, playback or lesson reader. Same-version replacement, rollback UX, concurrent-install locking, removal, and clean Windows acceptance remain outstanding. New tests cover consent-before-fetch, successful three-asset verification, checksum rejection/cleanup and HTTPS enforcement. Current-head compilation and test execution remain pending.


### Engine integration with versioned installed packs (2026-12-29)

The Windows narration engine now resolves approved voice packs from the install manager's versioned layout: `voice-packs/<id>/<version>/`. Before advertising a pack, it checks the local install manifest against the exact approved release identity, language and three asset hashes, then independently hashes the model, tokens and lexicon files. Symlinked pack directories, manifests and assets are rejected. This aligns engine discovery with the installer output and prevents an arbitrary folder with matching filenames from being treated as installed.

The engine still receives its approved release records and local voice metadata from its caller. The signed catalogue is not yet fetched from a remote endpoint, and there is no learner-facing install/consent flow or playback UI. Current-head compilation and tests remain pending.


### Voice-pack filesystem hardening (2026-12-29)

- Corrected the engine's asset-file guard so symbolic links are rejected explicitly; a symlink no longer passes because it points to a regular file.
- Added an engine regression test that creates a symlink to byte-identical model data and verifies the pack is not advertised.
- The installer now rejects a symbolic-link installation root or pack root before any asset fetch. Added a regression test proving the fetch callback is not invoked.
- These are source and test additions only. Current-head CI/build/test results are not yet available; do not treat them as passed.


### Desktop learner-facing status panel (2026-12-29)

- The desktop app now constructs the Windows Sherpa narration engine against its app-managed runtime and voice-pack directories and exposes a learner-facing **Offline narration** status panel.
- The panel reports runtime availability, installed voice count and supported languages from the engine capability snapshot. It does not claim that narration is ready when no eligible voice pack is installed.
- No voice catalogue endpoint, production signing key or approved production voice is currently configured. The voice-library control therefore remains disabled; the panel does not download assets, collect licence acceptance or attempt playback.
- Added unit coverage for missing-runtime, runtime-without-approved-voices and installed-language status states.
- This is an honest integration/status milestone, not a completed narration feature. Voice selection, licence review, download flow, audio playback and end-to-end verification remain outstanding.


### Local PCM playback pipeline (2026-12-29)

- Added `DesktopNarrationAudioPlayer`, which collects the engine's mono PCM16 chunks and writes them to the local Java Sound output line. Audio is played directly from memory; no rendered WAV is retained by the playback layer.
- The player checks contiguous sequence numbers, a stable sample rate, and the presence of a final chunk before reporting completion. Samples are converted explicitly to little-endian PCM16 bytes.
- The audio sink is injectable, allowing ordering, byte conversion, unsupported-voice gating and cleanup tests to run without a physical sound device.

- Device writes are split into 1 KiB pieces with cancellation checks between writes, limiting the amount of PCM handed to a potentially back-pressured audio line per blocking call. A coroutine-cancellation test verifies that an active sink is closed; cancellation while the native audio device itself is blocked still requires physical Windows verification.
- Sink cleanup runs in a `finally` block on normal completion and failures. A real Windows audio-device test, cancellation under a blocked device write, and physical playback acceptance remain outstanding.
- This is a playback pipeline primitive only. The app still configures an empty production voice catalogue, so the learner-facing panel cannot start narration and no voice can currently be selected or installed. No cloud or OS speech fallback is introduced.
- Added unit tests for ordered playback, PCM byte order, sequence gaps, sample-rate changes, missing final chunks and unsupported requests. Current-head compilation and test execution are pending; no pass is claimed.


### Lesson-reader playback control wiring (2026-12-29)

- Connected the existing local PCM16 playback player to the Windows lesson reader through a per-section **Listen to this section** control.
- The reader builds a bounded narration request from the current section's heading, teaching text, formula, worked example, steps and explanation. The request is capped at the engine's 12,000-character limit.
- Playback is enabled only when the engine advertises an installed default voice for a supported language. With the current empty production catalogue, the control remains disabled and explains why; it does not fall back to Windows OS speech or a cloud provider.
- When enabled by a future approved installation, playback runs in a coroutine and exposes a stop action. The audio player owns and closes the output sink when playback finishes, fails or is cancelled.
- Added focused tests for section text assembly, omission of empty fields and the request-length bound.
- This wires the learner experience to the playback pipeline but does not create a usable voice catalogue. No approved production voice or language is configured. Current-head compile/test validation and physical Windows audio acceptance remain pending.


### Voice-pack root symlink rejection (2026-12-29)

- Engine discovery now rejects a symbolic-link voice-pack root before resolving any pack ID/version beneath it. Previously, child-level checks did not protect against a symlink at the configured root itself.
- Added a regression test that moves a fixture pack directory behind a symlinked root and verifies the voice is not advertised.
- This is a source-level security hardening change. Current-head compilation and test execution are still required; no pass is claimed.


### Voice-pack installation hardening checkpoint (2026-12-30)

- The installer now checks the configured voice-pack root for a symbolic link before creating the per-pack directory. This avoids following a redirected root and creating files outside the intended app-data tree before rejecting it.
- The installer now verifies the voice-pack.properties manifest identity, language and three pinned hashes as part of its own installed-pack check, rather than checking only the asset bytes. This prevents a damaged or mismatched manifest from being treated as an already-valid installation.
- Added regression coverage that verifies a symlinked root is rejected without creating the pack directory in its target, and that a manifest with a mismatched pack identity fails verification.
- Changes are committed on feat/windows-kmp-foundation in commits 99bd59612ce5fc0c79efb5c1d12adad71f3163cf and 9f886cb91cf73ef65cc566ee9111bf2a663566a6.
- Current-head GitHub Actions lookup returned no workflow runs for the latest commit. Compilation, tests and Windows acceptance remain unverified for this checkpoint.


### Concurrent-install and package-shape hardening (2026-12-31)

- Added a process-wide per-pack coroutine mutex so independent installer instances cannot race while installing/updating the same voice-pack ID. Different pack IDs can still install independently.
- Install verification now requires the exact expected directory contents (model, tokens, lexicon and manifest) and exact manifest key set. Unexpected files or extra manifest fields make the installation invalid.
- Added regression tests for concurrent manager instances targeting the same pack and for unexpected files in an otherwise valid installation.
- Commits: 4cdf84b4f82ebfb3c576c8c22e50b6e461b1009f and c807f9f77948aef4efc15ad3a9c5ded59fad666e.
- These are source/test changes only. No current-head Actions run is available; compile/test validation and Windows filesystem acceptance remain pending.


### Signed asset descriptors and installer binding (2026-12-31)

Signed release records now carry an HTTPS URL and exact byte length for each model, tokens and lexicon asset, alongside each SHA-256 digest. The policy rejects unsafe URLs and missing, zero or over-limit sizes. The signed loader requires all six descriptor fields. The installer requires supplied transport locations to exactly match the authenticated URLs, then checks exact byte length and SHA-256 before activation. Tests cover URL override and signed-size mismatch rejection. This is a source/test change only; current-head compilation and tests remain pending. No production endpoint, signing key or approved voice pack is configured.


### Signed catalogue retrieval and verified cache (2026-12-31)

Added `VoicePackCatalogueSource` as an injected retrieval boundary. The application must supply both the HTTPS endpoint and a separately reviewed verifier/trust store; this repository configures neither a production endpoint nor a production public key. Retrieval disables redirects, accepts only HTTP 200, applies connect/read timeouts and a 3 MiB streaming response bound, and rejects a declared Content-Length that exceeds the bound or disagrees with the received bytes. The response is passed to `SignedVoicePackCatalogueLoader`; only after signature verification and strict parsing succeed is the original envelope written to a sibling temporary file, re-verified, and atomically moved into the cache. Cached envelopes are bounded and re-verified on every load. Cache paths containing symbolic links are rejected. Tests cover successful refresh/cache, cache tampering, invalid signatures, redirects, unsafe endpoints, oversized responses, missing endpoint and symlink cache rejection. Current-head compilation and test execution remain pending; this is not production endpoint/key configuration.


## Learner-facing catalogue status panel (2026-12-31)

The Windows narration settings panel now accepts an injected `VoicePackCatalogueSource`. When an endpoint and reviewed trust store are supplied by a future application release, the panel re-verifies any cached envelope on startup and offers an explicit refresh action. It displays eligible release metadata and blocked-release reasons separately. Refresh work runs on the IO dispatcher; failed refreshes leave the last verified cache untouched and show a bounded, non-sensitive message.

The current application wiring deliberately supplies **no endpoint and an empty trust store**. The UI therefore reports that the catalogue is not configured and keeps refresh disabled. This is intentional: no production public key, private signing key, endpoint or production voice is being invented or embedded. Voice installation remains disabled even when metadata is displayed; the production trust release, legal review and explicit model-licence consent UI are still required. Current-head compilation, automated tests and Windows UI acceptance remain pending.


## Learner-facing voice licence review (2026-12-31)

Eligible signed-catalogue entries now expose a separate review panel for model licence, dataset licence and dataset provenance. The learner can open each HTTPS source, inspect the model licence summary, redistribution/commercial-use declarations and required attribution, then acknowledge the model and dataset terms independently. Both acknowledgements are required before the panel records a session-only review acknowledgement.

This is deliberately **not installation consent** and is not persisted as a legal record. Changing the release identity resets the acknowledgement. The installation control remains disabled for every catalogue state, including eligible metadata, until production trust, independent legal review, approved voice assets and a separately reviewed durable consent/install flow are shipped. No model assets are downloaded by this panel. Current-head compilation, UI interaction tests and Windows acceptance remain pending.


## Durable, revocable licence-review record (2026-12-31)

The Windows narration settings persist a minimal local review record for an exact voice-pack ID/version and the exact model-licence, dataset-licence and provenance URLs. It records two independent acknowledgement flags, a timestamp and acknowledged/withdrawn status. It stores no learner name, account ID, email, document contents or device identifier. Records are stored in the per-user Shadecode Student data directory, written through a same-directory temporary file and atomic replacement, and rejected if the record or storage root is a symbolic link or if the schema, release identity or document references do not match.

The learner can withdraw the saved review acknowledgement from the same panel. Withdrawal is durable; a later review can be recorded again. A changed release version or changed document references does not inherit the previous acknowledgement. This record documents review only: it is not legal consent, does not establish rights, and does not enable installation or downloads. Installation remains disabled. Current-head compilation, tests and Windows filesystem acceptance remain pending.


## Pre-download voice-pack installation gate (2026-12-31)

A dedicated `VoicePackInstallationGate` is now the intended application entry point for installation. Each eligibility check and install attempt requires a fresh catalogue refresh through the signed catalogue provider; cached catalogue data is deliberately not accepted as installation authorization. The candidate must appear in the freshly verified catalogue's production-eligible release list, and the local review store must contain an `ACKNOWLEDGED` record for the exact ID/version and exact model/dataset licence and provenance URLs, with both acknowledgement flags true.

The gate derives all three asset URLs from the signed release record and passes those locations to the existing installer, which still verifies exact sizes and SHA-256 hashes before activation. Catalogue refresh errors, missing/blocked releases, missing or malformed review records, changed licence documents and withdrawn acknowledgements fail closed before the first asset fetch. A focused test suite covers these denial paths and the allowed path.

Important boundary: this gate does not yet create a learner-facing install action and is not wired into the shipped app. The production catalogue endpoint and signing trust store remain unconfigured; therefore no real release can currently pass the gate in the shipped build. The low-level installer remains an internal implementation detail and must only be invoked through this gate. Build, tests and Windows acceptance are pending.


## Narration installation action and release switch (2026-12-31)

The Windows narration settings now render a per-release install action connected to `VoicePackInstallationGate`. If deliberately enabled in a future release, the action runs the gate on the IO dispatcher, reports success/failure, and rechecks the fresh signed catalogue, exact-release local review and all asset hashes before download. It does not accept caller-supplied asset URLs.

The shipped application explicitly injects `narrationInstallationEnabled = false`. The button is therefore visible but disabled, with an explanation that production signing trust and runtime activation/discovery are not released. The application constructs the gate and installer, but it does not configure an endpoint or trusted key. In addition, the narration engine currently starts with empty approved release/voice lists; simply downloading a pack would not make it available for playback. Both production trust configuration and a reviewed engine refresh/activation lifecycle are required before flipping the release switch. No production endpoint, key or voice assets have been added. Build, tests and Windows acceptance remain pending.


## Verified narration inventory refresh (2026-12-31)

The Windows Sherpa engine now supports an explicit, synchronized `refreshInstalledVoicePacks` operation. It rebuilds an immutable inventory snapshot and publishes capabilities and resolved asset paths together, so a synthesis request sees one consistent inventory even if a refresh happens concurrently.

Refresh accepts voice runtime profiles and authenticated release records from its caller. For each profile, it requires exactly one matching installed version directory, a production-eligible release, a matching manifest and non-symlink model/tokens/lexicon files whose SHA-256 values match the release. Missing, changed or removed assets disappear from the next capability snapshot. Multiple installed versions of the same pack are treated as ambiguous and are not advertised until a version-selection policy is defined. Tests cover initial discovery, refresh after removal, ambiguous versions and tampered assets.

This is the engine-side activation primitive, not yet the complete application lifecycle. The shipped app still starts with empty profile/release collections, the signed catalogue has no production endpoint/key, and no approved runtime profile source currently maps signed catalogue entries to Sherpa-specific sample-rate/speaker metadata. The install switch therefore remains disabled. A reviewed profile schema/source, app-level refresh after install/removal, UI removal action, and Windows acceptance are still required. Current-head build/tests remain unverified.

## Signed Sherpa runtime profiles (catalogue schema v2, 2026-12-31)

The signed catalogue now carries a strict `runtimeProfile` object inside each release record. Its exact fields are model, tokens and lexicon filenames, sample rate in Hz, and speaker ID. The loader verifies the envelope signature before parsing, requires every field, rejects unknown fields, and validates safe leaf filenames, a supported sample-rate range and a non-negative speaker ID. The catalogue schema was advanced to version 2; schema-v1 payloads are rejected rather than silently interpreted with guessed defaults.

`DesktopNarrationVoicePackRelease.toRuntimeVoicePack()` maps the authenticated runtime profile to the engine's local voice metadata only for VITS releases. The engine also has a preferred refresh overload that derives profiles directly from those same release records, keeping runtime parameters and asset-verification metadata bound to one signed identity. Tests cover signed profile mapping plus missing and unsafe profile rejection.

This does not approve any voice, supply actual production model parameters, configure a production key/endpoint, or wire app-level refresh after installation/removal. The shipped app still starts with an empty catalogue/profile set and keeps installation disabled. Existing model-specific values must be independently established and reviewed before a signed release can be published. Current-head compilation, tests and Windows acceptance remain pending.

## Version-scoped voice-pack removal primitive (2026-12-31)

`VoicePackInstallManager.remove(release)` now removes one exact installed version under the same per-pack mutex used by installation. It validates the normalized ID/version path, rejects symlinked path components, and requires the on-disk manifest's exact schema, release identity, language and asset hashes to match the selected authenticated release before deletion. It removes only that version and preserves other installed versions. Asset corruption does not prevent removal when the manifest still identifies the selected release; a missing or mismatched manifest fails closed. The implementation does not follow directory symlinks while cleaning the selected version.

This is a filesystem primitive only. No learner-facing removal control or app-level engine inventory refresh is wired yet, so removal is not exposed in the shipped UI. The production catalogue/key remain unconfigured, installation stays disabled, and current-head build/tests/Windows acceptance remain pending.

## App-level narration install/remove lifecycle wiring (2026-12-31)

The learner settings now connect verified catalogue changes to `WindowsSherpaCliNarrationEngine.refreshInstalledVoicePacks(...)`. A verified cached catalogue is applied on settings startup; an explicit catalogue refresh rebuilds the inventory; and successful install or removal triggers a fresh catalogue fetch followed by inventory refresh. The UI now switches between install and remove for releases currently present in engine capabilities. Removal is routed through `VoicePackInstallationGate`, which requires a fresh signed catalogue identity but permits cleanup of a withdrawn or no-longer-production-eligible release; it still delegates to the manifest-bound, version-scoped filesystem remover. This avoids leaving a previously installed voice stranded solely because its release was withdrawn.

Runtime profile filenames are constrained to the installer's verified package layout (`model.onnx`, `tokens.txt`, `lexicon.txt`) so signed engine paths cannot diverge from the filenames actually installed. No model-specific sample rates or speaker IDs are invented.

This wiring is dormant in the shipped configuration: catalogue endpoint is null, trust store is empty, no production voice exists, and the installation/removal action switch remains false. The engine still exposes no voice until a verified runtime and eligible signed release are both present. Compilation, tests and Windows acceptance for this head remain pending.
