# Shadecode Speech pronunciation contributions and review

Status: local domain workflow and tests implemented. No public contribution UI, authenticated API, remote database or moderation console is implemented by this change.

## Contribution contract

The current workflow accepts text-only pronunciation suggestions. A contribution records:

- a stable contribution ID and non-identifying contributor pseudonym;
- one exact Unicode written token and a proposed engine-facing reading hint;
- explicit language, optional region tags and register;
- a source reference, rights basis and current rights-review state.

A contributor must explicitly attest that they have the right to submit the text. Unknown rights basis is rejected. The workflow does not accept raw audio, names, phone numbers, email addresses, school IDs or other direct identifiers. Initial data collection should use adults and properly documented text-only or explicitly consented material.

## Review state machine

- `DRAFT`: contributor is preparing a suggestion.
- `SUBMITTED`: waiting for independent review.
- `NEEDS_CHANGES`: contributor may revise and resubmit; previous review decisions are cleared on resubmission.
- `APPROVED`: at least two distinct pseudonymous reviewers approved, and every approval explicitly cleared source rights.
- `REJECTED`: a reviewer rejected the submission; it cannot be approved through the same submission state.

A contributor cannot review their own submission. A reviewer may submit only one decision per submission. An approval with pending or restricted rights is rejected. Request-changes and rejection decisions keep an entry out of the release set.

Only an approved contribution can be converted into a pronunciation catalogue entry. Conversion carries the source reference, rights basis, cleared rights state and reviewer pseudonyms into provenance. The existing catalogue loader then independently validates the payload and release gate.

## Security boundary still required

This Kotlin workflow is a domain contract, not an authentication system or server-side authorization boundary. Before public submissions are enabled, the backend must:

1. Authenticate each contributor and reviewer, with server-controlled pseudonym mapping.
2. Enforce role separation and prevent one person from controlling two reviewer identities.
3. Persist append-only audit events, including submission versions, decisions, timestamps and rights evidence references.
4. Store consent/rights documents in access-controlled storage, separate from the public catalogue.
5. Rate-limit submissions and review actions, validate all fields server-side and protect against replay.
6. Require a publisher signature and monotonic catalogue version before clients accept remote updates.
7. Provide a moderation path for abuse reports, disputed rights, corrections and withdrawal requests.

The app must continue to work offline using its last trusted catalogue. No untrusted contribution may be executed as code or silently inserted into the release catalogue.

## Evaluation and privacy

Native-speaker review must consider the stated language, region and register. Two accounts belonging to one person are not two independent reviewers. Reviewers should assess pronunciation, not infer the speaker's identity or demographic traits.

A structurally approved pronunciation entry is not proof of voice naturalness or universal correctness. Release decisions still require evaluation across independent speakers and varieties, including modern conversation and code-switching.
