# Windows Shadecode Audio Runtime Plan

**Decision record:** 2026-12-26  
**Status:** The TTS-enabled Windows x64 v2.0.4 runtime, model fixture and lexicon are pinned. Linux-side archive verification, Windows dependency inventory, native DLL loading/export checks and actual offline CLI synthesis pass. Direct C API and C++ API model creation both crashed with Windows access violation 0xC0000005 on this pinned package, so the desktop integration route is a local Sherpa CLI subprocess, not the C API DLL. Draft PRs #750, #753 and #754 now provide the desktop engine core, bounded PCM playback, a session controller and an honest unavailable-state lesson-reader integration. Windows CI has passed native compilation, MSI/EXE packaging and CI-only MSIX install/launch/uninstall on the latest controller code. No production voice pack or voice-pack installer is approved; narration controls remain unavailable pending production voice approval and physical-device acceptance.  
**Scope:** Native Windows client in this repository. The dedicated Shadecode Audio SDK remains the long-term product boundary.

## 1. Decision

Do not implement Windows narration by wrapping Windows SAPI, PowerShell speech, or another speech engine installed by the operating system. That would make lesson narration depend on the learner's machine configuration and would violate the app-managed offline-audio direction.

Do not port the Android Flite proof-of-integration as the target voice. The existing Flite path is explicitly a temporary English-only engineering baseline, not a natural Zimbabwean voice.

The preferred investigation path is a provider-neutral desktop audio adapter backed by a pinned, redistributable native runtime and explicitly installed voice packs. Sherpa-ONNX is the leading runtime candidate: the Android client already has a VITS synthesis adapter, and upstream publishes Windows x64 builds with TTS enabled. The upstream runtime is Apache-2.0, but every model, voice, lexicon, token file, and transitive binary still needs its own provenance/licence review. Windows x64 artifact availability is established; native runtime loading is being verified; production dependency approval and voice-pack selection are not.

## 2. Existing evidence

Android currently contains:
- A provider-neutral `ShadecodeAudioEngine` synthesis contract.
- A Sherpa-ONNX VITS adapter that loads only a locally installed, catalog-approved pack.
- A pack manifest/catalogue and bounded installation/lifecycle code.
- PCM validation and an app-owned native playback path.
- A Flite JNI baseline retained as temporary integration evidence.

The desktop client has a provider-neutral request/capability/PCM-stream contract. Draft PR #750 adds a Windows Sherpa CLI engine core that launches the local executable through `ProcessBuilder`, validates the generated WAV, emits bounded PCM16 chunks and cleans temporary files. Stacked PRs #753 and #754 add app-owned Java Sound PCM playback, pause/resume/stop session lifecycle, cancellation and lesson-reader status integration. The reader intentionally has no enabled Listen or transport controls because the app injects a no-approved-voice engine. Its Gradle module targets JVM 17 and packages Compose Desktop with MSI/EXE. The Android VITS adapter is not evidence of an approved Shona model pack or Windows integration.

The Windows feature-parity register must therefore continue to say speech is not integrated until a complete vertical slice exists.

## 3. Proposed Windows architecture

Keep platform-specific native details behind a desktop adapter. The UI and lesson domain must not depend directly on Sherpa classes.

Proposed layers:

1. **Desktop narration contract**
   - Request: text, explicit language tag, optional voice-pack ID, and cancellation/session ID.
   - Result: bounded PCM chunks, sample rate, duration metadata, and structured failure.
   - Capabilities: supported languages, offline status, installed voice availability, and runtime provenance.
   - No hidden cloud fallback.

2. **Voice-pack catalogue and installer**
   - Only trusted, versioned manifests can make a pack eligible.
   - Pin archive size, SHA-256, required files, model/runtime compatibility, language/variety declaration, and licence metadata.
   - Download only after learner action; enforce byte limits, safe extraction, path traversal protection, temporary staging, hash verification, atomic activation, rollback, and uninstall.
   - Never infer language from a filename or treat a generic multilingual model as validated Shona/Ndebele.
   - Model packs are optional downloads, not part of the base MSI/EXE/MSIX payload.

