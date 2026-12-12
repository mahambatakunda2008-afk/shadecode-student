# Shadecode Student: Beta Release Gate

**Prepared:** 2026-12-12  
**Status:** Release contract; cohort recruitment is blocked until Gate 0 passes.  
**Product:** Shadecode Student, powered by Cortex OS. This is not a separate or reduced "Study Rescue" product.

## 1. Decision

Pause the Student Ambassador Programme. Do not make ambassador recruitment, ambassador notifications, or ambassador AI screening a dependency of beta adoption.

Move to a controlled, evidence-led Shadecode Student beta. The beta is intended to validate the real product with students doing real study work, not to generate registrations, promotional posts, or positive reviews.

The beta is free to participants. Participation is voluntary. No participant is required to publish, refer, endorse, or provide positive feedback.

## 2. Product boundary

The beta is for the integrated Shadecode Student experience and its shared Cortex learning-intelligence foundation. It must not become a disconnected demo or a second application.

The product surface remains organized around:
- Learn and curriculum-aware lessons;
- Cortex intelligence, learner memory and useful next actions;
- Verify, including Mark and Help workflows;
- Courses and tutorials;
- Study plans, study sessions and organization;
- Past papers, practice, assessments and Exam Simulation;
- Progress, insights and learner-owned history;
- PWA/local-first behavior and recovery.

A feature may be marked as a known limitation if it is not part of the chosen pilot workflow, but it must not be represented as finished or reliable when it is not. Critical app-wide reliability, privacy, persistence and offline gates still apply.

## 3. Gate 0: internal release readiness

Do not invite external beta participants until all critical checks below pass on the candidate build.

### A. Install, startup and offline behavior

- The installed app opens and remains navigable without a network connection. Every module must remain usable offline or provide an honest, non-blocking local alternative when a genuinely remote operation is unavailable.
- Offline support must not depend on the learner opening each page online first to populate a cache.
- Every published lesson in the supported beta curriculum, plus its essential assets, is available offline through automatic content-pack/bootstrap provisioning. A lesson is not considered offline-ready merely because it was previously opened.
- Offline lesson availability for the supported beta curriculum must be 100%, verified by inventory and airplane-mode tests, not inferred from a sample of cached pages.
- The agreed beta lesson set is verified end-to-end offline: lesson list, lesson content, diagrams/media required to understand it, questions, saved answers and progress.
- Offline status is subtle and non-blocking. No disruptive full-screen "You're offline" dead end.
- Local writes survive refresh, app restart, browser restart and temporary connectivity loss.
- Reconnection synchronizes safely without overwriting newer learner work or creating duplicate evidence.

### B. Learner state and recovery

- A learner can start, save, leave, reopen and continue a lesson without losing answers or progress.
- Retake and quiz flows preserve the original attempt and create a distinct new attempt; retaking must never silently erase or rewrite saved work.
- Local recovery works when remote session verification or network access is unavailable. Do not show alarming session-verification messages when work is safely stored locally.
- Subject, course, topic and learner progress remain consistent across the relevant screens.
- No false success, false completion, fabricated score or silent data loss.

### C. Learn and Cortex

- The selected Learn workflow is configured and usable on the actual deployed beta environment.
- Lesson generation or retrieval, save/finalize, reopen and progress update are all verified.
- Cortex uses persisted learner evidence and existing mastery semantics; it does not invent mastery or treat a model response as the source of truth.
- If an AI provider is unavailable, the learner receives a clear recoverable path and can continue with available non-AI resources where possible.
- A failed generation or provider call does not discard learner work.

### D. Curriculum and correctness

- The chosen subject, syllabus and topic are explicit.
- The selected lesson and practice set are checked against the relevant Cambridge or ZIMSEC syllabus and authoritative learning materials.
- Worked solutions, marking and notation are reviewed for correctness.
- Known content gaps and limitations are disclosed to participants.

### E. Trust, safety and support

- Privacy notice, contact/support route and feedback path are reachable.
- Feedback is voluntary and low-friction. Do not request passwords, identity numbers, marksheets or unrelated private records.
- Authorization and database access controls are verified server-side.
- Critical errors can be triaged without logging secrets, tokens or unnecessary student data.
- A participant can stop taking part without losing access to their own account or being pressured to explain.

### F. Device and network coverage

- Test at least one desktop browser and one modest Android/mobile device.
- Test a normal connection, slow/interrupted connection, and fully offline state.
- Record initial transfer size, subsequent transfer size and offline storage footprint for the chosen workflow.
- Do not claim a universal offline guarantee from a single device test. The agreed beta lesson set must, however, pass the full offline acceptance test above.

## 4. Known release blockers to reconcile

