# Student Identity, Baseline & Learner Model

Status: implementation contract
Date: 2026-12-09

## Product outcome

Cortex should build a persistent, inspectable and continuously updated understanding of each learner. The first visit establishes identity and academic context; optional baseline diagnostics establish an initial evidence snapshot; subsequent learning activity improves that snapshot.

This is an extension of the existing onboarding, profile, curriculum, assessment and Cortex systems. It is not a second onboarding system, a separate app, or a replacement learner database.

## Existing foundations to reuse

- `profiles` is the canonical student profile written by `POST /api/onboarding/complete`.
- `user_profiles` currently carries compatibility/onboarding state.
- `academic_contexts` carries tertiary programme context.
- `src/lib/learner/context.ts` defines the normalized learner context.
- `src/app/api/learner/context/route.ts` resolves authenticated learner context.
- `src/lib/cortex/learningState.ts` defines evidence-based topic state with uncertainty.
- `topic_mastery`, `learner_curriculum_objective_progress`, `cortex_events` and existing assessment/quiz records are the evidence stores/projections to inspect and reuse.
- Existing onboarding is already a four-step flow. Extend it progressively; do not replace it wholesale.

## Identity and profile contract

1. Authenticated identity comes only from the server-verified Supabase user. Never accept a client-supplied user ID as authority.
2. Persist profile changes against the authenticated user's stable ID. Do not use browser session IDs, temporary onboarding cookies, or local storage as the canonical identity.
3. Keep the profile useful when optional fields are unknown. Never invent a school, board, qualification, syllabus code or year.
4. Preserve current academic history when the learner intentionally changes stage, board, qualification or syllabus. Do not silently delete prior progress or blend evidence across syllabus identities.
5. Returning learners resume from saved profile and assessment state. Never force them through onboarding or a completed diagnostic again merely because a browser session changed.
6. Local/offline profile edits and diagnostic progress must be durable and retryable. A failed network write must not discard learner work.

## First-entry experience

- Keep the current progressive academic setup: preferred name, stage, curriculum, qualification/year and subjects.
- Add a short explanation that Cortex will learn from actual work over time.
- After profile setup, offer a baseline assessment for selected subjects. It is an invitation, not a compulsory gate.
- Let learners start one subject, pause, resume, skip, or return later.
- Do not require a full diagnostic before the learner can use Learn or the rest of the app.
- Existing learners with meaningful evidence should be offered a review/update diagnostic, not treated as blank profiles.

## Baseline assessment contract

A baseline is an initial estimate, not a grade, intelligence test or permanent label.

- Scope each diagnostic to the learner's declared subject and exact verified curriculum/syllabus identity when available.
- Use existing trusted curriculum assessment/question sources and existing attempt/evidence pipelines. Do not create a parallel question bank or treat generated/unverified content as authoritative evidence.
- If an exact syllabus is unknown or unresolved, say so internally and use only an explicitly supported general diagnostic. Do not imply syllabus alignment.
- Sample prerequisite knowledge, core understanding, application and reasoning. Include confidence only as an optional self-report signal, never as a substitute for correctness.
- Adapt question selection conservatively to demonstrated performance. Provide a useful short diagnostic first; offer deeper assessment later.
- Record provenance, curriculum identity, attempt state, answer/marking evidence and uncertainty.
- Do not convert an unmarked or ambiguous response into a specific misconception.
- Report strengths and next steps with evidence and confidence. Never present a single score as a complete picture of the learner.

## Cortex learner model

Maintain a subject- and syllabus-scoped model with, at minimum:

- demonstrated knowledge / mastery estimate;
- evidence exposure and recency;
- retention/retrieval evidence;
- error patterns only where marking metadata supports them;
- learner-reported confidence, kept separate from observed performance;
- stability / trend;
- prerequisite health where prerequisite relationships exist;
- uncertainty and evidence availability.

The model is an internal estimate, not a claim to measure a student's brain. New learners start with high uncertainty, not assumed zero ability or assumed mastery. Updates are bounded and traceable to evidence.

Use the existing Observe → Understand → Predict → Act → Evaluate → Learn loop. Do not create a separate intelligence profile for each feature.

## Integration requirements

- Learn, Verify, quizzes, Exam Sim, assessments, study planning and Insights should contribute eligible evidence through existing canonical pipelines.
- Consumers should read the shared learner model rather than maintain competing copies.
- Keep user and syllabus isolation. Never merge identically named topics across subjects or syllabus versions.
- Distinguish no evidence from evidence that could not be loaded.
- Recommendations must explain their evidence-based reason and remain useful when AI providers or network access are unavailable.

## Delivery sequence

### Slice 1: audit and contract
Map the canonical profile fields, existing diagnostic-capable assessment sources, durable attempt tables, evidence projection and offline persistence. Add tests for first-time, returning, partially configured and offline learners before changing flows.

### Slice 2: durable learner profile
Ensure the onboarding profile is the stable source of identity/context and that all clients can resume it without session-dependent state. Preserve compatibility with existing profile consumers.

### Slice 3: baseline offer and diagnostics
Add a skippable post-setup baseline entry point, per-subject progress/resume state, and a diagnostic adapter over existing trusted assessment sources. Reuse canonical attempt/evidence writes.

### Slice 4: learner model projection
Connect baseline evidence to the existing topic learning-state projection. Keep uncertainty, provenance and syllabus boundaries explicit.

### Slice 5: continuous adaptation
Connect eligible activity from existing features, then evaluate recommendation quality and calibration before allowing predictions to change consequential learning paths.

## Acceptance criteria

- A first-time learner can create a profile and enter the app without completing a diagnostic.
- A returning learner retains the same profile and resumes unfinished diagnostics across browser restarts and device/network changes.
- A learner can inspect and correct declared profile information.
- Diagnostics are scoped to selected subjects and verified curriculum identities where possible.
- Skipped, partial, failed-network and completed attempts have distinct durable states.
- No assessment result is fabricated from missing evidence, and uncertainty is visible to downstream decisions.
- Existing progress, attempts and academic history remain intact.
- Existing Learn and other app flows continue to work if the diagnostic or optional intelligence layer is unavailable.
- Tests cover user isolation, syllabus isolation, idempotent retries, offline recovery, empty evidence and unavailable evidence.