3. **Native runtime adapter**
   - The pinned Sherpa-ONNX v2.0.4 Windows x64 TTS package has a working offline CLI path. The CLI executable and its adjacent ONNX Runtime DLLs are the verified integration surface for now.
   - Direct calls to `SherpaOnnxCreateOfflineTts` and the Sherpa C++ `OfflineTts::Create` wrapper both crashed during model creation with Windows access violation 0xC0000005, even though the same model synthesizes through the CLI. Do not load the C API/C++ API DLLs in the desktop app until the cause is resolved and a real model-initialization test passes.
   - Invoke the CLI with `ProcessBuilder` and a fixed argument list, never through a shell. Keep runtime and voice-pack paths local; do not log lesson text; enforce process timeout and coroutine cancellation.
   - Audit and package only the exact CLI dependency closure after clean-machine verification. The native API DLLs are not required for the CLI fallback.
   - Keep model inference off the Compose UI thread. Do not substitute OS speech or cloud TTS.

4. **Playback**
   - App-owned playback with pause, resume, stop and immediate cancellation.
   - One active narration session per learner window initially.
   - Validate sample rate and PCM bounds before playback.
   - Do not write generated speech to disk unless the learner explicitly requests a cache/save operation.

5. **Lesson integration**
   - Add a clearly labelled “Listen” action to supported text blocks.
   - Preserve text as the canonical lesson content; narration is an accessibility aid, not a replacement.
   - Show selected voice/language, offline status, loading state and actionable failures.
   - Do not claim Shona, isiNdebele, dialect, or code-switch support until the selected pack passes the corresponding evaluation gate.

## 4. Privacy and network rules

- Core narration must work after the approved voice pack is installed and while fully offline.
- No microphone permission is needed for text-to-speech.
- No lesson text, transcript, or classroom audio may be sent to a remote service by this local runtime.
- No silent cloud fallback when a pack is missing, corrupt, unsupported, or out of memory.
- Voice-pack download requires an explicit learner action and clear size/source/licence information.
- Diagnostics must not include lesson text or generated audio.

## 5. Release and verification gates

Before merging a Windows narration implementation:

- Verify the runtime's Windows x64 release artifact and full licence chain from authoritative upstream sources.
- Verify the exact voice pack's licence, language claim, provenance and redistribution terms.
- Add unit tests for manifest validation, archive bounds, hash mismatch, traversal rejection, atomic install/rollback, language eligibility, PCM bounds and cancellation.
- Add Windows integration tests for native library loading, model initialization, synthesis, playback start/stop and resource release.
- Test a clean machine without third-party speech packages installed.
- Test offline synthesis after pack installation and verify no network requests occur during narration.
- Measure cold-start latency, real-time factor, peak memory and package footprint on representative Windows hardware.
- Run MSI, EXE and CI-only MSIX packaging/install/launch checks.
- Complete physical Windows acceptance before calling the feature release-ready.

A successful JVM unit test or CI package build alone is not evidence that native synthesis works on a clean Windows device.

## 6. Sequencing

1. **Completed in CI:** pin and verify the TTS-enabled Windows x64 archive; inventory DLL dependencies; load the native library and check exports; run actual offline CLI synthesis with a pinned CI-only LJSpeech fixture; verify the resulting mono PCM16 WAV. The direct C API and C++ API creation attempts failed with access violation 0xC0000005 and are not used by the app path.
2. **Implemented in draft PR #750:** apply the sample-rate-aware five-second narration contract and add a CLI-backed engine core with cancellable process execution, voice-pack path validation, strict WAV validation and bounded PCM chunk emission.
3. Build a trusted local voice-pack manifest/repository and installer. Verify source, checksum, model/runtime compatibility, language/variety declaration, licence terms and explicit user acceptance before a pack is exposed.
4. **Implemented in draft PRs #753/#754:** add app-owned playback with pause, resume, stop and immediate cancellation; inject a single-session controller into the desktop lesson reader.
5. Add a trusted voice-pack catalogue/installer and, only after approval, lesson-level narration controls, selected-voice/language status and accessibility feedback.
6. Package the CLI runtime's verified dependency closure as an optional local capability; keep large voice models out of the base installer.
7. Run clean-machine, offline, performance and physical-device acceptance.

