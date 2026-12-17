# Shadecode Speech: Shona TTS candidate review

Date: 2026-12-17

## Decision

Do not bundle or silently select a Shona voice model for the Student release yet. There are credible Shona TTS research checkpoints, but the available candidates have material licensing, voice-quality, deployment, and domain-coverage constraints. Keep the current clearly labelled English offline baseline and consent-gated online narration while building a separately evaluated Shona path.

This is an engineering screening, not a legal opinion or a claim that any candidate is production-ready.

## Candidate register

| Candidate | Evidence found | Main constraint | Current disposition |
| --- | --- | --- | --- |
| `facebook/mms-tts-sna` | Shona VITS checkpoint, approximately 36.3M parameters | Model card marks CC-BY-NC-4.0; Transformers/PyTorch usage is not a ready Android runtime | Research-only; do not ship in a commercial product without rights resolution |
| `multilingual-tts/VITS-OpenBible-Shona` | Multispeaker Shona VITS trained on Open Bible corpus; CC-BY-SA-4.0 | Religious/read-speech domain may not represent classroom, urban, youth, or code-switched Shona; Coqui runtime and mobile conversion need validation | Candidate for controlled quality and pronunciation evaluation; review attribution/share-alike obligations before any distribution |
| `multilingual-tts/F5-TTS-OpenBible-Shona` | Shona F5-TTS zero-shot model trained on Open Bible corpus; CC-BY-SA-4.0 | Large F5-TTS architecture, reference-audio requirement, server/GPU-oriented inference; not established as low-memory Android inference | Research benchmark only until runtime, latency, and licence obligations are resolved |
| `manassehzw/sna-f5-tts` | Shona F5-TTS adaptation, approximately 340M parameters | CC-BY-NC-4.0; model card notes research status and code-switch quality depends on training material | Do not ship commercially; useful only for permitted research/evaluation |

## Why none is selected for Student yet

1. **Rights first.** A model's weights, code, base model, training corpus, speaker recordings, and generated-voice terms can have different conditions. A repository tag alone is not a complete rights audit.
2. **Modern speech matters.** Open Bible read speech is useful for basic phoneme and pronunciation tests, but it does not establish performance on conversational Shona, urban registers, regional forms, youth expressions, classroom vocabulary, or Shona-English code-switching.
3. **Mobile reality matters.** Parameter count alone does not establish peak RAM, package size, inference speed, battery cost, or Android ABI compatibility. F5-TTS candidates are especially unsuitable for assuming an offline mobile path without measurement.
4. **Voice quality is not a language checkbox.** Native speakers must assess pronunciation, prosody, intelligibility, naturalness, names, numbers, maths, scientific terms, and code-switch transitions.

## Evaluation plan

Create a consented and rights-cleared evaluation set before selecting a model. Keep train, validation, and held-out test speakers separate. Include:

- Standard written Shona and everyday conversational Shona.
- Urban and regional speech patterns, with the variety recorded as metadata rather than assumed from location.
- Shona-English code-switching in both directions.
- Student names, local place names, dates, quantities, units, abbreviations, and common school vocabulary.
- Mathematics notation, equations read aloud, science symbols, and lesson instructions.
- Short prompts and long lesson passages, including sentence-boundary chunking.

For each candidate record:
- Word/character intelligibility review by at least two native speakers.
- Pronunciation error categories and code-switch boundary errors.
- Naturalness and prosody ratings, with speaker consent and anonymized reviewer IDs.
- Model and runtime licence inventory.
- APK/download size, peak memory, cold-start time, real-time factor, battery impact, and offline reliability on representative low-cost Android hardware.

A candidate is not release-eligible merely because it can synthesize a sample. Require rights clearance, reproducible held-out evaluation, documented device performance, and approval from native-speaking reviewers.

## Product behaviour until a Shona model passes

- Keep offline Flite labelled **English baseline**, not multilingual.
- Keep cloud narration explicitly opt-in and disclose that the selected provider may not support Shona or isiNdebele.
- Never silently substitute an English voice for Shona text.
- If a language-specific voice is unavailable, say so and preserve the text for reading.
- Do not upload classroom recordings or use student voices for training without appropriate informed consent and rights review. Apply stronger safeguards where minors are involved.

## Sources screened

- Hugging Face: `facebook/mms-tts-sna` (Shona VITS; CC-BY-NC-4.0).
- Hugging Face: `multilingual-tts/VITS-OpenBible-Shona` (Shona VITS; CC-BY-SA-4.0).
- Hugging Face: `multilingual-tts/F5-TTS-OpenBible-Shona` (Shona F5-TTS; CC-BY-SA-4.0).
- Hugging Face: `manassehzw/sna-f5-tts` (Shona F5-TTS adaptation; CC-BY-NC-4.0).

Repository metadata and model cards were screened on 2026-12-17. Re-check exact licence files, upstream model terms, dataset provenance, and any model-specific conditions before use.
