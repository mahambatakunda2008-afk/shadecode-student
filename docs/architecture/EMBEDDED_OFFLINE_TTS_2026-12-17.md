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
