# Cortex-Inspired Architecture Contract

**Status:** active architectural direction; research-backed implementation in progress  
**Applies to:** every Shadecode product and research system named Cortex, including Shadecode Student / Cortex OS, and future Discovery and Campus experiences that use the shared Cortex intelligence foundation.

## 1. Purpose

Cortex is named after the cerebral cortex because its long-term computational architecture is inspired by selected principles of cortical organization, learning and information processing.

The objective is **not** to claim that software is a literal brain replica, a biologically equivalent cortex, or human-level intelligence. The objective is to translate specific, well-described biological and computational principles into implementable mechanisms, then test whether those mechanisms improve learning utility, adaptability, reliability, privacy, latency and resource efficiency.

This contract applies to product architecture, research prototypes, technical documentation, demos and public claims. A feature called Cortex must not use the name as decoration while behaving as an unrelated collection of chatbot calls.

## 2. Non-negotiable principles

1. **Hierarchical processing:** represent and process information at multiple levels, from observations and features to concepts, relationships and task-level conclusions.
2. **Specialization with integration:** permit specialized processing regions (for example language, mathematics, visual/spatial reasoning, planning and curriculum reasoning), but connect them through explicit shared representations and coordination contracts. They must not become disconnected mini-chatbots.
3. **Distributed representation:** represent important knowledge through structured, linked evidence and relationships rather than relying on one opaque prompt or a single unstructured memory blob.
4. **Recurrent processing:** support controlled feedback between perception, memory, prediction, action and evaluation. Bound iterations and provide termination criteria to prevent loops.
5. **Associative memory:** retrieve related concepts and experiences by context and relationships, not merely by recency or keyword.
6. **Prediction and error correction:** make testable predictions where appropriate, compare them with observed outcomes, quantify error and use reliable evidence to update future decisions.
7. **Plasticity and continual learning:** allow adaptation from new evidence while protecting previously useful knowledge from uncontrolled overwriting or catastrophic forgetting.
8. **Selective attention:** allocate computation according to task relevance, uncertainty, novelty, safety and available resources.
9. **Consolidation and forgetting policies:** distinguish durable knowledge from temporary context, stale estimates and unverified claims. Retain provenance and support correction, supersession and expiry.
10. **Uncertainty and self-monitoring:** represent confidence and evidence quality; detect contradictions, missing evidence, out-of-distribution inputs and failed predictions; abstain or ask for clarification when necessary.
11. **Local-first resilience:** core product actions and deterministic learning-state transitions must remain useful without a cloud model or continuous internet access.
12. **Resource awareness:** measure latency, memory, storage, bandwidth and energy where possible. A mechanism that is biologically inspired but impractical on target devices is not automatically a product feature.

## 3. Biological inspiration translated into engineering

| Biological / cognitive inspiration | Computational interpretation | Required evidence |
| --- | --- | --- |
| Cortical hierarchy | Multi-level representations and processing stages | Ablation against a flat baseline |
| Functional specialization | Domain-specific modules with shared interfaces | Cross-module task tests |
| Distributed neural representation | Linked concept/evidence representations | Retrieval and generalization tests |
| Recurrent cortical circuits | Bounded feedback and iterative refinement | Compare with one-pass processing |
| Synaptic plasticity | Evidence-driven parameter or relationship updates | Adaptation and stability tests |
| Predictive processing | Explicit predictions and prediction-error signals | Calibration and error-reduction tests |
| Selective attention | Dynamic prioritization and compute routing | Utility per resource consumed |
| Memory consolidation | Selective durable retention and replay | Retention, forgetting and memory-budget tests |

These are analogies at the level of principles. They do not establish biological equivalence. Biological cortex is heterogeneous, embodied, chemically modulated and far more complex than these simplified abstractions.

## 4. Required processing loop

The shared conceptual loop remains:

`OBSERVE -> UNDERSTAND -> PREDICT -> ACT -> EVALUATE -> LEARN`

