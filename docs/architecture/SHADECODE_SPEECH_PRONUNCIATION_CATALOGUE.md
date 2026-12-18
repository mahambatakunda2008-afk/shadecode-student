# Shadecode Speech pronunciation catalogue

Status: schema and validation implementation; no production vocabulary is approved or bundled.

## Purpose

This catalogue is a controlled route for native-speaker-reviewed pronunciation annotations. It is not an automatic transliteration dictionary, slang generator, or source of guessed Shona pronunciations.

The loader is implemented in:

- `ShadecodeSpeechPronunciationCatalog.kt`
- `ShadecodeSpeechPronunciationCatalogTest.kt`

## Envelope format

The envelope has exactly four fields:

- `schemaVersion`: integer, currently `1`.
- `catalogueVersion`: numeric `major.minor.patch` version.
- `payloadSha256`: lowercase SHA-256 of the exact UTF-8 bytes in `payload`.
- `payload`: a JSON string containing the UTF-8 JSON array of pronunciation entries.

The payload is a string on purpose. Its exact bytes can be hashed before parsing, avoiding ambiguity caused by JSON object-key ordering or whitespace normalization.

Each entry has exactly these fields:

- `entryId`: stable, non-identifying annotation ID.
- `writtenForm`: exact written token.
- `engineForm`: reviewed reading hint for the speech engine. This is not IPA.
- `language`: one of the app's explicit language enum values.
- `regionTags`: optional-in-meaning, but required as an array; empty means not region-restricted.
- `register`: reviewed register enum.
- `review`: `UNREVIEWED`, `NATIVE_SPEAKER_REVIEWED`, or `APPROVED_FOR_RELEASE`.
- `provenance`: object or JSON null. When present, it contains `sourceReference`, `consentBasis`, `rightsReview`, and pseudonymous `nativeSpeakerReviewerIds`.

## Release gate

An entry is exposed through `releaseEntries` only when all of these hold:

1. Review state is `APPROVED_FOR_RELEASE`.
2. Consent basis is known.
3. Rights review is `CLEARED`.
4. At least two distinct native-speaker reviewer IDs are present.

The loader rejects a release-approved entry that fails this gate. It also rejects duplicate entry IDs, duplicate reviewer IDs, unknown fields, invalid enum values, malformed versions, digest mismatch, oversized payloads, and unsupported schema versions. Unreviewed contributions may be ingested for review but never enter the release set.

Reviewer identifiers must be pseudonyms. Do not put speaker names, phone numbers, email addresses, school IDs, raw recordings, or other personal data in the catalogue.

## Integrity and authenticity

SHA-256 here provides payload integrity and detects accidental corruption or substitution relative to the envelope. It does **not** prove who published the envelope. A future remote distribution channel must authenticate the publisher using a pinned public key or another reviewed signature mechanism, and must also enforce rollback protection. Until then, only load a catalogue delivered as a trusted app asset or otherwise authenticated by the caller.

Do not download and execute catalogue content as code. The payload is data only.

## Privacy, rights and contribution handling

- Use text-only contributions or properly consented recordings with documented rights.
- Do not use classroom recordings or children's voices as training or annotation material without the required informed consent and rights review. Prefer adult contributors for initial work.
- Keep source records and consent documents outside the public runtime catalogue, in access-controlled storage.
- Store only a non-identifying source reference and reviewer pseudonyms in the shipped catalogue.
- A reviewer must assess the pronunciation in the stated language, region and register. Two accounts belonging to one person do not count as two reviewers.
- Conflicting approved engine forms for the same exact token are not resolved by arbitrary ordering. The runtime leaves that token unchanged.

## Current state and limitations

The schema loader and validation tests exist, and catalogue-aware synthesis preparation entry points now pass only `releaseEntries` into both ordinary and code-switch-aware preparation. This establishes the release filter at the synthesis boundary, but it does not load a production catalogue into the app UI. There is no populated production catalogue, no publisher-signature infrastructure, no native-speaker-approved vocabulary shipped by this change, and no contribution UI or remote update service. Those are separate steps requiring trusted distribution, moderation and review workflows.

A catalogue passing structural validation is not evidence that a voice model is natural, that a word is pronounced correctly in every variety, or that modern urban/code-switched speech is supported.
