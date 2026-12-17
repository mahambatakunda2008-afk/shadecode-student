# Shadecode Speech: Android ASR model evaluation

**Decision record:** 2026-12-17  
**Status:** Candidate selected for a gated engineering spike; not yet integrated or release-approved.

## Decision

Evaluate the Sherpa-ONNX runtime with Meta Omnilingual ASR CTC 300M INT8 as the first broad-language, fully local Android recognition candidate. Keep the recognizer behind `ShadecodeSpeechRecognizer`; do not expose the engine or model as a product capability until Android integration, language-specific evaluation, performance and license checks pass.

This is a candidate, not a claim that the model already performs well on Zimbabwean Shona, Ndebele, Ndau, or Zimbabwean English.

## Why this candidate

- Sherpa-ONNX documents an Omnilingual ASR CTC 300M INT8 model and supports Android deployment. Its model package contains `model.int8.onnx`, `tokens.txt`, and a license file.
- The documented 2025 model's ONNX file alone is approximately 348 MB. This is far too large to place in the Student APK or to pretend it meets the text-first app size target.
- The runtime therefore needs to be an optional, separately managed model pack. It must be downloaded only with clear user consent, integrity-checked, stored in app-private files, and remain usable offline after installation. The app must keep working without it.
- The model is CTC. Do not assume it supplies word-level language labels, reliable word timestamps, or live partial results. Its actual output contract must be measured and adapted honestly.
- Meta's Omnilingual ASR model card states Apache-2.0 for the model and code. The exact runtime and model artifacts shipped must each retain their own license and notices.

## Shona evidence and limitations

The WAXAL benchmark reports a Shona Omnilingual CTC score of 23.3% WER on its test set. A separate Shona-finetuned Omnilingual LLM checkpoint reports 21.6% WER, but its model card is CC-BY-NC-4.0. That non-commercial checkpoint is excluded from commercial packaging unless its rights are separately resolved.

These are benchmark results, not expected production accuracy. They do not establish performance on urban Shona, Karanga, Manyika, school classrooms, noisy phone microphones, youth slang, or English-Shona code-switching. We need a locally recruited, consented, speaker-disjoint Zimbabwean evaluation set.

## Android deployment constraints

- Keep the core APK lean. Model packs are optional and downloaded separately.
- Support the existing Android ABI targets only after checking the runtime's native libraries for each ABI: `armeabi-v7a`, `arm64-v8a`, and `x86_64`.
- The first performance spike must measure cold-start load time, peak RAM, inference time versus audio duration, thermal behaviour, battery use, and storage footprint on low-memory ARMv7 and mainstream ARM64 devices.
- Verify model download size, extracted size, SHA-256, archive traversal safety, free-space checks, interrupted-download recovery, atomic install, rollback, and deletion.
- No network fallback is permitted for a request marked offline.
- No model or recognizer may claim support for a language simply because it appears in a 1,600-language inventory. Shona and each additional target variety need local evaluation.

## Required implementation sequence

1. Pin a Sherpa-ONNX Android runtime version and inspect its Android API and ABI packaging.
2. Build a tiny proof-of-integration using a separately installed model directory; do not bundle the model in the APK.
3. Add a model-pack manifest with immutable source revision, archive SHA-256, extracted file hashes, exact license, language codes, sample rate, model family, and package size.
4. Implement safe download/install/uninstall with app-private storage and no automatic mobile-data download.
5. Implement the CTC recognizer adapter behind `ShadecodeSpeechRecognizer`. It must report only capabilities it actually produces.
6. Create Shona and Zimbabwean-English evaluation fixtures with consent and rights records; compare WER/CER by variety, code-switch pattern, noise and device.
7. Decide whether the candidate is suitable for a limited beta. If not, keep it as an optional research baseline and fine-tune or replace it with a properly licensed model.

## Explicit non-goals for this spike

- No claim of natural Shona speech synthesis. ASR and TTS are separate workstreams.
- No automatic Shona-English word-level code-switch attribution from sentence-level text.
- No cloud fallback.
- No bundling a 200-350 MB model inside the app.
- No use of non-commercial model weights in a commercial release.
- No public release claim before native-speaker evaluation.

## References

- Sherpa-ONNX Omnilingual model and Android/runtime documentation: https://k2-fsa.github.io/sherpa/onnx/omnilingual-asr/models.html
- Sherpa-ONNX Android-capable speech toolkit: https://github.com/k2-fsa/sherpa-onnx
- Meta Omnilingual ASR model card and license: https://huggingface.co/facebook/omniASR-CTC-300M
- WAXAL benchmark results: https://waxalnet.vercel.app/
- Shona-finetuned research checkpoint (non-commercial): https://huggingface.co/waxal-benchmarking/omniasr-llm-300m-waxal-sna
