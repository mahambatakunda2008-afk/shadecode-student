# Shadecode Speech: online ASR path (2026-12-17)

## Purpose

The Android capture panel now has two distinct recognition lanes:

1. Bundled Sherpa-ONNX on-device recognition, preferred whenever its verified model pack is installed and ready.
2. Gemini audio transcription through the authenticated `native-speech-transcribe` Supabase Edge Function, considered only when the learner explicitly enables audio upload for that recording and the local recognizer is unavailable or returns an engine failure.

The app never sends audio merely because connectivity exists. The checkbox is per capture and defaults off. The server independently requires `audioConsent: true`, validates the WAV container, validates the authenticated Supabase user, and consumes the existing server-side AI request limit.

## Audio contract

- PCM: signed 16-bit little-endian, mono, 16 kHz.
- Android wraps PCM in a canonical 44-byte RIFF/WAVE header.
- Maximum complete WAV payload: 5 MiB (raw PCM is capped 44 bytes below that for the WAV header).
- Local CTC inference splits longer recordings into 30-second chunks with a half-second overlap, staying below the upstream model's 40-second per-input limit; exact repeated boundary words are removed before spans are joined.
- Server validates RIFF size, WAVE/fmt/data chunks, PCM format, channels, sample rate, byte rate, block alignment, bit depth and data length.
- The Edge Function forwards the WAV as `audio/wav` inline media to the existing Gemini provider helper.
- Prompt policy prioritizes verbatim Shona, Zimbabwean English and natural code-switching. It explicitly forbids translation, formalization and invented words.
- The endpoint does not write audio to Storage, a database, a transcript cache or application logs. Provider processing still means the audio is transmitted to Google when the learner opts in; the app must explain this clearly.

## Privacy and routing

- Local engine ready: local recognition wins by default, even if online enhancement is allowed.
- Local engine unavailable + online consent + validated network: online engine may be selected.
- No online consent: no audio upload; offline failure remains explicit if no local model exists.
- No network: the online route is rejected without uploading.
- No provider key or provider outage: the server returns a safe service-unavailable response.
- The remote engine declares that it receives raw audio, so the router requires the separate audio-upload consent, not merely transcript-processing consent.

## Current implementation boundary

Implemented in source:
- App-owned microphone capture and bounded PCM collection.
- Local Sherpa-ONNX recognizer adapter.
- Hybrid local/remote engine routing.
- Per-recording audio-upload consent in the capture panel.
- Authenticated Gemini audio-transcription Edge Function.
- Server-side rate limiting and strict WAV validation.
- WAV encoder unit tests.

Not yet verified or deployed:
- No production model pack has been published or installed. Local recognition is therefore not yet ready on a clean install.
- The new Edge Function has not been deployed to the connected Supabase project.
- The required Gemini model/key availability has not been probed through this new route.
- Native-speaker evaluation of modern Shona, regional forms and code-switching has not been completed.
- Word-level timestamps, diarization, translation and neural speech output are separate follow-up capabilities, not claims of this endpoint.

## Release guardrails

Do not mark the Shona model as supported for release until native speakers evaluate representative Harare, regional, classroom, conversational, youth-register and Shona-English code-switch samples. Keep raw recordings consented, purpose-limited and access-controlled. Never train on classroom/minor recordings without a separately reviewed lawful consent and safeguarding process.
