# Curriculum-grounded generation contract

All new academic generation should use `GenerationContext`.

## Academic identity

Generation receives the authenticated learner's stage, board, qualification, syllabus code/year and enrolled subjects. These are not trusted from a free-form client field.

## Topic grounding

When a verified curriculum node exists, generation receives its title, learning outcomes, command words, assessment objectives and practical skills. If no verified node exists, Cortex must not claim syllabus alignment.

## Difficulty

`foundation | standard | challenging | exam` describes pedagogical/exam difficulty only. It must never represent the learner's qualification or academic stage.

## Quality gate

Before content is persisted or cached, validate scope and curriculum alignment. Future quality gates should also verify completeness, diagrams where pedagogically useful, worked examples, retrieval practice, misconceptions, exam relevance and curiosity/extension content.

## Cache identity

Cache keys must include learner academic context, curriculum node/version, generation version and pedagogical difficulty. A topic string alone is insufficient.

## Production release gate

The read-only readiness report must agree with the live resolver before a syllabus can be promoted:

- exact source-document hash and successfully extracted source text
- all syllabus coverage dimensions reviewed as `verified` or justified `not_applicable` (25 dimensions); exam-history claims require all 29
- every objective reviewed and verified
- every knowledge record verified, with `provenance.mappingStatus = verified`
- the six core knowledge layers required by lesson grounding: topic, content scope, assessment requirement, paper component, skill and terminology
- explicit whole-syllabus review evidence, method and date

Optional layers such as resources, projects and progression are governed by the syllabus-specific coverage policy. They must not be made universally mandatory when a syllabus marks them not applicable. A document hash, extracted text, parser output or audit marker alone never promotes curriculum data.

The readiness report is read-only. Approval must be an explicit reviewer action after every blocker is resolved; ingestion must never promote a version automatically.
