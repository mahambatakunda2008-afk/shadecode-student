# Sherpa-ONNX Windows Runtime Dependency Audit

**Audit date:** 2026-12-27  
**Input:** CI artifact `sherpa-onnx-pinned-windows-x64-v2.0.4` from workflow run [#51999294293](https://github.com/mahambatakunda2008-afk/shadecode-student/actions/runs/51999294293), produced from the official upstream v2.0.4 Windows x64 shared-MT TTS archive.  
**Pinned archive:** `sherpa-onnx-v2.0.4-win-x64-shared-MT-Release.tar.bz2`  
**Archive size:** 33,731,595 bytes  
**Archive SHA-256:** `111d4a471e049b65137bef589837f4fdcab4d4732cc4e4a7f2412f16063d41bc`

## Result

The current CI spike proves that the pinned `sherpa-onnx-c-api.dll` loads on the GitHub Windows 2022 x64 runner and exposes the required offline-TTS C API symbols. The upstream offline CLI also initializes the pinned LJSpeech test model and generates a valid non-silent WAV on Windows.

Separate direct C API and Sherpa C++ API wrapper model-creation attempts crashed with Windows access violation 0xC0000005, even though the version/export checks and CLI synthesis pass. The C API/C++ API path is therefore not accepted for application integration with this pinned package. The verified desktop fallback is a local CLI subprocess. The PE import-table inventory remains static, not a complete runtime trace.

## DLL and executable inventory

The upstream archive contains the following relevant runtime files:

| File | Size (bytes) | Role / observed imports |
|---|---:|---|
| `lib/sherpa-onnx-c-api.dll` | 5,864,960 | C API; imports `onnxruntime.dll` and `KERNEL32.dll`. |
| `lib/sherpa-onnx-cxx-api.dll` | 846,848 | C++ API; imports `sherpa-onnx-c-api.dll` and `KERNEL32.dll`. Not required by the current C API probe. |
| `lib/onnxruntime.dll` | 17,799,168 | ONNX Runtime; imports `KERNEL32.dll`, `ADVAPI32.dll`, `api-ms-win-core-path-l1-1-0.dll`, `dbghelp.dll`, `SETUPAPI.dll`, and `dxgi.dll`. |
| `lib/onnxruntime_providers_shared.dll` | 104,960 | Shared provider support; static import table lists `KERNEL32.dll`. Runtime/plugin loading still needs observation during model initialization. |
| `bin/sherpa-onnx-offline-tts.exe` | 3,115,008 | Upstream TTS CLI; imports `onnxruntime.dll` and `KERNEL32.dll`. |

The remaining operating-system imports are Windows components, not bundled third-party DLLs. The archive is the shared-MT build, so the upstream build choice is intended to avoid a separate dynamically linked MSVC runtime deployment. This does not replace clean-machine validation.

## Pinned Windows x64 library-directory manifest

The four DLLs in the upstream `lib/` directory were independently hashed from the CI artifact produced on PR head `83fb142d51d0987ba932bb9161bf5c6748f8d84e`. The workflow now checks the exact DLL filename set, byte lengths and SHA-256 values before loading the C API. It emits a machine-readable JSON manifest as a CI artifact.

| DLL | Bytes | SHA-256 |
|---|---:|---|
| `sherpa-onnx-c-api.dll` | 5,864,960 | `31e8f5556639c8688dee865499f7684f40751bf4b7ffbc506bfdd5d1181991e4` |
| `sherpa-onnx-cxx-api.dll` | 846,848 | `2d5fe0c4ce08d9ef5d605580fa59d0a0bc0cb1b504ab1b65d50b2ab3efe98cee` |
| `onnxruntime.dll` | 17,799,168 | `7f66f939a881baf4f46a2216496798edf4a1429878b646d12674aa62f27d8a25` |
| `onnxruntime_providers_shared.dll` | 104,960 | `551d0e1fe4c227d8542314ba718d52f4379e0c7bfe729a37c59833a884e27b4d` |

These hashes pin the observed upstream v2.0.4 shared-MT payload, not an independently signed vendor attestation. Any upstream version or binary change must deliberately update the pinned manifest and review the dependency/license evidence. The C++ API DLL is included in the inventory for deterministic accounting; its presence does not mean the planned C API integration needs to ship or load it.

## What the CI load test establishes

On the Windows runner, the workflow:
1. Re-verifies the transferred archive byte length and pinned SHA-256.
2. Confirms the extracted `sherpa-onnx-c-api.dll` exists.
3. Adds the DLL directory to the native search path.
4. Calls Windows `LoadLibrary` on the absolute C API DLL path.
5. Checks the offline TTS create, generate, and destroy exports.
6. Frees the native library.

The test passed on PR head `b7d05a7287d250329a7347467f656ec66f4bcadc` in run [#51999294293](https://github.com/mahambatakunda2008-afk/shadecode-student/actions/runs/51999294293).

## Packaging implications

- The C API DLL requires `onnxruntime.dll` in its load path. The pinned archive supplies it.
- Keep `onnxruntime_providers_shared.dll` with the ONNX Runtime distribution unless a later model-initialization test proves it is unnecessary for the selected execution provider.
- The verified CLI runs from `bin/sherpa-onnx-offline-tts.exe` and imports `onnxruntime.dll`; keep `onnxruntime_providers_shared.dll` alongside the executable pending clean-machine dynamic-load validation.
- A future packaged application should stage the CLI executable and its verified dependency closure in `%LOCALAPPDATA%/Shadecode/Student/speech-engine/windows-x64`, then test the exact packaged launch path.
- Do not copy only one runtime DLL into the application. Do not ship the C API or C++ API DLLs for the CLI fallback; direct model creation through those APIs is not verified.

## Licence and provenance boundary

The runtime project is identified upstream as Apache-2.0, but the inspected release archive does not itself provide a complete per-file licence/notice inventory in the payload listing. Before redistribution, include the authoritative upstream licence and applicable notices with the shipped runtime, verify whether ONNX Runtime's bundled notices are required, and record exact versions and hashes for every redistributed binary.

This runtime licence review is separate from the voice-pack rights review. Model weights, token files, lexicons, sample audio and training corpora can carry independent terms. No Shona or other production voice pack is approved by this audit.

## Remaining release gates

- Add a deterministic Windows check for the expected DLL set and hashes, not just the C API DLL.
- The actual CLI model initialization and synthesis smoke now passes with the CI-only LJSpeech fixture; direct C API/C++ API model creation is a known failure on this pinned package and must not be used without a fix.
- Observe dynamically loaded CLI dependencies during model inference.
- Test the exact MSI/EXE/MSIX staging layout on a clean Windows machine without developer tools or separately installed speech packages.
- Integrate and verify the app's CLI process lifecycle, cancellation, temporary-file cleanup, PCM streaming, playback, cold-start latency, peak memory and package footprint.
- Complete native Windows physical-device acceptance.

**Conclusion:** the pinned Sherpa-ONNX v2.0.4 Windows x64 shared-MT package is usable for CI-verified offline CLI synthesis, and its immediate static DLL dependencies are identified. The direct C API/C++ API creation path crashes on this package. Draft PR #750 adds a CLI-backed desktop engine core, but the voice-pack installer, lesson UI, app-owned playback, clean-machine packaging and production voice rights remain unverified.

## CI-only model candidate licensing screen (2026-12-27)

The first model candidate must be a test fixture only; it must not be bundled into the Student installer or treated as a production voice pack.

### Rejected for commercial testing without separate permission: Piper Lessac medium

- The Hugging Face repository labels the voice repository MIT, but its per-voice model card identifies the lessac_blizzard2013 dataset.
- The dataset's authoritative licence page grants a non-transferable research-only licence and explicitly excludes commercial development, marketing, commercialisation, sale or licensing of speech products/services.
- Therefore the repository-level MIT label is not sufficient to approve this model for Shadecode's commercial product. Do not ship or use it for commercial evaluation without written permission from the dataset rights holders.
- Sources:
  - https://huggingface.co/rhasspy/piper-voices/tree/main/en/en_US/lessac/medium
  - https://huggingface.co/rhasspy/piper-voices/blob/main/en/en_US/lessac/medium/MODEL_CARD
  - https://www.cstr.ed.ac.uk/projects/blizzard/2013/lessac_blizzard2013/license.html

### Candidate for an isolated Windows synthesis smoke test: Piper LJSpeech medium

- Model: vits-piper-en_US-ljspeech-medium.
- Upstream model repository labels the voice repository MIT; the per-voice model card identifies the LJ Speech dataset as public domain.
- The LJ Speech dataset's own site describes its text, recordings and annotations as public domain and says there are no restrictions on use.
- Pinned Sherpa-ONNX model archive:
  - vits-piper-en_US-ljspeech-medium.tar.bz2
  - 67,169,893 bytes
  - SHA-256: 3dfb4b759d8be032a4903a9538d128b0fda2a06ab1de6cbc2d93a97e2dd83dba
- The model is a single-speaker US English test fixture. It is not a Zimbabwean English, Shona or isiNdebele voice and must not be presented as one.
- Used only in CI runs #52093147164 and #52096185248, and again in stacked PR #750 run #52097028796. The pinned Windows x64 runtime initialized this model and generated non-silent WAV output (mono PCM16, 22,050 Hz). The inspected sample was 2.9257 seconds; artifact 17969930472 retains the original output for 14 days. The model and lexicon remain test-only and are not added to the application package.
- Sources:
  - https://huggingface.co/rhasspy/piper-voices/tree/main/en/en_US/ljspeech/medium
  - https://huggingface.co/rhasspy/piper-voices/blob/main/en/en_US/ljspeech/medium/MODEL_CARD
  - https://keithito.com/LJ-Speech-Dataset/
  - https://github.com/k2-fsa/sherpa-onnx/releases/tag/tts-models

This screen is not a legal opinion and does not approve any Shona/Ndebele model. Before a voice pack is distributed to learners, review the exact model, source recordings, text, phonemizer/lexicon, tokenizer, runtime and notices as a complete redistribution chain.