It is not required that every request invoke every stage. The runtime should select the minimum safe and useful path, record provenance, and avoid unnecessary model calls.

Each stage has a defined responsibility:

- **Observe:** accept validated inputs and provenance.
- **Understand:** construct task-relevant representations and retrieve context.
- **Predict:** estimate likely outcomes and uncertainty when prediction is useful.
- **Act:** select an intervention or response under policy and resource constraints.
- **Evaluate:** compare outcomes against expectations using trustworthy evidence.
- **Learn:** update only the state that the evidence is authorized and strong enough to change.

## 5. Shadecode Student / Cortex OS: current implementation boundary

The current Student repository already contains important foundations that should be preserved and evolved rather than replaced:

- A canonical learning-event path through `POST /api/intelligence/events` and durable, idempotent `public.cortex_events` persistence.
- A shared mastery transition and richer learning-observation reducer.
- Curriculum-aware learner context, weak-area signals, recommendations and memory utilities.
- A local-first event queue and offline/retry behavior.
- Separation between deterministic learning-state rules and generative model assistance.

These foundations are **not proof that a biologically inspired cortex architecture is complete**. The next work is an audit and incremental evolution of the existing components against this contract. The authoritative source of current implementation truth remains the code, tests, migrations and operational evidence.

### Product safety and correctness constraints

- A foundation model must not become the deterministic source of truth for mastery, scores, identity, permissions or curriculum completion.
- Unverified or self-assessed evidence must not be silently promoted to independently demonstrated mastery.
- Preserve source provenance, timestamps, curriculum identity and confidence where applicable.
- Never infer a stable cognitive trait or learning style from a small number of observations.
- Do not train foundation models on learner data or introduce peer-to-peer student-data sharing as a hidden dependency.
- Keep privacy boundaries, RLS, authentication and consent authoritative.
- New adaptive mechanisms must be reversible, observable, bounded and feature-flagged where appropriate.
- Offline learning actions must not wait for an AI response or network round trip.

## 6. Research and implementation sequence

1. **Architecture inventory:** map current Student modules, data stores, events and runtime paths to the principles above. Identify duplicate state and missing contracts.
2. **Evidence and memory integrity:** establish provenance, confidence, contradiction handling, temporal validity and correction policies.
3. **Hierarchical and associative representations:** model curriculum concepts, prerequisites, misconceptions and cross-topic relationships with explicit identity.
4. **Prediction and evaluation:** define predictions before outcomes are observed; measure calibration and intervention outcomes without causal overclaiming.
5. **Selective attention and routing:** prioritize the smallest useful local, deterministic, specialist or optional model path.
6. **Continual learning and consolidation:** test adaptation, replay, forgetting controls and bounded memory.
7. **Recurrent coordination:** introduce bounded cross-module feedback only where ablation tests show benefit.
8. **Integrated evaluation:** test the complete architecture against simpler baselines and real, consented learner workflows.

Do not skip the inventory and baseline stages. Do not destabilize existing production behavior to make the architecture look more biologically elaborate.

## 7. Experimental discipline

Every proposed mechanism must have:

- A precise hypothesis.
- A simple baseline.
- A controlled comparison or ablation.
- Defined metrics and acceptance thresholds set before final evaluation.
- Reproducible test data and documented data provenance.
- Tests for failure, distribution shift and resource limits.
- Explicit limitations and negative results.

Synthetic data may be used for controlled experiments but must always be labelled synthetic. Simulations are not physical experiments, and simulated learners are not evidence of real-world educational impact.

## 8. Public language

Acceptable: "cortex-inspired", "biologically inspired computational architecture", "investigates selected principles of cortical processing".

Not acceptable without extraordinary evidence: "replicates the human cortex", "works exactly like a brain", "has human consciousness", or "biologically equivalent to a cerebral cortex".

## 9. Change control

This contract applies across all current and future Shadecode systems named Cortex. Any departure must be documented with a technical reason and evidence. Architecture changes must preserve the working product, privacy, offline-first behavior and deterministic evidence boundaries.