The repository already tracks important work that must be rechecked rather than assumed complete:
- [#627](https://github.com/mahambatakunda2008-afk/shadecode-student/issues/627): whole-app offline resilience, durable local-first data and content-pack availability. Its documented baseline describes limited route warming and visited-page caching, not universal offline availability.
- [#573](https://github.com/mahambatakunda2008-afk/shadecode-student/issues/573): student sovereignty and explicit offline capability states.
- [#605](https://github.com/mahambatakunda2008-afk/shadecode-student/issues/605): P0 module isolation, fault recovery and whole-app crash resistance.
- [#703](https://github.com/mahambatakunda2008-afk/shadecode-student/issues/703): Learn quiz progression and retake recovery verification.
- [#624](https://github.com/mahambatakunda2008-afk/shadecode-student/issues/624): native Learn recovery after process death and reconnect.
- [#685](https://github.com/mahambatakunda2008-afk/shadecode-student/issues/685): curriculum and content completeness, including verified offline-pack eligibility.

These are release-gate references, not a claim that every issue is wholly unresolved. Reconcile current main, deployed builds, tests and real-device evidence before changing their status.

## 5. First cohort

Start with **5–10 willing students** from one clearly defined segment and one subject/workflow. The cohort is a discovery sample, not a statistical proof.

Suggested starting segment: Cambridge AS learners using one verified subject workflow. Final subject and task must be chosen only after the internal smoke test identifies the strongest reliable path.

The participant task should be concrete, for example:

1. Open a specified course/topic.
2. Study one verified lesson.
3. Complete a short practice set.
4. Review feedback or mistakes.
5. Leave the app and return later.
6. Repeat the relevant task offline, without first opening each lesson online.

Do not recruit across every age, level, syllabus and subject at once. Do not require a school-wide rollout. Ask group administrators for permission before posting invitations. Do not add participants to a group or marketing list without separate consent.

## 6. Two-week beta protocol

### Before Day 1
- Select one segment, subject, task and candidate build.
- Complete Gate 0 and record device/network test results.
- Publish a concise onboarding guide and known-limitations note.
- Define activation, completion, repeat-use and severity rules before seeing results.
- Explain what data and feedback are collected and who can access it.

### Days 1–3: first use
- Invite the cohort privately and voluntarily.
- Ask each participant to complete the agreed real study task.
- Record eligible participants, task starts, valid completions and critical failures.
- Fix any critical blocker before continuing recruitment.

### Days 4–7: observe friction
- Let participants use the product naturally. Do not chase them daily.
- Triage reports by workflow, reproducibility and severity.
- Ask whether the task helped and where it failed.
- Record workarounds and use of alternative resources.

### Days 8–13: repeat use
- Observe whether participants return by choice.
- Ask them to repeat the task when it remains relevant to their studies.
- Verify that saved work and progress remain available across sessions and offline/online transitions.

### Day 14: exit review
- Ask what was useful, confusing, inaccurate, missing or unreliable.
- Record whether participants intend to continue and why.
- Decide whether to repair, narrow, repeat or cautiously expand.
- Invite honest public feedback only if participants have enough experience; no review is required.

## 7. Success and stop criteria

Track:
- Activation: opted-in participants who attempt the agreed task.
- Task completion: valid completions divided by attempts.
- Critical failures: data loss, privacy/security risk, blocked task or incorrect high-impact feedback.
- Offline completion: successful completion of the agreed lesson workflow without network access and without prior page-by-page cache priming.
- Repeat use: participants who return later by choice.
- Useful feedback: reproducible defect, unmet need or actionable insight.
- Continued-use intent: yes / maybe / no, with reasons.

A few positive comments, registrations, downloads or XP gains do not establish success. Do not claim improved grades or learning outcomes without a defined, appropriately measured comparison.

**Stop or pause the cohort immediately** for a privacy/security issue, silent loss of learner work, materially incorrect high-impact educational feedback, or repeated failure of the chosen core workflow.

## 8. Exit decision

- **Repair before continuing:** critical reliability, offline, persistence, correctness or trust failures.
- **Narrow and repeat:** one segment/workflow works but evidence is mixed or too small.
- **Expand cautiously:** participants complete the task, return voluntarily, major failure classes are understood, and support capacity is adequate.
- **Change the product wedge:** the workflow works but students do not find a reason to return.

Expansion means another small cohort or adjacent subject, not an immediate mass launch.

## 9. Operating rules

- Beta is a product-learning exercise, not an ambassador or influencer campaign.
- No payment, reward or access is conditional on positive sentiment.
- No fabricated users, testimonials, outcomes or usage numbers.
- No public claim of complete offline support until the agreed offline acceptance tests pass on the supported beta build.
- Keep the master roadmap and existing product architecture authoritative. This document is the release gate and pilot protocol, not a replacement architecture.
