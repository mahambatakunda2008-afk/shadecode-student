# Sherpa-ONNX Windows Runtime Dependency Audit

**Audit date:** 2026-12-27  
**Input:** CI artifact `sherpa-onnx-pinned-windows-x64-v2.0.4` from workflow run [#51999294293](https://github.com/mahambatakunda2008-afk/shadecode-student/actions/runs/51999294293), produced from the official upstream v2.0.4 Windows x64 shared-MT TTS archive.  
**Pinned archive:** `sherpa-onnx-v2.0.4-win-x64-shared-MT-Release.tar.bz2`  
**Archive size:** 33,731,595 bytes  
**Archive SHA-256:** `111d4a471e049b65137bef589837f4fdcab4d4732cc4e4a7f2412f16063d41bc`

## Result

The current CI spike proves that the pinned `sherpa-onnx-c-api.dll` loads on the GitHub Windows 2022 x64 runner and exposes the four required offline-TTS C API symbols. The downloaded CI artifact was also inspected locally at the PE import-table level.

This is a static import-table inventory, not a complete runtime trace. It does not prove that every optional provider/plugin is loaded, that a voice model initializes, or that synthesis/playback succeeds.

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
- The current probe sets the DLL search directory to the C API DLL's directory. A future packaged application must stage the complete required runtime set in a controlled application-owned directory and test the exact packaged launch path.
- Do not copy only `sherpa-onnx-c-api.dll` into the application.
- The archive also contains command-line tools and C++ API files that are not automatically required by the planned C API integration. Do not ship them by default without a product need.

## Licence and provenance boundary

The runtime project is identified upstream as Apache-2.0, but the inspected release archive does not itself provide a complete per-file licence/notice inventory in the payload listing. Before redistribution, include the authoritative upstream licence and applicable notices with the shipped runtime, verify whether ONNX Runtime's bundled notices are required, and record exact versions and hashes for every redistributed binary.

This runtime licence review is separate from the voice-pack rights review. Model weights, token files, lexicons, sample audio and training corpora can carry independent terms. No Shona or other production voice pack is approved by this audit.

## Remaining release gates

- Add a deterministic Windows check for the expected DLL set and hashes, not just the C API DLL.
- Exercise actual model initialization and one short synthesis using a test voice whose complete redistribution chain is verified.
- Observe dynamically loaded dependencies during initialization/inference.
- Test the exact MSI/EXE/MSIX staging layout on a clean Windows machine without developer tools or separately installed speech packages.
- Verify offline synthesis, cancellation, resource release, audio playback, cold-start latency, peak memory and package footprint.
- Complete native Windows physical-device acceptance.

**Conclusion:** the pinned Sherpa-ONNX v2.0.4 Windows x64 shared-MT runtime is loadable in CI and its immediate static DLL dependencies are identified. It is not yet an integrated, self-contained, model-backed or release-approved Shadecode narration feature.