## 7. Explicit non-goals for the first slice

- Speech recognition, microphone capture or classroom recording.
- Voice cloning or training on user audio.
- Automatic dialect inference.
- Claiming production-quality Zimbabwean English, Shona, isiNdebele or code-switching without measured evaluation.
- Bundling large neural voice models into the installer.
- OS-installed SAPI or cloud TTS fallback.
- Building the standalone Shadecode Audio SDK inside the Student client.



## 8. Upstream Windows feasibility evidence (2026-12-26)

The initial candidate check found authoritative upstream support, so the next step is now a small runtime spike rather than a broad runtime survey:

- The sherpa-onnx upstream README lists local TTS and Windows x64 support: https://github.com/k2-fsa/sherpa-onnx
- The upstream Windows x64 documentation describes CPU builds with `SHERPA_ONNX_ENABLE_TTS=ON`, Visual Studio 2022+, CMake 3.20+, and x64 architecture: https://k2-fsa.github.io/sherpa/onnx/install/windows/generated/build_cpu/windows_x64_cpu_build.html
- The upstream v2.0.4 release (published 2026-12-09) includes Windows x64 native-library artifacts. Its asset list includes `sherpa-onnx-native-lib-win-x64-2.0.4.jar` (8,784,831 bytes; SHA-256 `016f0c7b3412e7d0e701b96bf5cad6ceb01192759ef0e56ad03e872959a1e804`). This is a JVM native-library artifact, not yet proven to be the best distribution form for Compose Desktop. The release also includes a checksum manifest: https://github.com/k2-fsa/sherpa-onnx/releases/tag/v2.0.4
- Upstream identifies the runtime project as Apache-2.0. That does not grant rights to model weights or voice data. Model-card, training-data, lexicon, tokenizer and speaker-recording terms must be reviewed separately.
- Windows build docs distinguish MD and MT CRT configurations and note that shared builds require `onnxruntime.dll`; this dependency must be resolved and packaged/tested explicitly.

### Current conclusion

Sherpa-ONNX is technically credible for a Windows x64 TTS spike. Do not yet add it as a production dependency, ship its DLLs, or download a voice model. The next implementation step is a disposable/CI-verifiable native-load and synthesis spike using a known redistributable test voice whose complete licence chain is confirmed. The Shona candidate review remains a separate gate.


## 9. Reproducible Windows runtime-load spike

A dedicated GitHub Actions workflow now verifies the official upstream Windows x64 shared MT Release archive:

- Exact asset: `sherpa-onnx-v2.0.4-win-x64-shared-MT-Release.tar.bz2`
- Upstream release asset SHA-256: `111d4a471e049b65137bef589837f4fdcab4d4732cc4e4a7f2412f16063d41bc`
- Workflow: [Windows Sherpa-ONNX TTS runtime spike](../../.github/workflows/windows-sherpa-tts-runtime-spike.yml)

The workflow downloads the pinned runtime archive on Linux, verifies its exact byte length and SHA-256, extracts it, and transfers it through a short-lived CI artifact. It also downloads and verifies a CI-only LJSpeech voice archive and English lexicon. On Windows 2022 x64 it re-verifies the runtime/model/lexicon hashes, audits DLL dependencies, loads the C API DLL and checks required exports, then invokes the upstream offline TTS executable to generate a WAV and checks its PCM format and non-silent samples. Separate direct C API and C++ API model-creation probes crashed on this package; the app integration therefore uses the CLI process route. This still does not validate the desktop process adapter, app-owned playback, a production voice pack, or clean consumer-machine packaging.


## 10. Windows runtime packaging trade-off

The exact v2.0.4 asset selected by the runtime smoke workflow is the **shared MT Release TTS-enabled** archive:

- Archive: `sherpa-onnx-v2.0.4-win-x64-shared-MT-Release.tar.bz2`
- Size: 33,731,595 bytes.
- Upstream GitHub release asset SHA-256: `111d4a471e049b65137bef589837f4fdcab4d4732cc4e4a7f2412f16063d41bc`.
- The companion shared-library archive is 8,720,908 bytes with SHA-256 `895a0160132486804490370626028fc97eac9c2fa3fcf6284b838ebbe4d15050`.

