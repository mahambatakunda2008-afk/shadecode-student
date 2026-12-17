# Shadecode Speech: Shona Voice Data Protocol

Status: proposed collection protocol. No recordings are collected or approved by this document.

## Purpose and boundaries

Build a rights-cleared, speaker-diverse Shona speech corpus for a future Shadecode-owned text-to-speech voice. The target is useful educational narration and everyday conversational speech, including natural Shona-English code-switching. This is not a voice-cloning programme and is not permission to imitate any public figure or non-consenting speaker.

Speech recognition and speech synthesis datasets must remain separate where their collection conditions differ. Existing ASR recordings are not automatically suitable for TTS: spontaneous, noisy, multi-speaker recordings often lack the clean transcript alignment and controlled voice consistency needed for high-quality synthesis.

## Consent before recording

Each speaker must receive a plain-language explanation in a language they understand, covering:

- What will be recorded, how long it will be retained, and what the recordings will be used to train.
- That recordings may be used to create a synthetic voice for Shadecode Speech, including offline distribution inside Shadecode products if the speaker separately agrees.
- Whether the dataset or trained model may be shared, licensed, or used commercially. These permissions must be explicit, not inferred from general participation.
- How to withdraw future use and request deletion, what cannot be recalled after a model or public release, and a contact route for questions.
- That participation is voluntary and does not affect school marks, access to Shadecode Student, employment, or other benefits.

Collect separate, affirmative choices for research/evaluation, model training, commercial product use, and public dataset release. A refusal of public release must not prevent private research participation.

For anyone under 18, obtain verifiable parent or legal guardian permission plus the young person's age-appropriate assent. Do not record a minor if either is absent. Do not use classroom recordings captured incidentally or without every identifiable speaker's permission.

Do not collect biometric identity documents, home addresses, school IDs, or unrelated personal information. Use pseudonymous speaker IDs and keep the consent ledger separate from speech assets.

## Recording protocol

- Use a quiet room, one speaker per session, a consistent microphone position, and a pop filter where available.
- Preserve a lossless master recording. Target 48 kHz, 24-bit mono PCM for masters; derive model-ready 24 kHz or 22.05 kHz mono PCM copies only through a documented conversion step.
- Record room tone and a short microphone check separately. Do not apply aggressive denoising, compression, pitch correction, or noise gates to the master.
- Capture multiple sessions per speaker where practical, rather than a single long session.
- Record both read speech and spontaneous conversational speech. Keep these subsets labelled and do not mix their evaluation results.
- Include formal, conversational, urban, youth, regional and academic registers only when the speaker naturally uses them. Do not pressure speakers to perform stereotypes or imitate a region.
- Include English and Shona code-switching only as naturally spoken by the speaker. Preserve the exact words and language transitions.

## Prompt and content design

Use original, reviewed prompts covering ordinary conversation, explanations, directions, numbers, dates, money, names, school vocabulary, mathematics, science, and common learning instructions. Avoid copyrighted books, exam papers, private messages, personal stories, and identifiable information.

Prompts should be balanced across:
- common Shona phoneme and syllable patterns;
- word and sentence lengths;
- question, statement, emphasis and natural pauses;
- spelling variants and accepted orthographic forms;
- English loanwords and code-switch boundaries;
- subject terminology and numerals.

Do not force all speech into textbook orthography. Annotators should retain the spoken form and add a separate normalized form only when useful, with the transformation recorded.

## Annotation schema

Each utterance should have a stable opaque ID and the following metadata:

| Field | Meaning |
|---|---|
| speaker_id | Random pseudonymous speaker identifier |
| session_id | Random recording session identifier |
| utterance_id | Unique utterance identifier |
| language_spans | Time-aligned language labels, including uncertain spans |
| register | Speaker-described or reviewer-supported register |
| region_hint | Optional broad region, only with consent |
| transcript_verbatim | Exact words as spoken |
| transcript_normalized | Optional normalized text, never replacing verbatim text |
| start_ms / end_ms | Utterance boundaries |
| quality_flags | Clipping, noise, overlap, misread prompt, or uncertain words |
| consent_record_id | Pointer to the separately stored permission record |
| rights_status | Pending, approved, restricted, withdrawn |
| reviewer_ids | Pseudonymous annotator/reviewer IDs |

Word-level timing and phoneme alignment should be generated only after transcript review. Never silently guess unclear speech. Mark uncertainty for human review.

## Quality control and release gates

- Two independent Shona-proficient reviewers verify transcript and language spans for every release candidate.
- Disagreements go to a third reviewer. Preserve adjudication history.
- Evaluate standard and conversational speech separately, then test urban/regional speech and code-switching as explicit slices.
- Split train, validation and test sets by speaker, not random utterance, so a speaker never leaks across splits.
- Keep a sealed speaker-disjoint test set that model developers cannot tune against.
- Report intelligibility, pronunciation errors, naturalness, prosody, code-switch handling, speaker leakage, model size, memory, cold start, real-time factor, battery and offline reliability.
- Native-speaker evaluation must include teachers and everyday speakers, not only linguists or synthetic speech researchers.
- Do not release a language/register combination until native-speaker reviewers approve it. A high aggregate score must not hide poor performance on a smaller regional or conversational group.

## Storage and access

Store original audio encrypted with access limited to the speech data team. Keep consent records in a separate access-controlled location. Maintain immutable audit events for access, annotation, export, model training runs, and withdrawal requests. Do not put raw recordings or transcripts in application logs, analytics, issue trackers, or public repositories.

Use retention limits for rejected or withdrawn material. Backups must have a documented deletion/expiry process. Dataset exports must include the exact rights manifest and must exclude records without release permission.

## Model and release governance

A model checkpoint inherits the restrictions of the data used to train it. Do not assume that a permissive model-code licence makes the training data or resulting weights unrestricted. Record data lineage, model version, training run, licences, and consent scope.

Do not bundle a candidate Shona model until:
1. Every training recording has a verified rights basis for the intended use.
2. Dataset and model licences have been reviewed together.
3. Speaker-disjoint native-speaker evaluation meets the published quality thresholds.
4. Offline Android benchmarks meet the app's memory, storage and latency budgets.
5. Withdrawal, model retirement and update procedures are documented.

## Initial pilot

Start with a small adult-only pilot of consenting speakers, with a mix of read and conversational sessions. Validate the consent workflow, recording quality, annotation burden, code-switch labelling, and review process before expanding. Do not announce a dataset size or model capability until the assets exist and the quality gates have been met.
