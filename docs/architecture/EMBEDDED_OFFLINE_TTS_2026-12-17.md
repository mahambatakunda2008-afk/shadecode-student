# Embedded speech engine decision

Status: implementation selected, native integration not yet complete.

## Product requirement

Shadecode Student must synthesize lesson speech inside the app. It must not call Android's `TextToSpeech` service, depend on a separately installed voice engine, or require a network connection for speech.

## Selected baseline: Flite

Use the Carnegie Mellon Flite runtime as the first embedded baseline.

Reasons:
- Designed for small devices and ANSI C integration.
- Can synthesize to a waveform buffer, allowing SC Student to own playback through Android audio APIs.
- Core runtime is BSD-like / CMU licensed and permits commercial use subject to preserving notices and marking modifications.
- The compact 8 kHz CMU US English diphone voice is small enough to evaluate against the app's storage budget.
- The voice is intentionally a baseline: intelligibility and pronunciation are more important than pretending it is a premium neural voice.

Do not use the third-party Flite Android TTS service wrapper. That design installs a system TTS provider and violates the in-app requirement.

## Integration shape

1. Pin the Flite source to an immutable commit and retain its complete license notices.
2. Cross-compile the runtime and one selected voice for only the app's shipped ABIs: `armeabi-v7a`, `arm64-v8a`, and `x86_64`.
3. Expose a narrow JNI API that accepts bounded text and returns mono PCM samples plus sample rate.
4. Play PCM with app-owned `AudioTrack`; do not instantiate Android `TextToSpeech`.
5. Synthesize short lesson chunks on a worker dispatcher, stream or queue them, and stop promptly when the learner pauses, changes lesson, or leaves.
6. Keep voice assets bundled for fully offline first-run speech. Measure the final per-ABI APK/AAB size before enabling by default.
7. Add pronunciation dictionaries for mathematical notation, units, abbreviations, chemical symbols, and common curriculum terms before broad release.

## Guardrails

- Flite's classic diphone voice is robotic. Do not market it as natural neural speech.
- Do not ship the native engine until all three ABI builds, JNI playback, interruption handling, and device tests pass.
- Keep neural voices as an optional later upgrade only if licensing, model size, RAM, and offline performance fit low-end Android devices.
- No automatic cloud TTS fallback.
- Text remains available when audio is unavailable.

## Current gap

The repository has a native CMake build for Cortex inference, but Flite has not yet been vendored, cross-compiled, linked, or exposed through JNI. This note records the implementation decision, not a claim that speech synthesis is already working.

## Native build investigation

Reviewed the Android-adapted Flite branch at immutable commit
`f794935bb1134fbdea5e21064448ec17cb5ee316`.

- The branch is built with its Autoconf/Make build, not CMake. The Android helper script cross-compiles four targets, including `i686`; SC Student should build only its declared `armeabi-v7a`, `arm64-v8a`, and `x86_64` ABIs.
- The helper script defaults to a macOS NDK toolchain path. Linux CI and WSL builds must explicitly select the Linux NDK host toolchain rather than inheriting that default.
- The branch includes an `android.lv` profile that deliberately lists no voices. A minimal application profile must explicitly select the required English language, lexicon, and one voice; do not accidentally package every default voice.
- The public C API provides `flite_text_to_wave`; the returned waveform exposes signed 16-bit samples, sample count, channel count, and sample rate. This is the intended JNI boundary for app-owned playback.
- The existing Android module already has a single CMake entry point for Cortex. Android Gradle supports one native build script per module, so Flite must be built as a dependency of that CMake graph or as a deterministic Gradle pre-build task, not by adding a second independent native build.
- License review must include the exact selected voice and lexicon sources, not just the top-level core license. Preserve the upstream notices and clearly mark any local modifications.

These findings narrow the next implementation step to a reproducible per-ABI Flite build and JNI adapter. They do not change the status above: no Flite binary is currently linked into the APK.

## First native integration pass (2026-12-17)

The repository now contains the first implementation slice:

- CMake pins the Android Flite fork to `f794935bb1134fbdea5e21064448ec17cb5ee316` and cross-builds it as an isolated Autoconf/Make external project for the app's three shipped ABIs.
- A minimal `scstudent.lv` profile includes only `cmulex`, `usenglish`, and `cmu_us_kal`, avoiding the larger default voice bundle.
- JNI registers the voice once, serializes Flite access, synthesizes bounded lesson chunks to mono signed 16-bit PCM, validates output, and returns a Kotlin `ShortArray`.
- `NativeFliteSpeechPlayer` writes PCM through an app-owned streaming `AudioTrack`, supports stop/cancellation, and never invokes Android `TextToSpeech`.
- The native lesson reader now exposes a section-level read-aloud control and a stop control. It speaks lesson text, worked examples, steps, options, answers, and the existing mathematical-symbol pronunciation layer.
- The upstream Flite COPYING notice is retained in `third_party/flite/COPYING` and bundled under Android app assets.

### Verification boundary

This is an integration implementation, not a verified release. The Android build must still prove that the pinned upstream source configures and links correctly for all three ABIs. Runtime playback, voice intelligibility, interruption behavior, app-size impact, and physical-device performance remain to be tested. Keep the feature out of release claims until those checks pass.

### Known quality limitation

The first bundled voice is the compact 8 kHz Kal diphone voice. It is deliberately a baseline and will sound synthetic. The architecture keeps synthesis behind a narrow engine interface so a higher-quality, legally distributable offline voice can replace it later without changing lesson UI or audio playback.