The upstream Windows build documentation distinguishes static/shared libraries and MT/MD runtime choices. It specifically notes that shared MT builds require `onnxruntime.dll` at runtime, while static MT avoids that separate DLL dependency. The upstream v2.0.4 GitHub release asset pages queried for this investigation expose the selected shared MT TTS archive and its companion library archive; a corresponding static MT TTS asset was not found in those queried release assets. A static build remains a possible self-build route, not an approved prebuilt dependency.

**Packaging consequence:** the verified CLI runs from the archive's `bin` directory and uses the adjacent ONNX Runtime DLLs. The app should stage only the CLI executable and its verified dependency closure under the per-user runtime directory; do not bundle the unused C API/C++ API DLLs. This subset still needs clean-machine dependency verification and redistribution review before release. Do not pull a similarly named archive from a third-party mirror as a substitute for an upstream-pinned asset.

Sources:
- Upstream Windows x64 prebuilt library matrix: https://k2-fsa.github.io/sherpa/onnx/install/windows/generated/download/windows_x64.html
- Upstream Windows build configuration and dependency notes: https://github.com/k2-fsa/sherpa/blob/master/docs/source/onnx/install/windows/tpl/build-cpu.rst
- Upstream v2.0.4 release: https://github.com/k2-fsa/sherpa-onnx/releases/tag/v2.0.4

## 11. CI-only actual synthesis smoke test (2026-12-27)

The Windows runtime workflow now has a second stage beyond DLL loading: it downloads a pinned English test voice and lexicon on the Linux fetch runner, verifies their exact sizes and SHA-256 digests, extracts the model, and transfers the test payload to Windows through a short-lived Actions artifact.

Pinned test inputs:
- Model archive: vits-piper-en_US-ljspeech-medium.tar.bz2
- Model archive size: 67,169,893 bytes
- Model archive SHA-256: 3dfb4b759d8be032a4903a9538d128b0fda2a06ab1de6cbc2d93a97e2dd83dba
- Lexicon: lexicon-en-us.txt
- Lexicon size: 6,305,773 bytes
- Lexicon SHA-256: 8b67ae549a465eee78f92ecb74644ad90c3c58ce65f19c68baf85878a10ef73a

On Windows, the workflow is designed to:
1. Re-verify the model archive and lexicon hashes.
2. Locate the extracted ONNX model, token file and TTS executable.
3. Run Sherpa-ONNX offline synthesis with one CPU thread and an explicit English lexicon.
4. Parse the generated WAV header and PCM data, requiring mono 16-bit PCM at 22,050 Hz, a bounded non-empty duration and non-zero audio samples.
5. Upload the generated WAV as a short-lived CI artifact for inspection.

The voice is a single-speaker US English engineering fixture. Its model repository declares MIT and its per-voice model card identifies LJ Speech as public domain; the LJ Speech dataset source itself states that the audio, text and annotations are public domain. The fixture is not a Zimbabwean English, Shona or isiNdebele voice. It is not included in any Student installer or product manifest.

Synthesis smoke passed on 2026-12-27 in Windows workflow run #52096185248 on the current runtime branch, and passed again in stacked PR #750's Windows workflow run #52097028796. The earlier inspected WAV was 129,068 bytes, mono PCM16 at 22,050 Hz, 64,512 frames and 2.9257 seconds; peak amplitude was 15,264 and RMS was 1,896.15. The output was non-silent and uploaded as artifact 17969930472. This proves command-line model initialization and waveform generation on hosted Windows runners only. It does not prove the desktop process adapter, app-owned playback, performance on learner hardware, offline pack installation UX, or production voice-pack rights.

Sources:
- https://huggingface.co/rhasspy/piper-voices/tree/main/en/en_US/ljspeech/medium
- https://huggingface.co/rhasspy/piper-voices/blob/main/en/en_US/ljspeech/medium/MODEL_CARD
- https://keithito.com/LJ-Speech-Dataset/
- https://github.com/k2-fsa/sherpa-onnx/releases/tag/tts-models


