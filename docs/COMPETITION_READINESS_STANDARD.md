# Cortex OS Product & Competition Readiness Standard

**Status:** Active acceptance standard  
**Purpose:** Make ShadeCode Student / Cortex OS demonstrably useful, reliable and credible for real learners and future innovation competitions.  
**Product rule:** This standard strengthens the real product. It does not authorize a separate hackathon-only demo or a second learning system.

## 1. Product thesis

ShadeCode Student is an offline-first academic operating system for learners. Cortex is its shared learning-intelligence layer, not a chatbot wrapper.

The product must turn real learning activity into useful next actions:

`Observe → Understand → Predict → Act → Evaluate → Learn`

The competitive advantage must come from the combination of curriculum-grounded learning, durable learner state, trustworthy assessment evidence, adaptive interventions, offline resilience and measurable outcomes.

External AI providers are replaceable capabilities. They must never become the product's only source of truth or a dependency for core completion, marking, persistence or recovery.

## 2. Non-negotiable product gates

A capability is not ready merely because a screen, endpoint, model prompt or prototype exists.

| Gate | Acceptance evidence |
|---|---|
| Real learner value | A named learner problem, a complete workflow, and observed learner success. |
| Learning loop | Evidence is captured, interpreted, used to choose an intervention, and followed by a measurable check of whether it helped. |
| Curriculum integrity | Qualification, subject, syllabus, topic, question and source provenance are explicit. Unsupported coverage is labelled honestly. |
| Assessment integrity | Scoring authority is clear. Client claims, AI estimates, deterministic marking and teacher review remain distinct evidence classes. |
| Offline resilience | Supported workflows survive airplane mode, reload/reopen, queued writes, reconnect and safe conflict handling on a real device. |
| Trust and safety | Authentication, authorization, learner isolation, privacy controls, safe AI behavior and data lifecycle are tested. |
| Accessibility and usability | Keyboard and screen-reader paths, responsive layouts, readable contrast, reduced motion and low-end-device performance are checked. |
| Operational reliability | Errors, latency, provider failures, sync failures and recovery are observable. Core workflows have deterministic fallbacks. |
| Platform consistency | Web, Android and Windows use shared capability contracts. A capability is not advertised as available on a platform until verified there. |
| Sustainable delivery | Hosting, model usage, storage and support costs are measured per active learner; no unverified zero-cost claim. |

## 3. Required end-to-end demonstration

The primary demonstration must use the actual ShadeCode Student product and a real learner workflow:

1. Open a learner's supported curriculum and select a topic.
2. Complete a short diagnostic or practice task.
3. Show the evidence captured and explain what is trusted, self-reported or unverified.
4. Show Cortex identifying a specific learning need without overstating certainty.
5. Deliver a targeted lesson, explanation or prerequisite repair.
6. Complete a fresh transfer question or assessment.
7. Show the result changing the learner's next recommendation.
8. Demonstrate saved progress and recovery when connectivity is interrupted, where the selected workflow is supported offline.

The demonstration must use seeded test accounts and clearly labelled sample data. Never present synthetic fixtures as real learner outcomes.

## 4. Evidence and learning-outcome evaluation

Use the existing Cortex evaluation harness in `src/lib/cortex/evaluation/` as a starting point, not as proof of educational efficacy.

- Keep deterministic unit fixtures separate from real learner evidence.
- Record baseline and follow-up assessment conditions.
- Use comparable questions or equivalent forms; avoid teaching the exact answer immediately before measuring transfer.
- Measure correctness, delayed retention, time/effort, accessibility, engagement and inference cost where relevant.
- Report sample size, duration, missing data, uncertainty and limitations.
- Prefer a controlled pilot or a carefully designed within-learner comparison over testimonials alone.
- Do not claim causal improvement from usage, satisfaction or pre/post scores without an appropriate design.
- Never promote a Cortex heuristic as validated psychometrics until independently calibrated.

Promotion decision: a feature may be released broadly only when its critical safety, correctness and learner-outcome gates pass. A strong aggregate score cannot compensate for a failed critical gate.

