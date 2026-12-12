# Learning asset editorial workflow

Status: internal content workflow
Date: 2026-12-12

## Source and import

The shared `lesson_library` is not itself a curriculum publication source. It contains reusable lesson drafts, with duplicate topics and incomplete syllabus metadata.

Migration `20261212120000_import_legacy_lessons_as_drafts.sql` imports only lessons with valid Learn block structure and an exact subject match to an existing verified curriculum version. It does not guess a syllabus topic or objective alignment.

Initial import result in the connected database:
- Biology: 5 drafts
- Computer Science: 13 drafts
- Mathematics: 13 drafts
- Physics: 54 drafts
- Total: 85 drafts
- Accounting: 1 source lesson not imported because no verified Accounting curriculum version exists.
- Chemistry: no source lessons in the shared lesson library.

Every imported asset is `review_status=draft`, `published_at=null`, and carries provenance back to its source lesson. Quality metadata explicitly says syllabus mapping, objective alignment and duplicate review are still required. The migration is safe to rerun because asset keys are deterministic and the table has a unique curriculum-version/key/version constraint.

## Review interface

Internal page: `/admin/learning-assets`

API: `/api/library/editor`

Access is restricted to authenticated accounts whose verified email is explicitly included in the server environment variable `PUBLISHED_ASSET_EDITOR_EMAILS` (comma-separated). Do not expose the service-role key to the client.

Editors can revise title, topic key, lesson blocks, provenance and quality checks while an asset is draft or in review. Approved, rejected and retired assets cannot be edited through this path; create a new version/draft for substantive changes.

## Publication gate

The API refuses approval unless all of the following are present:
- `provenance.source_reference`: a verifiable source reference.
- `quality_checks.syllabus_checked = true`
- `quality_checks.factual_accuracy_checked = true`
- `quality_checks.assessment_checked = true`
- `quality_checks.accessibility_checked = true`
- `quality_checks.review_notes`: at least one substantive note.

These fields are evidence that a human review was performed; they are not a substitute for doing the review. Check the lesson against the exact syllabus version, verify explanations and worked solutions, validate questions/answers, inspect rendering and accessibility, and identify duplicates before approval.

Only records with `review_status=approved` and non-null `published_at` are returned by the learner offline catalogue endpoint. Drafts and in-review content are not learner-visible and are not provisioned offline.

## Next content work

1. Deduplicate repeated topic variants and choose the strongest source lesson without deleting the originals.
2. Map each lesson to exact syllabus topic/objective keys; leave uncertain matches unmapped.
3. Review and revise lesson accuracy, level, examples and exam alignment.
4. Record evidence and approve only after review.
5. Build deterministic quiz/activity packs for published lessons.
6. Add missing curriculum topics rather than claiming the imported bank is complete.

The 85 imported drafts are a starting corpus, not syllabus coverage certification.
