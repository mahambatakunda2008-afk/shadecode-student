# Shadecode Speech: hybrid runtime and privacy routing

**Decision:** 2026-12-17  
**Status:** routing policy implemented; online provider adapters and model-pack UI remain future integration work.

## Product rule

Shadecode Speech is hybrid. Offline is the reliability floor, not a restriction that discards internet-enabled capabilities.

When connectivity is available, the platform may use online recognition, richer language understanding, translation, contextual correction, and higher-quality speech generation where those services provide a real benefit. Online features must not replace the local path or make core study workflows depend on connectivity.

## Runtime selection

1. If a compatible local engine is installed and ready, prefer it by default.\n2. If the user explicitly selects online-first enhancement, prefer a compatible remote engine when connectivity and the relevant upload consent are available; otherwise fall back to a ready local engine.
3. If the request is explicitly offline, never select a remote engine.
4. If the user enables online enhancement and connectivity is available, a compatible remote engine may be selected when the local engine is unavailable or the requested capability is not supported locally.
5. If connectivity is absent, return a clear capability limitation and preserve local functionality. Do not silently upload or silently change the request.
6. A remote engine must declare what it sends: raw audio or transcript-only data.

## Separate consent boundaries

- `allowOnlineEnhancement` permits online engine consideration.
- `allowAudioUpload` is separately required before raw audio can leave the device.
- `allowTranscriptUpload` is separately required before transcript/context text can leave the device.
- A general internet connection is not consent.
- Classroom capture, recordings involving minors, and shared devices require additional product-level safeguards and retention controls before online processing is exposed.

## Capability tiers

### Local baseline
- Installed offline ASR model packs.
- Local transcript access and editing.
- Local speech playback when a compatible local voice is installed.
- Local learning features, OCR, notes and saved content.

### Online-enhanced
- Cloud ASR where it outperforms or supports a language/model not installed locally.
- Richer contextual understanding, translation and terminology assistance.
- Higher-quality neural TTS and voice options.
- Optional teacher/classroom processing features when the institution and user have explicitly enabled them.

The app must identify whether a result came from local or online processing. Online results must not be presented as offline results.

## Implementation status

Implemented in the Android project:
- Provider-neutral recognizer contract.
- Sherpa-ONNX local CTC adapter and readiness reporting.
- Local-first engine selection, with an explicit online-first quality preference.
- Explicit online enhancement flag.
- Separate raw-audio and transcript upload consent gates.
- Tests for local preference, online opt-in, network availability, offline no-fallback and audio upload consent.
- Optional model-pack installer with HTTPS-only manifests, archive and per-file SHA-256 validation, bounded sizes, strict archive path allow-list, staging and replacement.

Not yet implemented:
- A production online ASR adapter.
- A production online language-understanding/translation adapter.
- A production neural TTS provider and local voice pack manager.
- Model-pack download UI and user consent screen.
- A signed, pinned production model manifest and artifact hosting.
- Device and native-speaker evaluation for Shona/English and code-switching.

## Release rule

No online provider is called until its adapter declares data requirements, privacy/retention terms are reviewed, and user-facing consent is wired. No language is marked supported based only on a model's language inventory.