## 12. Shona voice-pack screening (2026-12-27)

No Shona voice pack is approved for Shadecode Student yet. The following public candidates were screened for licence, domain fit, size and compatibility.

### OpenBible VITS Shona: research candidate, not selected

- Repository: https://huggingface.co/multilingual-tts/VITS-OpenBible-Shona
- The model card declares CC BY-SA 4.0 and describes a multispeaker Coqui VITS model trained on approximately 27,333 Open Bible Shona utterances at 22,050 Hz.
- The checkpoint is approximately 998 MB and requires Coqui TTS/PyTorch plus a speaker embedding file. It is not a ready-to-run Sherpa-ONNX VITS voice pack.
- Its read-speech/Bible domain is a poor match for conversational modern Shona and English code-switching. The size is also unsuitable for the target low-data, low-storage learner install.
- Do not bundle or convert it without a separate technical and licence review. CC BY-SA obligations must be preserved if it is used.

### sna-dataset: licensing clarification required

- Repository: https://huggingface.co/datasets/manassehzw/sna-dataset
- Its card claims CC BY 4.0 and describes 16,980 clips, 86.222 hours, 133 speakers and 24 kHz mono audio/text pairs.
- It is derived from the Shona ASR subset of Google WaxalNLP, not a ready-made TTS model.
- The Google WaxalNLP source card lists the Digital Umuganda Shona ASR data under CC BY-SA 4.0. That differs from the derivative card's CC BY 4.0 declaration. Do not train or distribute a commercial model from this derivative until the curator and source provider resolve the licence chain in writing.
- The dataset is useful research material only after rights, speaker-consent scope, transcript quality and training suitability are established.

### Inzwi: strongest local partnership lead, not an approved dependency

- Website: https://inzwi.app/
- Terms: https://inzwi.app/terms
- Privacy policy: https://inzwi.app/privacy
- Inzwi describes Shona and isiNdebele speech recognition/synthesis with eight labelled varieties, including Karanga around Masvingo, and Shona/English code-switching. Its API is in private beta.
- Its October 2026 terms explicitly permit commercial use of the corpus and models trained from contributions. Contributors grant a broad licence for TTS training and derived datasets/models, while retaining ownership of their contributions.
- The privacy policy says voice is personal data, recordings are reviewed by other contributors, copies are held in a private Hugging Face dataset and European-region cloud infrastructure, and datasets/models already published or trained cannot be recalled after withdrawal. The public homepage's data-location wording and the privacy policy should be reconciled. The terms also say rewards are not guaranteed, so compensation claims need clarification.
- Before any integration or data use, obtain written answers on offline model-weight licensing/redistribution, commercial sublicensing, dialect/speaker coverage, compensation, data location, retention, consent withdrawal, and whether the model can run locally without an API.
- Treat Inzwi as a potential collaboration, not a runtime dependency. No recordings or datasets have been collected or used by Shadecode.

### Decision

- Keep the current LJSpeech model strictly as a CI-only English test fixture.
- Do not use the sna-f5-tts non-commercial model in a commercial Shadecode product.
- Prefer a small, locally runnable Shona model trained or licensed from explicitly consented Zimbabwean speech, with dialect labels and code-switch evaluation. A Karanga-capable voice is especially relevant for the Masvingo pilot, but must not be presented as representative of all Shona speakers.
- No Shona voice model, training data, contributor recording or external API is included in the current desktop engine PR.


## 13. Desktop engine implementation and validation checkpoint (2026-12-27)

Draft PR #750 now contains the first Windows desktop engine implementation:
- Provider-neutral request, capability and bounded PCM16 stream contracts.
- A Windows x64 Sherpa CLI adapter that invokes the local executable through `ProcessBuilder`, without a shell or cloud/OS speech fallback.
- Voice-pack eligibility based on the presence of the declared model, token and lexicon files beneath the configured local voice-pack directory.
- Bounded process execution with coroutine cancellation and timeout handling.
- Strict mono PCM16 WAV parsing, sample-rate checks, silent-output rejection, ordered chunks of at most five seconds, and temporary-file cleanup.
- A regression test rejecting WAV chunks whose payload or padding extends beyond the RIFF-declared container boundary.

