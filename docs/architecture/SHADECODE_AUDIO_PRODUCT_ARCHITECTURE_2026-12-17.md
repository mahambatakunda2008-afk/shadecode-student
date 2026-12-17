# Shadecode Audio: Product and Research Architecture
**Decision record:** 2026-12-17  
**Status:** Direction approved for implementation planning; no claim of production-quality Zimbabwean speech models.

## 1. Product definition

Shadecode Audio is a standalone Shadecode speech and spoken-language intelligence platform. Shadecode Student is its first major product integration, not its permanent home.

It must cover the complete spoken-language loop:
1. Hear speech from a microphone, classroom, voice note, or live stream.
2. Identify language, dialect/variety, speaker turn, and code-switch boundaries without requiring a manual language toggle.
3. Transcribe faithfully, preserving local words, slang, names, classroom terminology, and English insertions.
4. Understand meaning in context, including colloquial and educational usage.
5. Generate a natural, intelligible response in the intended language or mixed-language style.
6. Speak using voices designed and evaluated for the target language and variety.
7. Run locally where feasible, degrade gracefully under weak connectivity, and never silently send private classroom audio to a cloud service.

"Perfect" is an aspiration, not a launch claim. Quality must be measured separately by language, dialect, age group, device, noise condition, code-switch pattern, and task.

## 2. Product boundary

Create a dedicated Shadecode Audio repository and versioned SDK/API. Keep this repository as the first integration client.

Proposed modules:
- audio-capture: permission-aware microphone and classroom capture, echo/noise handling, segmentation.
- language-router: language ID, dialect/variety hypotheses, code-switch span detection, confidence and abstention.
- speech-recognition: streaming and batch ASR with timestamps and word-level confidence.
- text-normalization: reversible normalization, local spelling conventions, slang and vocabulary lexicons, names and curriculum terms.
- language-understanding: intent and semantic interpretation that retains original transcript and uncertainty.
- speech-synthesis: natural voices, prosody, pronunciation lexicons, expressive controls and streaming PCM.
- voice-data: consent, contributor controls, dataset lineage, speaker-disjoint splits and withdrawal workflow.
- evaluation: frozen datasets, dialect-balanced metrics, human listening tests and release gates.
- runtime: Android/Windows native runtimes, optional server inference, offline model packages and update manifests.

Student integration should consume a stable SDK contract. It must not embed model-training code or bind itself to a single speech vendor.

## 3. Language strategy: depth before breadth

Initial language programme:
- English as used in Zimbabwe, including local accent and education vocabulary.
- Shona, with dialect/variety labels rather than one assumed standard voice: Zezuru, Karanga/Chikaranga, Manyika, Korekore and other verified varieties.
- isiNdebele as its own language programme, not a Shona variant.
- Ndau evaluated as a distinct language programme, not automatically collapsed into Shona.
- Additional Zimbabwean languages (including Tonga, Kalanga, Nambya, Venda, Xhosa, Sotho and others) enter the roadmap only with speaker partnerships, consented data, qualified annotation and evaluation coverage.

The first release should prioritise strong English + Shona + English/Shona code-switching, then isiNdebele + English, while building a dataset and interfaces that can support additional languages. This is a sequencing decision, not a claim that other languages matter less.

Dialect and language predictions must be probabilistic. If confidence is low, retain the original audio and offer a correction path instead of forcing a possibly harmful label.

## 4. Code-switching and slang are first-class

Do not translate every local-language sentence into English before understanding it. Do not "correct" slang into formal Shona/Ndebele by default.

Represent a transcript as aligned spans:
- exact observed text;
- language/variety hypothesis;
- timestamps;
- confidence;
- normalized form, if one is useful;
- optional explanation or curriculum mapping, stored separately.

Examples of real-world patterns to include in consented evaluation prompts:
- Shona with English technical terms;
- English with Shona discourse markers and phrases;
- Shona-ised English words and local slang;
- names, school subjects, mathematical vocabulary, abbreviations and borrowed terms;
- speakers changing language mid-sentence or mid-turn.

Provide modes for verbatim transcription, readable captions, and teacher-approved educational normalization. Never overwrite the verbatim transcript with a normalized version.

## 5. Data is the moat, and consent is non-negotiable

Build a Zimbabwean speech corpus with:
- explicit, informed, revocable consent and a clear purpose per use;
- separate permissions for research, ASR training, TTS training, product inference, and public release;
- no voice cloning or identifiable voice reproduction without separate explicit consent;
- speaker pseudonyms, minimal demographic data, dialect/variety labels only when voluntarily supplied and appropriately reviewed;
- speaker-disjoint train/validation/test splits;
- balanced representation, recording conditions, natural conversation, prompted speech, classroom speech, slang and code-switching;
- two-person review for critical transcript/dialect labels, with adjudication for disagreements;
- documented retention, access logs, deletion/withdrawal propagation and incident response;
- special protections for minors and school recordings. Classroom capture must default to local processing and avoid retaining identifiable voices unless a lawful, consented purpose is established.

Do not scrape public audio, import third-party datasets, or train on data merely because it is downloadable. Audit each dataset's exact licence, source permissions, consent, redistribution terms and suitability for ASR versus TTS before use. Keep source-level provenance attached to every sample.

## 6. Model strategy