## 5. AI, privacy and device participation

- Core learning mechanics must work without a cloud model.
- Show when content is generated, retrieved, deterministic or teacher-authored where that distinction matters.
- Keep provider credentials server-side. Use bounded retries, timeouts, circuit breakers, caching and cost limits.
- Use local inference only when the device can run it reliably and the capability is explicitly identified.
- Never silently enroll a learner's device in distributed computation or training.
- Any device contribution to model improvement must be separately opt-in, informed, revocable and bounded by battery, thermal, storage, network and data limits.
- Prefer federated or local adaptation where appropriate; do not upload raw learner content as a hidden training shortcut.
- Provide understandable controls for data access, export, deletion and retention.

## 6. Web and native parity

Maintain one capability contract and a platform verification matrix. For every important capability, record:

- Web/PWA: implemented, tested, offline-tested, or unavailable.
- Android: implemented, tested on a physical device, offline-tested, or unavailable.
- Windows: implemented, tested on a supported build, offline-tested, or unavailable.
- Online dependencies, permissions, storage requirements and fallback behavior.
- Known differences that are visible to the learner.

Shared APIs and online capabilities must have consistent behavior across platforms. Do not claim parity based on shared design documents or API availability alone.

## 7. Competition presentation standard

A competition entry should be a focused explanation of the real product, not a tour of every roadmap item.

Recommended 5–7 minute sequence:

1. **Problem (45 seconds):** a concrete learning challenge faced by Zimbabwean learners.
2. **Working product (2 minutes):** show the diagnostic-to-intervention-to-transfer loop.
3. **Differentiation (1 minute):** explain the evidence spine, curriculum grounding, offline design and why this is more than an AI wrapper.
4. **Proof (1 minute):** show verified tests, pilot results and honest limitations.
5. **Reach and sustainability (1 minute):** explain who benefits, distribution, platform reach and cost discipline.
6. **Close (30 seconds):** state the next measurable milestone.

Adapt the presentation to the actual competition rules and judging rubric. Never assume a past event's categories, criteria or prize structure will apply to a future event.

## 8. Release-readiness record

For each release candidate, publish a short evidence record containing:

- Commit and build identity.
- Test suites run and exact outcomes.
- Critical bugs and security findings.
- Supported curriculum and platform coverage.
- Offline workflows tested on physical devices.
- AI provider availability and fallback behavior.
- Accessibility and performance findings.
- Pilot methodology and measured results, if available.
- Known limitations and rollback/recovery plan.

Use only these statuses:

- **Verified:** acceptance evidence exists and is linked.
- **Partial:** meaningful implementation exists, but one or more acceptance conditions remain.
- **Blocked:** a dependency or critical defect prevents safe release.
- **Planned:** no implementation evidence yet.

A green build, open pull request, mockup, synthetic fixture or successful single demo is not end-to-end proof.

## 9. Initial execution order

1. Reconcile current mainline, open pull requests, CI and deployment truth. Do not revive stale branches without reviewing their divergence.
2. Close the learning-evidence trust gap: only server-verifiable assessment evidence may drive demonstrated mastery.
3. Verify Learn → practice → save → reopen → recover end to end.
4. Verify Exam Hub and Exam Simulation question provenance, marking authority, result persistence and recovery.
5. Complete the durable Cortex intervention-to-outcome loop.
6. Test offline workflows on physical Android devices and supported desktop/browser environments.
7. Build a truthful Web/Android/Windows capability parity matrix.
8. Run a small, consent-based learner pilot and publish measured results with limitations.
9. Prepare the competition demonstration from the verified production workflow.

## 10. Explicit anti-goals

- No separate Study Rescue or hackathon-only product.
- No generic chatbot presented as the core innovation.
- No fake learner metrics, fabricated curriculum coverage or invented impact claims.
- No AI-only dependency for core learning, marking or persistence.
- No silent device training or background resource harvesting.
- No premature multi-agent, P2P or local-model complexity as a release prerequisite.
- No broad feature expansion while critical trust, reliability or offline gates remain open.