### Verified hosted CI on implementation commit

Implementation commit `358f109f547b27e6f2421b97da2376191d6e8b99` passed:
- Windows Native Foundation run [#52097556185](https://github.com/mahambatakunda2008-afk/shadecode-student/actions/runs/52097556185): shared Kotlin tests, Windows local-learning storage tests, desktop compilation, MSI/EXE packaging, notification bridge build and smoke test, unsigned MSIX validation, and MSIX install/launch/uninstall.
- General CI run [#52097556180](https://github.com/mahambatakunda2008-afk/shadecode-student/actions/runs/52097556180): typecheck, lint, tests and production build. Seven database-contract jobs were skipped by branch/event conditions and were not executed on this feature PR.
- Windows Store MSIX run [#52097556173](https://github.com/mahambatakunda2008-afk/shadecode-student/actions/runs/52097556173): completed successfully.
- Sherpa runtime run [#52097556179](https://github.com/mahambatakunda2008-afk/shadecode-student/actions/runs/52097556179): pinned archive/hash verification, dependency inventory, DLL load/export checks, CI-only CLI model synthesis and WAV artifact upload.

The subsequent documentation-only commit `4117d3115365d0fb3ea998086346755ca7008ee7` caused the repository workflows to run again against the updated PR head. The MSIX and Sherpa workflows have passed; General CI and Windows Native Foundation are being revalidated on that documentation commit.

### Remaining engineering gates

- The engine is not yet instantiated by the desktop app services.
- The lesson reader has no Listen, pause, resume or stop controls and no app-owned PCM playback path.
- No production voice pack or voice-pack installer is approved. LJSpeech remains a CI-only English fixture.
- No Shona/isiNdebele language-quality or rights approval exists.
- The runtime dependency closure still needs clean-machine redistribution review.
- Physical Windows acceptance remains outstanding.

**Status:** engine-core implementation and hosted packaging/synthesis checks are complete for this slice. Lesson integration, app-owned playback, approved voice-pack distribution and physical acceptance remain separate release gates.

## 14. Lesson-reader integration boundary (2026-12-27)

The next integration target has been inspected on `feat/windows-narration-cli-engine`:

- `DesktopLessonReader.kt` renders the active teaching block's title, body, formula, worked example, steps and question feedback. The current block is therefore the safe initial narration scope; hidden/revealed answers and adjacent blocks must not be included implicitly.
- `Main.kt` constructs `DesktopAppServices` once at application startup and routes the selected lesson into the reader. This is the correct injection seam for a single-window narration coordinator.
- `desktopApp` targets JVM 17 and currently has no additional audio playback dependency. Java Sound is available in the JDK, but playback must still be tested on Windows devices and with unavailable/contended output devices.
- The current engine is intentionally provider-neutral and has no production voice-pack registry/installer. Its CI-only LJSpeech fixture must not be surfaced as an installed product voice.

### Tracked implementation

Draft PR [#753](https://github.com/mahambatakunda2008-afk/shadecode-student/pull/753) implements app-owned PCM playback; stacked draft PR [#754](https://github.com/mahambatakunda2008-afk/shadecode-student/pull/754) adds service injection, pause/resume/stop, cancellation, lesson-reader availability status and deterministic lifecycle tests.

**Safety rule:** do not expose an enabled Listen action until a trusted local manifest/installer has verified the voice-pack provenance, hashes, compatibility, language claims, redistribution rights and user acceptance. When no approved pack exists, the lesson reader must clearly report narration as unavailable; it must never fall back silently to cloud or operating-system speech.



## 15. Windows narration playback and lesson-reader checkpoint (2026-12-27)

Draft PR [#753](https://github.com/mahambatakunda2008-afk/shadecode-student/pull/753) adds the app-owned PCM16 playback adapter:
- Java Sound output for mono signed PCM16 little-endian audio.
- Ordered chunk and stable sample-rate validation, exactly-one-final-chunk enforcement, and guaranteed output cleanup.
- Deterministic tests for byte order, malformed stream ordering, sample-rate changes, missing final chunks and output failures.
- The pinned Sherpa runtime CI smoke test performs actual synthesis with a CI-only fixture. It does not approve that fixture for product distribution.

Draft PR [#754](https://github.com/mahambatakunda2008-afk/shadecode-student/pull/754), stacked on #753, adds:
- A single-session controller with observable Unavailable, Idle, Preparing, Playing, Stopped and Failed states.
- Capability and installed-voice checks before synthesis, with no online or OS speech fallback.
- Stop cancellation and an explicit active-output close path so a blocked Java Sound write can be released from the caller thread.
- A regression test that blocks an audio write and verifies that Stop closes the output and releases the session.
- Injection into the desktop lesson reader. The reader currently reports narration as unavailable because the app injects an explicit no-approved-voice engine.

### Current boundaries and verification

- No Listen button is enabled and no production voice pack is installed.
- Pause/resume lifecycle and buffering semantics now have deterministic automated coverage; the controls remain unexposed pending physical Windows audio-device acceptance.
- The latest controller and lesson-reader integration passed Windows CI, including native compilation, MSI/EXE packaging, notification bridge checks, CI-only MSIX validation, and MSIX install/launch/uninstall.
- Latest Windows Native Foundation run [#52107711698](https://github.com/mahambatakunda2008-afk/shadecode-student/actions/runs/52107711698) passed all steps on head commit `7ed720283a46786618ed5b1aba34c2272d549727`, including shared Kotlin tests, local-storage tests, desktop compilation, MSI/EXE packaging, notification bridge checks, CI-only MSIX validation, MSIX install/launch/uninstall, and artifact uploads.
- Physical Windows audio-device acceptance, clean-machine runtime redistribution review, and production voice-pack rights/consent checks remain release gates.

**Status:** PCM playback foundation, session lifecycle and honest unavailable-state UI are implemented in draft PRs. Safe pause/resume, approved voice distribution and physical acceptance remain incomplete.

## 16. Narration pause/resume lifecycle and latest verification (2026-12-27)

Draft PR #754 now adds session-level pause/resume:
- Pausing stops the active Java Sound output and gates subsequent PCM chunks until resumed.
- Resume restarts the output and releases the chunk gate.
- Stop releases a paused gate, closes the active output and cancels collection.
- Controller state now includes Paused, and pause/resume transitions are serialized with Stop under the session lock.
- Tests cover output pause/resume, stop after pause/resume, and controller state transitions.
- Audio-device open and close are synchronized to prevent Stop missing a device handle that is still opening.

Verification for head commit `7ed720283a46786618ed5b1aba34c2272d549727`:
- Windows Native Foundation run [#52107711698](https://github.com/mahambatakunda2008-afk/shadecode-student/actions/runs/52107711698) passed shared Kotlin tests, local-learning storage tests, native desktop compilation, MSI/EXE packaging, notification bridge build and smoke test, CI-only MSIX validation, MSIX install/launch/uninstall, and artifact uploads.
- Sherpa runtime run [#52107711686](https://github.com/mahambatakunda2008-afk/shadecode-student/actions/runs/52107711686) passed pinned archive/hash/dependency verification, native library load/export checks, and actual synthesis using a CI-only test voice. The test voice is not approved for product distribution.

Automated Windows CI now verifies the controller and packaging path. This is not physical-device acceptance: no pause/resume controls are exposed in the lesson reader, and narration remains unavailable until a production voice pack is approved. Physical Windows audio testing, clean-machine runtime redistribution review, and voice-pack rights/consent approval remain required.


## 17. Windows trusted local voice-pack installation boundary (2026-12-27)

Stacked draft PR #755, based on #754, introduces a Windows-local installation boundary without making any voice available to the product:

- A typed release record pins the exact voice identity, language tag, version, source/revision, source URL, licence identity/URL, archive SHA-256 and byte length, plus SHA-256 for model, tokens, lexicon and licence files.
- Release eligibility requires explicit commercial-use permission, cleared source rights, verified speaker consent, at least two native-speaker reviewers and a passed language/domain evaluation.
- The production release catalogue is deliberately empty. A caller-created metadata object cannot self-approve; installation requires the exact object identity from the trusted catalogue.
- Installation accepts only a user-selected local ZIP. There is no network downloader, automatic discovery, cloud fallback or OS speech fallback in this slice.
- The installer requires a matching affirmative licence-acceptance record before touching the selected archive.
- Archive validation rejects path traversal, directory entries, unexpected or duplicate files, missing required files, empty files and excessive entry/expanded-size counts. Archive and every extracted file are SHA-256 verified.
- Files are staged beneath the private voice root and activated by same-volume move, preserving/restoring the previous installation on activation failure.
- Tests cover the empty production catalogue, explicit licence acceptance, successful install from an injected test-only trusted catalogue, archive tampering, traversal rejection and ineligible rights/consent metadata.

The test catalogue is injected only by unit tests. It does not add any entry to the production catalogue or make the CI-only LJSpeech fixture distributable. No production voice, Shona voice or isiNdebele voice is approved by this PR.

**Verification status:** implementation and tests are committed in draft PR #755. Hosted Windows CI has not yet been observed for this new branch. Do not treat this slice as complete until its Windows test/compile/packaging workflows pass. Physical Windows acceptance and independent review of any future voice's source, licence, consent, dialect and language quality remain required.


## 18. Runtime admission verification (2026-12-27)

The follow-on runtime registry in draft PR #755 closes the gap between a successful installer run and the engine's view of installed voices:

- The registry reads only the compiled production catalogue; it has no injectable production allowlist.
- A directory copied manually into the voice-pack folder is not sufficient for admission.
- Before exposing a pack to the engine, the registry resolves the voice directory beneath the configured root, rejects symbolic links and verifies SHA-256 for every pinned file, including the licence.
- A missing or invalid voice root produces an empty installed-pack list without creating directories.
- The engine factory returns the explicit unavailable engine when no approved installed pack survives verification. It creates the Sherpa CLI engine only from verified catalogue metadata.
- Tests cover empty catalogue, manually copied folders, missing roots and the unavailable-engine factory path.

The production catalogue remains empty, so the factory cannot activate a production voice. The app's current lesson-reader wiring intentionally remains on the unavailable engine until a real release has cleared rights, consent, native-speaker review, quality evaluation and physical Windows audio acceptance.

## 19. Durable local licence-consent ledger (2026-12-27)

The next stacked slice, draft PR #756, makes the licence decision durable and checks it again at installation time:

- An explicit acceptance action is persisted locally as a versioned Properties record. The UI must call the ledger only from the direct handler for a user's affirmative acceptance after displaying the exact licence.
- Each record is bound to the pack ID/version, licence ID and URL, pinned archive SHA-256, pinned LICENSE-file SHA-256, and acceptance timestamp. A consent record for one release cannot authorize another version or changed licence/archive.
- The installer now requires the matching on-device record, not merely a caller-supplied in-memory boolean.
- Acceptance can be revoked. Missing, malformed, modified, mismatched or revoked records fail closed.
- Tests cover persistence across ledger recreation, release/licence mismatch, revocation and record tampering.

The production voice catalogue remains empty. This is consent-record infrastructure, not a voice release or an enabled installation UI. No voice can be installed through the production path until a real release is added to the compiled trusted catalogue and passes the independent rights, consent, language-quality and Windows acceptance gates.

## 20. Verified inventory and safe removal (2026-12-27)

The consent-ledger stack now includes a storage-management boundary:

- Inventory lists only packs that are present in the compiled trusted catalogue and whose complete pinned file set passes runtime hash verification.
- Unrecognised copied folders are counted as untrusted storage, never shown as installed/available voices.
- Removal accepts a release object only when it is the exact approved catalogue entry. Caller-constructed identities cannot delete arbitrary folders.
- Removal rejects symlinked roots and pack directories, confines deletion to the selected pack's direct child directory, and does not follow symbolic links encountered inside it.
- Install and removal share a storage mutex to prevent concurrent mutations of the same voice directory.
- Tests cover inventory filtering and rejection of caller-constructed removal requests.

This is a storage API, not a finished user-facing manager screen. The compiled production catalogue remains empty, so there are currently zero installable, selectable or removable approved voices. Manual folders remain untrusted and cannot activate narration.
