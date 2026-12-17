# Shadecode Speech offline model pack (2026-12-17)

## Selected baseline

The first downloadable offline recognizer is the Sherpa-ONNX export of Meta's Omnilingual ASR CTC 300M int8 model.

- Upstream release asset: `sherpa-onnx-omnilingual-asr-1600-languages-300M-ctc-int8-2025-11-12.tar.bz2`
- Upstream release: `k2-fsa/sherpa-onnx`, release tag `asr-models`
- Compressed size: 292,571,207 bytes (about 293 MB decimal)
- Upstream SHA-256: `cdcd0559c7c73efed54209a926e321afc914d046c5fdbf3665f00dc78180e5ed`
- Required runtime files: `model.int8.onnx`, `tokens.txt`, and the included `LICENSE`
- Model and code license: Apache-2.0 according to Meta's official model card. The corpus has a separate CC-BY-4.0 license; Shadecode does not redistribute the corpus through this model pack.

Meta's language inventory includes Shona (`sna_Latn`) and English. This establishes language inventory coverage, not Zimbabwean accent accuracy, conversational Shona accuracy, or code-switch performance. Those require Shadecode's own evaluation with consenting local speakers.

## Installer behavior

- The model is optional and is never bundled into the base APK.
- The learner starts the approximately 293 MB download explicitly; it is not automatic.
- HTTPS only, bounded redirects, exact archive byte count, pinned archive SHA-256, resumable Range downloads, and cancellation-safe partial files.
- TAR.BZ2 extraction rejects absolute paths, traversal, links and special files.
- Only the three required files are installed. Other safe ancillary files in the upstream archive are not extracted.
- Installation occurs in a staging directory; the previous model is preserved until the verified replacement is activated.
- The archive hash authenticates all archive contents. Per-file hashes may additionally be supplied by future manifests.

## Device and learning limitations

- This 300M model is a baseline, not a final natural Shona voice or a guarantee of real-time performance on every Android device.
- It currently returns utterance-level text, not reliable word-level language tags, timestamps or speaker diarization.
- Shona urban forms, youth register, regional variation, classroom noise and Shona-English code-switching need separate local evaluation and improvement.
- The first capture path is bounded to five MiB of WAV payload per recording. The runtime segments long recordings into 30-second CTC windows with a half-second overlap and removes exact repeated boundary words. This is basic chunk stitching, not word-level forced alignment.
- Keep the online route available as a consent-gated enhancement; the offline baseline remains the privacy-preserving default once installed.
