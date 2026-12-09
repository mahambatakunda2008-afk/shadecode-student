# Student Baseline Assessment — Slice 3 Source Readiness

Date: 2026-12-09
Status: source audit complete; no baseline questions or scores are issued by this slice.

## Decision

Do not build a generic diagnostic by reusing the lesson quiz endpoint. The current lesson quiz is lesson-scoped and can fall back to AI-generated questions. Its structural quality gate catches malformed questions, but does not establish subject-matter truth, curriculum alignment, or answer-key correctness. A baseline assessment must meet a higher evidence bar.

Do not build a parallel question bank yet. Reuse existing verified curriculum identity, objective records, trusted question provenance, and the canonical Cortex event/projection pipeline.

## What exists

1. **Verified curriculum identity and scope**
   - `curriculum_versions` has a verified status and exact board, qualification, syllabus, version, and subject identity.
   - `curriculum_objectives` stores verified objective keys.
   - `curriculum_knowledge` stores verified topics and other curriculum knowledge, including provenance and mapping status.
   - The Learn next-objective route already resolves the learner's selected subject and exact verified curriculum before returning an objective. It refuses to invent an objective when exact curriculum identity is missing.

2. **Existing lesson quiz**
   - `POST /api/learn/quiz` issues server-persisted lesson attempts in `lesson_quiz_attempts`.
   - Deterministic engine quizzes are available only when a generator covers the lesson topic. Current engine tests explicitly confirm uncovered Physics Magnetism and Biology Cells return null.
   - Otherwise the route may use AI-generated questions based on lesson content. The structural validator checks shape and duplicate stems/options, not factual truth.
   - Lesson quiz completion is server-marked and atomically writes canonical Cortex events and verified topic projections where a unique verified mapping exists.
   - This path is useful as ongoing evidence after learning, but is not a universal baseline bank.

3. **Exam question catalogue**
   - `exam_questions` is linked to `past_papers` and syllabus identity.
   - It includes extracted question text and extraction provenance fields such as source pages, method, confidence, and source text hash.
   - The Exam Hub route filters questions through learner-enrolled syllabus/paper access.
   - The question catalogue is not, by itself, a marking bank: the inspected route returns question text and metadata, not a validated machine-readable answer key or marking rubric. Extracted text can also require review.

4. **Existing assessment evidence**
   - `learner_curriculum_assessment_attempts` records scores and objective keys for a verified curriculum version.
   - Its recording function checks verified curriculum and objective membership.
   - This is an evidence projection, not a durable resumable diagnostic-attempt workflow. It does not store a diagnostic question set, per-question answers, attempt state, or an idempotency key in the inspected schema.

## Required admission rules for baseline items

A question can enter an initial baseline only if all of the following are true:

- It belongs to the learner's exact verified curriculum version.
- It maps to one or more verified objective keys, not a fuzzy subject/topic guess.
- The correct answer and marking logic are independently validated and versioned.
- The source and review status are retained.
- It is appropriate for diagnostic sampling and does not depend on unprovided lesson context.
- It has a stable item identity so repeat attempts can be analysed without double-counting.

An extracted past-paper question without a validated answer/rubric is not auto-markable baseline content. An AI-generated lesson quiz is not automatically trusted just because it is valid JSON or has four options.

## Baseline attempt architecture (next implementation slice)

Create a dedicated diagnostic attempt lifecycle only after the first eligible item source is confirmed. Do not overload lesson attempts.

Proposed durable record:
- stable attempt UUID and authenticated `user_id`
- subject row and exact `curriculum_version_id`
- immutable item-set version and item IDs/source provenance
- status: `in_progress`, `completed`, or `abandoned`
- ordered answer payload with per-item response and optional confidence
- timestamps and monotonic revision / idempotency key
- result summary, coverage, evidence strength, and uncertainty

Required behaviour:
- Start, save answer, resume, and complete are idempotent.
- A learner can skip a subject and return later.
- Every answer is checkpointed locally before network submission; server sync merges by stable attempt and answer identity, never by a transient browser session.
- Offline answer capture remains usable; pending submissions are replayed when connected.
- A retry never deletes or overwrites a prior completed attempt.
- Answer keys remain server-only.
- Completion writes item-level Cortex evidence through a trusted atomic server path, scoped only to verified objectives.
- No score is produced from unanswered, unverified, or insufficiently sampled objectives.
- Report confidence/coverage and "not yet observed" separately from low mastery.
- Baseline results are initial estimates, not permanent labels; subsequent Learn, Verify, quizzes, and exam work update the learner model.

## User experience

- On first entry, introduce the learner profile and explain what SC Student can learn from ordinary use.
- Offer a short optional baseline for each selected subject, with a clear skip/later action.
- Do not block access to Learn, Verify, Past Papers, or other core features.
- Tell the student what is being assessed and approximate time before starting.
- Show progress and save automatically. No frightening auth/session error copy.
- If there are not enough trusted items for a subject, say that a diagnostic is not available for that exact syllabus yet; continue normal app use and gather evidence through ordinary learning activities.
- Never display placeholder mastery values (for example, the Cortex engine's initial 50) as assessed performance.

## Acceptance gates

- [ ] At least one exact verified curriculum has enough validated items for a meaningful diagnostic.
- [ ] Every item has a verified answer key/rubric and objective mapping.
- [ ] Attempt state survives refresh, browser restart, and temporary network loss.
- [ ] Retry/resume cannot erase previous answers or completed attempts.
- [ ] Server rejects foreign users, curriculum mismatches, unknown item IDs, and modified answer keys.
- [ ] Duplicate completion/replay produces no duplicate Cortex evidence.
- [ ] Coverage and uncertainty are visible; unobserved is not labelled weak.
- [ ] Diagnostic is optional and never blocks core learning.

## Next step

Inventory and validate the current assessment-item sources for one narrow, real curriculum (rather than attempting all subjects at once). Select the first subject only when the available question bank, answer key, and objective mappings meet the admission rules above. Then implement the durable attempt lifecycle and UI against that real source.
