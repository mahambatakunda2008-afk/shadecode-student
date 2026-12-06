# Cambridge 9618 (2027–2029) curriculum reconciliation

**Status: draft evidence and extraction audit only. This document is not a curriculum verification sign-off.**

## Authoritative source

- Authority: Cambridge International
- Qualification: Cambridge International AS & A Level Computer Science (9618)
- Applicable examination years: 2027, 2028 and 2029
- Source revision: Version 3, October 2026
- PDF: https://www.cambridgeinternational.org/Images/721397-2027-2029-syllabus.pdf
- Physical PDF pages: 49
- Stored source SHA-256: `eac7dddfa6868364b4bf65b5175565ac220ebc61423403a37815882e2c290f4d`
- Stored document ID: `d320b325-8668-47c7-beef-8383f0fe8d0f`
- Curriculum version ID: `3fd2d763-1f1d-43b9-aa01-59418419cb07`

## Subject-content extraction audit

| Measure | Current result |
| --- | ---: |
| Numbered syllabus subsections represented | 44 |
| Numbered content chunks retained | 49 |
| Content chunks with section-linked provenance | 49 |
| Expected numbered sections without a content chunk | 0 |
| Detailed objective records | 111 |
| Detailed objectives linked to numbered sections | 111 |
| Parent section-group summaries | 20 |
| Parent summaries collectively covering numbered subsections | 44 |
| Skill/application objective records | 60 |
| Paper-component records | 4 |
| Verified objectives | 0 |

The 49 content chunks comprise the 44 numbered subsections plus five additional page-scoped continuation chunks. Continued sections retain their own page provenance and do not create new syllabus subsections.

The 20 parent objective records are grouped summaries, not direct syllabus quotations. Their provenance identifies the source subsections they group. All 20 remain draft with `sourceRevisionStatus=pending_revision_reconciliation`; they must be checked against Version 3 before reuse as trusted curriculum summaries.

There are 131 objective records in total: 111 detailed child objectives and 20 parent-group summaries. The 111 detailed records are section-linked; the 20 parent summaries are group-linked. None is verified.

## Important extraction corrections

- The AS and A Level content-overview indexes on physical PDF pages 8 and 9 are stored as page-level topics. Their numbered references are not mistaken for full examinable content.
- Actual A Level subject content on physical PDF page 31 is retained, including sections 13.1 and 13.2. Section 13.3 and later content continue on subsequent pages.
- The continuation of section 4.2 Assembly Language on physical PDF page 20 remains attached to section 4.2.
- The command-word reference on physical PDF pages 40 and 41 is classified as terminology.
- Administrative pages, access-arrangement information, version history and end matter are classified by purpose rather than being forced into subject-content sections.
- Duplicate page-level prerequisite and version-history fallbacks are suppressed where canonical records already preserve the same source evidence.

## Page-level records that remain unmapped to detailed objectives

The current database has 13 page-level records with `mappingStatus=pending`. They are not 13 missing numbered syllabus sections.

| Physical PDF page | Printed page | Record | Treatment |
| ---: | ---: | --- | --- |
| 46 | 47 | Assessment purposes and use of grades | Included in progression evidence |
| 3 | 4 | Key benefits and learner attributes | Included in competencies evidence |
| 44 | 45 | Access arrangements | Included in constraints evidence |
| 43 | 44 | Making entries | Included in guidance evidence |
| 6 | 7 | Supporting teachers | Included in guidance/resources evidence |
| 1 | — | Cambridge introductory material | Front matter; no objective mapping |
| 2 | 3 | Contents and change-history pointer | Navigation/front matter; no objective mapping |
| 48 | — | Feedback, accessibility and copyright end matter | Non-syllabus end matter |
| 5 | 6 | Qualification progression | Included in progression evidence |
| 40 | 41 | Command-word reference | Included in terminology evidence |
| 41 | 42 | Command-word reference continuation | Included in terminology evidence |
| 8 | 9 | AS content-overview index | Topic index; not objective content |
| 9 | 10 | A Level content-overview index | Topic index; not objective content |

These records remain page-level evidence because they do not correspond to a detailed numbered subject-content subsection. Do not assign arbitrary objective links merely to reduce the pending count.

## Coverage review state

- Coverage dimensions: 29
- Draft: 29
- Verified: 0
- Missing: 0

Evidence has been populated for identity, source, provenance, document extraction, objectives, skills, competencies, progression, prerequisites, terminology, constraints, guidance, assessment structure and paper components. These records are still drafts. Automated extraction, page matching and populated evidence do not substitute for a reviewer checking the cited source and confirming semantic completeness.

## Known external-evidence boundaries

- The syllabus confirms that specimen materials, past papers, mark schemes and principal examiner reports are available through Cambridge's secure School Support Hub. Their actual contents have not been ingested here; access requires authorised teacher credentials.
- The syllabus describes grade scales and reporting but does not provide numerical grade thresholds. Thresholds require separate official, examination-series-specific evidence.
- No paper-specific predicted task distribution or invented mark allocation is inferred from the syllabus.

## Paper 4

The practical programming scope, exclusions, candidate evidence requirements and assessment facts are documented separately in [CAMBRIDGE_9618_PAPER_4_SCOPE_MATRIX.md](CAMBRIDGE_9618_PAPER_4_SCOPE_MATRIX.md). That matrix is also a draft source-reconciliation aid, not a mark scheme or predicted paper.

## Release gate

No curriculum evidence in this audit is promoted to verified. Production lesson generation must remain blocked until a human reviewer checks the source pages, objective wording, parent summaries, all six grounding layers, and the wider readiness gate.
