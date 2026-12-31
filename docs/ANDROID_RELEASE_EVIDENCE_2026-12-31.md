# Android Release Evidence Snapshot

**Recorded:** 2026-12-31  
**Source branch:** `test/android-unicode-codec-v2`  
**Source commit:** `78cf1d7dcad529500bfea2ead43dc90337e79363`  
**Related implementation PR:** [#774](https://github.com/mahambatakunda2008-afk/shadecode-student/pull/774)  
**Status:** Build and packaging verified; real GGUF inference and physical-device validation remain open.

This record separates build evidence from runtime and product-release evidence. A successful build is not a public release and does not establish end-to-end product readiness.

## 1. Android CI evidence

Workflow run [#52926139696](https://github.com/mahambatakunda2008-afk/shadecode-student/actions/runs/52926139696) completed successfully for source commit `78cf1d7dcad529500bfea2ead43dc90337e79363`.

Successful steps included:

- Android project validation and unit tests;
- instrumentation-test compilation;
- debug APK build;
- ARMv7, ARM64 and x86_64 native runtime packaging checks;
- emulator install and launch smoke test;
- signed release APK and Play Store AAB builds;
- APK/AAB signature and package metadata verification;
- checksum generation and artifact uploads.

The separate AI execution policy and native Unicode codec workflows also passed on the same commit:

- [AI execution policy run #52926139762](https://github.com/mahambatakunda2008-afk/shadecode-student/actions/runs/52926139762)
- [Native Unicode codec run #52926139640](https://github.com/mahambatakunda2008-afk/shadecode-student/actions/runs/52926139640)

## 2. Available build artifacts

All artifacts below were reported by GitHub as present and unexpired when checked on 2026-12-31.

| Artifact | Artifact ID | Size | Expiry |
|---|---:|---:|---|
| Debug APK | 18316065171 | 92,945,225 bytes | 2027-01-14 |
| Signed release APK | 18315228644 | 84,971,921 bytes | 2027-01-30 |
| Play Store AAB | 18316460303 | 114,578,078 bytes | 2027-01-30 |
| SHA-256 checksums | 18316126037 | 270 bytes | 2027-01-30 |

Download artifacts from the [Android workflow run](https://github.com/mahambatakunda2008-afk/shadecode-student/actions/runs/52926139696). These are GitHub Actions artifacts, not a public application release.

## 3. Explicitly unverified

### Real GGUF inference

The ordinary pull-request workflow skipped the checksum-pinned model download because the opt-in input was not enabled. Consequently, the latest green run does **not** prove that the production llama.cpp JNI runtime loaded Gemma or generated responses.

The manual workflow path must be dispatched on `test/android-unicode-codec-v2` with `run_gguf_inference=true`. Acceptance evidence must include:

- successful model checksum verification and installation into app-private storage;
- `MODEL_READY`;
- `INFERENCE_1_PASS`;
- `INFERENCE_2_PASS`;
- `GGUF_INTEGRATION_PASS`.

If the test fails, retain the `ShadeCodeGGUF` failure marker and stack trace. Do not infer success from an overall test count that does not identify this test.

### Physical Android device

No physical-device inference or end-to-end learner workflow is established by the emulator smoke test. Validate installation, model availability, memory/thermal behavior, cancellation, restart recovery and useful response generation on a supported physical device before claiming device readiness.

## 4. Release posture

- Implementation PR #774 remains draft and unmerged.
- No public Android release is established by this evidence snapshot.
- Store submission and publisher/legal readiness are separate gates.
- The wider Student beta gate remains independent: whole-app offline behavior, durable learner-state recovery, curriculum correctness, privacy/support paths and desktop/mobile coverage require their own acceptance evidence.
- Cloudflare migration is not complete. Keep existing backend dependencies and production services intact until each consumer has been migrated and verified.

## 5. Next acceptance sequence

1. Run the opt-in GGUF workflow and inspect the dedicated inference markers.
2. Validate the Android client and local model on a physical device.
3. Verify native Learn generate → save → process death → reopen → reconnect recovery.
4. Run the agreed offline acceptance workflow, including airplane mode, restart, queued writes and conflict recovery.
5. Reconcile the beta gate against current implementation and test evidence before recruiting external participants.

**Rule:** update this record only when new evidence exists. Never convert a planned test, green compile, emulator launch or uploaded artifact into a claim of verified runtime behavior.
