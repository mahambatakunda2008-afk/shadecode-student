# Windows Shadecode Audio Runtime Plan

**Decision record:** 2026-12-26  
**Status:** A TTS-enabled Windows x64 upstream artifact is pinned. Direct downloads from hosted Windows runners were cancelled at both 30- and 60-minute job limits before checksum verification. The smoke workflow now downloads, verifies, and extracts the archive on a Linux runner, transfers both the original archive and extracted runtime as a short-lived CI artifact, then independently re-verifies the archive and extracted DLL presence on Windows before native loading/export checks. This avoids spending the Windows runner's time on the slow archive decompression step. Runtime DLL loading and dependency inventory now pass on Windows x64. A CI-only LJSpeech model and lexicon have been pinned, and actual offline synthesis passed on a hosted Windows x64 runner on 2026-12-27. This remains a test-only voice fixture; no production voice pack or app playback integration is approved. No Windows speech implementation is integrated, and no production voice pack is approved.  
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

The desktop client currently has no speech destination, synthesis runtime, voice-pack manager, or inline audio playback. A provider-neutral request/capability/PCM-stream contract and unit tests now exist in `DesktopNarrationContract.kt`; this is a domain boundary only, not a synthesis implementation. Its Gradle module targets JVM 17 and currently packages Compose Desktop with MSI/EXE. No speech-native dependency is presently declared in the desktop module. The Android VITS adapter is real source code, but it is not evidence of an approved Shona model pack or Windows integration.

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
   - Leading candidate: Sherpa-ONNX offline TTS. Upstream documents Windows x64 CPU builds with TTS enabled and publishes precompiled Windows x64 artifacts. The v2.0.4 release includes a Windows x64 native-library package; do not assume a similarly named `no-tts` package is suitable.
   - Pin an exact upstream release asset and verify its SHA-256 against the upstream checksum manifest before use. Audit the native DLL set, ONNX Runtime dependency, CRT choice, transitive notices and licences. Prefer a package configuration that avoids requiring learners to install a separate speech runtime.
   - Keep model loading and inference off the Compose UI thread.
   - Bound text length, thread count, PCM duration and memory; handle cancellation and release native resources deterministically.
   - If the Windows runtime or model licence cannot be verified, stop and evaluate another redistributable runtime. Do not substitute OS speech.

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

1. Build a minimal Windows x64 runtime spike against the official TTS-enabled Sherpa-ONNX distribution; verify the pinned archive checksum, native DLL loading, ABI compatibility and required TTS exports. Direct downloads from hosted Windows runners were cancelled at the 30- and 60-minute job limits. The workflow now fetches the official asset on a Linux runner with a bounded transfer, checks the exact byte length and SHA-256, transfers it through a one-day CI artifact, then transfers both the original archive and extracted Windows runtime. Windows rechecks the archive length and SHA-256 and confirms the extracted DLL is present before native loading; extraction itself is performed on Linux to avoid the slow Windows decompression step. This initial spike does not verify model loading, synthesis, playback, full dependency closure or clean-machine packaging.
2. Define and test the provider-neutral desktop narration request, capability and bounded PCM stream contract. **Implemented as a contract and unit tests only; no provider or UI is connected.**
3. Complete the binary dependency/licence inventory for the exact runtime archive and screen model provenance/licences. A CI-only LJSpeech test voice is pinned for synthesis validation; the Lessac/Blizzard model is excluded from commercial use without separate permission. This does not approve any production or Shona/Ndebele voice pack.
4. Integrate native runtime loading and bounded PCM synthesis.
5. Add app-owned playback and cancellation.
6. Add lesson-level controls and accessibility feedback.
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

The workflow downloads the pinned runtime archive on Linux, verifies its exact byte length and SHA-256, extracts it, and transfers it through a short-lived CI artifact. It also downloads and verifies a CI-only LJSpeech voice archive and English lexicon. On Windows 2022 x64 it re-verifies the runtime/model/lexicon hashes, audits DLL dependencies, loads the C API DLL and checks required exports, then invokes the upstream offline TTS executable to generate a WAV and checks its PCM format and non-silent samples. This still does not validate app-owned playback, the desktop adapter, a production voice pack, or clean consumer-machine packaging.


## 10. Windows runtime packaging trade-off

The exact v2.0.4 asset selected by the runtime smoke workflow is the **shared MT Release TTS-enabled** archive:

- Archive: `sherpa-onnx-v2.0.4-win-x64-shared-MT-Release.tar.bz2`
- Size: 33,731,595 bytes.
- Upstream GitHub release asset SHA-256: `111d4a471e049b65137bef589837f4fdcab4d4732cc4e4a7f2412f16063d41bc`.
- The companion shared-library archive is 8,720,908 bytes with SHA-256 `895a0160132486804490370626028fc97eac9c2fa3fcf6284b838ebbe4d15050`.

The upstream Windows build documentation distinguishes static/shared libraries and MT/MD runtime choices. It specifically notes that shared MT builds require `onnxruntime.dll` at runtime, while static MT avoids that separate DLL dependency. The upstream v2.0.4 GitHub release asset pages queried for this investigation expose the selected shared MT TTS archive and its companion library archive; a corresponding static MT TTS asset was not found in those queried release assets. A static build remains a possible self-build route, not an approved prebuilt dependency.

**Packaging consequence:** passing the current DLL-load smoke test will not prove that the desktop app can ship self-contained. Before selecting the production packaging route, inventory the exact runtime DLL dependency closure and redistribution notices, test clean-machine loading, and compare the footprint and build reproducibility of a static-MT self-build. Do not pull a similarly named archive from a third-party mirror as a substitute for an upstream-pinned asset.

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

Synthesis smoke passed on 2026-12-27 in Windows workflow run #52093147164 at commit 07096f3fb44ee0552d28bd23446ea9786a279eb0. Sherpa-ONNX generated a 129,068-byte WAV with mono PCM16, 22,050 Hz, 64,512 frames and 2.9257 seconds duration; peak amplitude was 15,264 and RMS was 1,896.15. The workflow verified non-zero samples and uploaded artifact 17969930472 (sherpa-windows-offline-tts-smoke-wav). This proves command-line model initialization and waveform generation on the hosted Windows runner only. It does not prove the app's native adapter, app-owned playback, performance on learner hardware, offline pack installation UX, or production voice-pack rights.

Sources:
- https://huggingface.co/rhasspy/piper-voices/tree/main/en/en_US/ljspeech/medium
- https://huggingface.co/rhasspy/piper-voices/blob/main/en/en_US/ljspeech/medium/MODEL_CARD
- https://keithito.com/LJ-Speech-Dataset/
- https://github.com/k2-fsa/sherpa-onnx/releases/tag/tts-models
