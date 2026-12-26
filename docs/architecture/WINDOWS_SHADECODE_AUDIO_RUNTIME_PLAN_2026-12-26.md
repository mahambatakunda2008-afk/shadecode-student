# Windows Shadecode Audio Runtime Plan

**Decision record:** 2026-12-26  
**Status:** Architecture investigation complete; implementation not yet approved by evidence.  
**Scope:** Native Windows client in this repository. The dedicated Shadecode Audio SDK remains the long-term product boundary.

## 1. Decision

Do not implement Windows narration by wrapping Windows SAPI, PowerShell speech, or another speech engine installed by the operating system. That would make lesson narration depend on the learner's machine configuration and would violate the app-managed offline-audio direction.

Do not port the Android Flite proof-of-integration as the target voice. The existing Flite path is explicitly a temporary English-only engineering baseline, not a natural Zimbabwean voice.

The preferred investigation path is a provider-neutral desktop audio adapter backed by a pinned, redistributable native runtime and explicitly installed voice packs. Sherpa-ONNX is the first runtime candidate because Android already has a VITS adapter and model-pack lifecycle, but Windows support is conditional on a verified Windows x64 artifact, compatible licence chain, native dependency packaging, and an approved voice pack. This is a candidate, not a selected production dependency.

## 2. Existing evidence

Android currently contains:
- A provider-neutral `ShadecodeAudioEngine` synthesis contract.
- A Sherpa-ONNX VITS adapter that loads only a locally installed, catalog-approved pack.
- A pack manifest/catalogue and bounded installation/lifecycle code.
- PCM validation and an app-owned native playback path.
- A Flite JNI baseline retained as temporary integration evidence.

The desktop client currently has no speech destination, synthesis runtime, voice-pack manager, or inline audio playback. Its Gradle module targets JVM 17 and currently packages Compose Desktop with MSI/EXE. No speech-native dependency is presently declared in the desktop module.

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
   - First candidate: Sherpa-ONNX offline TTS with a verified Windows x64 runtime.
   - Pin exact runtime release and checksums; audit transitive native libraries and licences.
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

1. Verify the Windows x64 Sherpa-ONNX runtime distribution, licence and ABI compatibility.
2. Verify at least one lawful, suitable voice pack. Do not select a language model based only on its marketing label.
3. Define and test the desktop narration contract without coupling the UI to a specific provider.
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

