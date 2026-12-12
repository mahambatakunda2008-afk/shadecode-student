# Curriculum teaching-content coverage audit

Date: 2026-12-12
Branch: `infra/cloud-run-pilot`
Status: database audit, not a claim of complete syllabus coverage

## Why this audit exists

Verified curriculum knowledge is not the same thing as a learner-ready lesson. A topic, learning outcome, content-scope statement, or assessment requirement is a source record for planning and alignment. It must not be exposed as a complete lesson unless teaching content has been authored or reviewed, checked against the exact syllabus version, and approved.

## Current verified Cambridge curriculum snapshot

Counts below are records in the connected database where the curriculum version and knowledge record are verified. The `learning_outcomes` column counts only records whose `kind` is exactly `learning_outcome`. It does not count every record with objective keys.

| Subject | Verified topic records | Verified learning outcomes | Imported legacy drafts | Approved lessons |
|---|---:|---:|---:|---:|
| Biology (9700, 2025–27) | 19 | 259 | 5 | 0 |
| Chemistry (9701, 2025–27) | 128 | 351 | 0 | 0 |
| Computer Science (0478, 2026–28) | 10 | 0 | 13 | 0 |
| Mathematics (9709, 2026–27) | 6 | 153 | 13 | 0 |
| Physics (9702, 2025–27) | 101 | 300 | 54 | 0 |
| **Total** | **264** | **1,063** | **85** | **0** |

Important data-quality observations:

- Computer Science currently has verified `content_scope` records but no records whose kind is `learning_outcome`. Do not interpret this as zero syllabus requirements; the knowledge extraction/type classification needs review.
- Mathematics has 153 verified learning outcomes but only six records typed as `topic`. Topic hierarchy and parent/topic relationships need an audit before generating a lesson queue.
- The 85 imported legacy lessons remain drafts. None are approved or eligible for learner provisioning.
- Chemistry has no imported legacy lessons in this source bank.
- These figures cover the verified Cambridge curriculum versions listed above, not every ZIMSEC or Cambridge qualification/level supported or planned by the product.

## Required content pipeline

1. **Normalize the syllabus graph.** Preserve source document, board, qualification, level, syllabus ID/version, paper component, topic hierarchy, and exact learning-outcome keys. Repair misclassified knowledge kinds only against source evidence.
2. **Create one work item per teachable unit.** Group related learning outcomes under their verified topic/parent structure. Retain traceability to every source knowledge key. Do not invent objective keys.
3. **Draft a lesson.** Each lesson should include prerequisites where relevant, clear explanations, worked examples, diagrams/activities when needed, common misconceptions, and retrieval practice. Use the product's supported lesson block schema.
4. **Build deterministic assessment packs.** Questions must be answerable from the reviewed lesson, have checked answer keys and explanations, and be stable offline. Do not silently substitute AI generation when deterministic material is absent.
5. **Review.** Check syllabus alignment, factual accuracy, worked solutions, assessment correctness, accessibility, rendering, duplicate coverage, and source provenance.
6. **Version and publish.** Keep drafts private. Approval requires evidence and substantive review notes. Publish a new version for substantive changes; never overwrite a published lesson in place.
7. **Provision automatically.** Only approved assets matching the learner's exact selected curriculum version are downloaded. Validate content hashes and required media before marking a lesson offline-ready.

## Release gates

- No draft or in-review asset may appear in learner catalogues.
- Every published lesson must reference at least one verified topic/learning-outcome source key.
- Every mapped objective must be checked against the lesson body, not assigned by title similarity alone.
- A lesson is not complete merely because a topic node exists.
- A quiz is not offline-ready unless it is deterministic, validated, and stored with its lesson.
- Full offline acceptance requires a clean-device first sync, automatic provisioning without visiting individual pages, then direct offline launch and workflow tests.

## Immediate priorities

1. Audit the Computer Science 0478 knowledge extraction because its verified records lack the `learning_outcome` kind.
2. Reconstruct Mathematics 9709 topic hierarchy from verified parent/topic keys before grouping the 153 outcomes.
3. Use Physics 9702 as the first content-production pilot because it has the largest imported draft corpus and a well-populated topic graph.
4. Review the 85 imported drafts without bulk approval; exact-title candidates remain suggestions only.
5. Build the remaining Chemistry and Biology lesson corpus from verified syllabus sources, not from generic generated topic summaries.