Use a modular, replaceable model stack:
- ASR: evaluate multilingual pretrained baselines, then fine-tune on properly licensed and consented Zimbabwean speech.
- Language/dialect identification: lightweight front-end that can return multiple hypotheses and confidence.
- Code-switching: span-level language tagging and joint decoding; preserve borrowed terms.
- TTS: begin with a strong multilingual neural TTS baseline that permits lawful fine-tuning, then train/fine-tune local voices using studio-quality, explicitly licensed recordings. Flite is not the target voice technology.
- Text normalization and pronunciation: curated language-specific lexicons, grapheme/phoneme rules where appropriate, curriculum terms, names and slang variants.
- On-device: quantized student models for common tasks; server or desktop training for large experiments. Offline capability is a release requirement for core Student narration and cached speech tasks, but quality must not be sacrificed invisibly.

Train our own models progressively. "Built by Shadecode" means Shadecode owns the data governance, evaluation, model adaptations, voice assets, runtime, product behaviour and intellectual property we create. It does not mean pretending that every upstream foundation was trained from zero.

## 7. Evaluation gates

Every model release must publish an internal model card and evaluation report.

ASR:
- word error rate and character error rate, reported by language, dialect, code-switch direction, age group where consented, noise, microphone and domain;
- named-entity, number, mathematical notation and curriculum-term accuracy;
- latency, real-time factor, memory, battery and offline performance.

TTS:
- native-speaker intelligibility and naturalness ratings;
- pronunciation error rate on curated minimal pairs and curriculum vocabulary;
- prosody, rhythm, tone/stress, speaker consistency and code-switch pronunciation;
- MOS-style listening tests with confidence intervals and diverse native raters;
- latency, model size, memory and battery on target Android/Windows hardware.

Conversation:
- meaning preservation, instruction-following, language consistency, appropriate slang/register, and safe uncertainty handling.

No single aggregate score may hide a weak dialect or language. A release must fail its gate if any priority cohort regresses materially.

## 8. Student classroom requirements

Shadecode Student consumes Shadecode Audio for:
- live captions for any subject, not just diagrams;
- board and page capture paired with OCR/visual understanding;
- transcript + extracted board content aligned to lesson timeline;
- teacher speech captions during weak connectivity;
- app-owned spoken lesson narration and pronunciation;
- English/local-language mixed explanations;
- offline replay of cached transcript and audio;
- teacher/student correction of subject terms and names.

Audio and visual streams should be synchronized by timestamps, but the transcript and board extraction remain separate evidence sources. The system must distinguish what the teacher said from what OCR inferred.

## 9. First milestones

### M0: Foundation and audit
- establish dedicated repository, SDK contract, licence inventory and threat model;
- freeze a small, consented internal benchmark with speaker-disjoint splits;
- baseline English/Shona/Ndebele/code-switch ASR and TTS using legally usable sources;
- document hardware targets and offline budgets.

### M1: Useful recognition
- streaming and batch transcription;
- English/Shona code-switch span tagging;
- verbatim mode, timestamps, confidence and correction UI;
- low-bandwidth capture and resumable upload only when explicitly enabled.

### M2: First natural local voice
- select one Shona variety with qualified native-speaker partnership and consented studio data;
- build a high-quality single-speaker voice with strong pronunciation and prosody;
- evaluate against native-speaker listening panel before Student integration;
- retain English voice as a separate voice and support controlled mixed-language utterances.

### M3: Multi-variety and Ndebele
- expand dialect-balanced data and voice options;
- independent isiNdebele pipeline and evaluation;
- add slang, education vocabulary and local names through reviewed lexicons and data.

### M4: On-device runtime
- quantized Android and Windows packages;
- streaming PCM and cancellable sessions;
- offline model management, versioning, rollback and device resource budgets.

## 10. Current repository state and migration decision

The current Student repository contains an embedded Flite English proof-of-integration using the CMU US English Kal voice. It demonstrates the app-owned JNI-to-PCM-to-AudioTrack path, but it is not natural, not Zimbabwean, not multilingual, and not an acceptable final Shadecode Audio voice.

Keep it clearly labelled as a temporary engineering baseline only. Do not market it as local-language speech or use it as the default voice for Shona/Ndebele lessons. The next implementation should introduce a provider-neutral ShadecodeAudioEngine contract and replace the Flite voice behind that contract when a properly evaluated neural voice is ready.

## 11. Existing ecosystem and differentiation

There are already Zimbabwean efforts building local-language speech data and systems. Inzwi publicly describes dialect-tagged Shona/Ndebele collection, code-switching and speech synthesis; Chishamiso is documented as a Shona/Ndebele ASR/TTS initiative; public collections also describe Shona, Ndau and Ndebele speech resources.

Shadecode should not claim to be first, copy another team's corpus, or treat the field as empty. Differentiate through an education-first, multimodal, low-bandwidth and offline-capable speech platform; careful treatment of slang and mixed-language classroom speech; transparent benchmarks; strong Android/Windows deployment; and respectful collaboration where mutually useful.

## 12. Release principles

- No "supports Shona" claim without dialect-specific evaluation.
- No "natural" claim without native-speaker listening evidence.
- No silent English fallback for local-language speech.
- No cloud upload by default for classroom audio.
- No training on student/teacher recordings without appropriate consent and governance.
- Preserve original speech/transcript, uncertainty and correction history.
- Make model provenance, licence obligations and limitations auditable.
