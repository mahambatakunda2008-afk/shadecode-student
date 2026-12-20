# ShadeCode Distributed Intelligence Architecture

**Status:** Architecture decision record, initial implementation not yet shipped  
**Date:** 2026-12-20  
**Scope:** ShadeCode Student first; shared platform capability for Web, Android and Windows native clients.

## 1. Product direction

ShadeCode will evolve from an application that calls AI providers into a privacy-first cooperative intelligence system. It will combine:

1. Local inference on a user's own device where supported.
2. A server-side model router that can coordinate approved external model APIs.
3. ShadeCode-owned models, fine-tunes, adapters, retrieval systems and evaluation assets as they become economically and technically justified.
4. An explicitly opt-in device contribution network for bounded computation and, later, privacy-preserving model improvement.

The system must work without device contributions. Participation is an optional efficiency and research lane, never a prerequisite for learning, account access or core product functionality.

## 2. Non-negotiable trust rules

- No device is enrolled by default. Separate, plain-language consent is required for local model execution, shared compute, and model-improvement/training participation.
- Consent is granular, revocable, and visible in settings. Revocation stops new work and removes queued work that has not started.
- Never upload raw notes, messages, essays, voice recordings, papers, credentials, private files or identifiable learner histories as a side effect of opting into compute.
- Never expose provider keys, service-role keys, signing keys or privileged credentials to clients or peer devices.
- Device work is authenticated, signed, scoped, expiring, resource-bounded and independently verifiable. Untrusted clients cannot submit arbitrary executable code.
- Participation is paused when the user disables it or the device is on low battery, battery saver, thermal pressure, metered data, constrained connectivity or active high-priority use. User-configurable limits may be stricter.
- No hidden background execution, battery drain, bandwidth use, storage consumption or device-to-device discovery.
- A learner's academic outcomes, grades, access, ranking or quality of service must never depend on whether they donate compute or training data.
- Children and school-managed accounts require age-appropriate controls and guardian/school policy review before any contribution feature is enabled. The safe default is disabled.
- Provide a clear contribution history: task type, resource use, data categories involved, start/stop time and deletion/retention policy.

## 3. The four execution lanes

### A. Local inference

Run supported small or quantized models on the device. Use cases include classification, retrieval, drafting assistance, speech/text utilities, short explanations and offline study support.

- Web: feature-detect WebGPU/WASM and available memory; never assume support. Keep inference in a worker where possible and provide a server fallback.
- Android: use supported on-device runtimes and model formats; download models only on explicit request or a clearly disclosed unmetered prefetch setting.
- Windows: use an adapter for available CPU/GPU/NPU runtimes. Hardware acceleration is optional, not a requirement.
- All clients share task contracts, safety policy, evaluation criteria and output schemas. Runtime adapters may differ.

### B. Cloud model orchestration

A server-owned router selects from configured, policy-eligible providers. It handles task classification, model selection, retries, budgets, circuit breakers, timeouts, quality checks, caching and fallback.

- Provider credentials remain server-side.
- Provider choice is an implementation detail unless the user explicitly asks.
- Sensitive learner content is minimized and sent only to providers permitted by the product's privacy policy and user/school settings.
- Do not assume multiple models collaborating always improves accuracy. Use a small number of targeted calls, independent verification for high-impact answers, and cost/latency budgets.
- Preserve a useful traditional/offline path when providers are unavailable.

### C. ShadeCode-owned intelligence

Build capability in stages rather than attempting to train a foundation model immediately:

1. Curated, licensed and verified curriculum retrieval.
2. Task-specific evaluation sets and grading rubrics.
3. Prompt and tool orchestration with measurable quality.
4. Small specialist models, adapters or fine-tunes where data rights and evaluation justify them.
5. Distilled models for offline or low-bandwidth use.
6. Larger model training only when compute, rights, safety and economic evidence support it.

ShadeCode's defensible assets should include curriculum grounding, learning-state models, assessment/evaluation data with proper rights, workflow tools and reliable orchestration, not merely a generic chatbot.

### D. Opt-in cooperative device network

Start with non-sensitive, independently verifiable tasks that can be safely interrupted, such as approved batch preprocessing, public/appropriately licensed corpus transformations, synthetic-data generation, model evaluation and selected local inference requests.

Do not start by distributing arbitrary model training across student phones.

A future training lane may use federated learning:
- Training happens locally against an approved model and approved data scope.
- Only clipped, bounded model updates or statistics leave the device, never raw examples.
- Secure aggregation prevents the coordinator from inspecting an individual participant's update.
- Differential privacy is applied where appropriate, with documented privacy budgets and utility trade-offs.
- Minimum cohort thresholds, poisoning/anomaly detection, signed model versions, rollback and independent evaluation are mandatory.
- Participation is opt-in per training programme and can be withdrawn from future rounds.
- Data and update retention periods are explicit.

Federated learning is not automatically private. It requires secure aggregation, privacy analysis, robust aggregation and careful threat modelling. It must not be advertised as guaranteeing anonymity.

## 4. Task routing contract

Every AI task should declare:
- task type and sensitivity class;
- whether it can run locally, remotely or either;
- required quality and latency;
- maximum compute, data and monetary budget;
- whether user consent permits external processing;
- whether the result requires independent verification;
- whether the task is interruptible and safe to retry.

Recommended routing order:
1. Reuse a valid cached result when safe and context-appropriate.
2. Use local deterministic tools or a local model when capable and permitted.
3. Use the shared cloud router with the least-cost eligible provider meeting quality requirements.
4. Use a second model only for targeted verification or when the first result fails quality checks.
5. Fall back to a clear offline/traditional workflow if no safe route is available.

The router must not send sensitive content to a provider merely because that provider is available.

## 5. Shared cross-platform architecture

Create one versioned AI task contract and policy engine consumed by Web, Android and Windows. Client-specific modules are adapters only.

Conceptual components:
- IntelligenceTask: versioned request/response schemas and sensitivity labels.
- CapabilityRegistry: model/runtime capabilities and availability.
- ConsentLedger: user-controlled, granular contribution permissions.
- ResourceGovernor: battery, thermal, network, storage, memory and foreground-use limits.
- ModelRouter: server-owned external-provider orchestration and budgets.
- LocalRuntimeAdapter: Web, Android and Windows local execution.
- ContributionBroker: signed, expiring, bounded task assignment and result validation.
- FederatedRoundCoordinator: future secure aggregation and privacy-budget management.
- EvaluationHarness: task-specific quality, safety, bias and regression checks.

All three clients must expose the same user-facing capabilities where practical. Device-specific execution is permitted; policy, task contracts, privacy controls and result semantics must remain consistent.

## 6. Economics and infrastructure strategy

The objective is to reduce dependency on large dedicated AI infrastructure, not pretend compute is free.

- Prefer existing provider infrastructure where it is cheaper and more reliable than self-hosting.
- Use local inference to avoid unnecessary network calls.
- Cache reusable, non-sensitive results with strict user/tenant isolation.
- Use small specialist models and quantization for appropriate workloads.
- Use donated device compute only when its coordination, verification, support and energy costs are lower than alternatives.
- Measure total cost per successful task, including failed work, retries, bandwidth, storage, support, privacy engineering and model evaluation.
- Do not promise $0 operating costs or unlimited free AI. Free tiers, provider policies and model availability can change.

## 7. Delivery sequence

### Phase 0: Trust and measurement
- Define data sensitivity classes and provider eligibility.
- Inventory existing Web/Android model providers and local-runtime dependencies.
- Add task-level cost, latency, quality and failure telemetry without collecting prompt contents by default.
- Document consent language, revocation and retention.

### Phase 1: Local inference foundation
- Prototype one small model in Web and Android.
- Measure cold start, memory, battery, model download size, answer quality and offline reliability.
- Establish the common task contract and runtime capability negotiation.
- Keep cloud fallback available; no device contribution network yet.

### Phase 2: Unified intelligence router
- Move provider selection and policy to one server-owned service.
- Connect Web and Android through the same task contract.
- Add budgets, retries, circuit breakers, caching and independent verification.
- Add Windows when the native client exists.

### Phase 3: Explicit opt-in compute beta
- Add contribution settings, resource governor, task receipts and emergency stop.
- Use only public/licensed or synthetic non-sensitive workloads initially.
- Run a small invited beta and compare cost per verified task against cloud alternatives.
- Do not use participant devices for student-content processing by default.

### Phase 4: Federated improvement research
- Establish lawful data rights, consent and governance.
- Prototype federated learning with secure aggregation, differential privacy, robust aggregation and model rollback.
- Publish a plain-language explanation of what leaves a device and what can be inferred.
- Independent privacy/security review before any production training programme.

### Phase 5: ShadeCode model portfolio
- Distill and deploy small specialist models where benchmarks show a benefit.
- Consider fine-tuning or larger training only after sufficient high-quality licensed data, compute, evaluation and operating budget exist.

## 8. Release gates

No phase is complete until:
- consent defaults to off and revocation is tested;
- resource limits and interruption work on real supported devices;
- no raw private learner content is transmitted through the contribution lane;
- task contracts and authorization are tested across supported clients;
- model outputs pass curriculum, safety and regression evaluations;
- cost and quality are measured against the existing cloud baseline;
- users can inspect and stop participation;
- failure of the contribution network does not impair core learning.

## 9. Current implementation status

This document records the architecture decision only. It does not claim that local model execution, device contribution, federated training or a ShadeCode-owned foundation model is implemented or deployed.

Existing Web dependencies include @mlc-ai/web-llm; its presence is not proof that a production local-inference workflow is wired or tested. Android local inference and Windows native implementation require separate source and device verification.

**First engineering target:** establish the shared task contract and capability registry, then prototype and benchmark local inference in Web and Android. Do not ship background device contribution or federated training before the trust controls and evaluation gates are implemented.


## 10. Competition and public-impact positioning

### Working title

**ShadeCode: Affordable, Cooperative and Privacy-Preserving AI for Africa**

### Core proposition

ShadeCode aims to make capable AI more accessible by coordinating computation across the most appropriate available resources: a user's own device, approved existing model-provider infrastructure, and (only where explicitly enabled) a bounded cooperative device network. The system is designed for environments where data, electricity, connectivity and access to high-performance hardware can be constrained.

This is not a claim that phones can replace data centres or train frontier-scale models. It is a practical research and product programme to reduce unnecessary centralised inference, improve offline access, use existing infrastructure intelligently and explore cooperative computing where it is demonstrably beneficial.

### Problem statement

Many learners and small organisations face a combination of expensive or unreliable connectivity, limited device capability, constrained budgets and dependence on externally hosted AI services. Conventional cloud-only AI can make every interaction dependent on network availability, provider pricing and remote infrastructure.

### Proposed solution

A cross-platform intelligence layer that:
- runs appropriately sized models locally when a device supports them;
- routes harder tasks to existing model providers through a secure server-side gateway;
- coordinates specialist models selectively rather than calling many models indiscriminately;
- verifies important outputs against trusted curriculum sources, tools or independent checks;
- supports opt-in cooperative computation for carefully selected, non-sensitive and verifiable workloads;
- researches federated model improvement only after consent, privacy and security controls are independently evaluated.

### Why this is differentiated

The differentiator is the complete system, not any single model:
- offline-first learner experience;
- adaptive routing across local and remote intelligence;
- consistent task contracts across Web, Android and Windows;
- transparent resource and cost governance;
- privacy-preserving opt-in participation;
- curriculum-grounded evaluation and learning outcomes;
- deployment designed around real connectivity and device constraints.

### Demonstration concept: Distributed Cortex

A learner asks Cortex to explain a challenging Physics concept.

1. The client checks available local capabilities and whether the task can be handled offline.
2. A local model or deterministic learning tool handles the task if it meets the quality threshold.
3. Otherwise, the shared router selects an eligible external model within the task's privacy and cost policy.
4. A targeted verification step checks calculations, syllabus alignment or factual claims where needed.
5. Cortex adapts the next explanation using the learner's permitted learning history.
6. If connectivity is unavailable, the client provides the best available local or traditional learning path rather than failing silently.

The first demonstration should not depend on peer devices. Cooperative device participation is a later, separately consented demonstration.

### Evidence judges should see

A competition submission must show measured results, not just architecture diagrams or claims. Compare the same defined tasks across cloud-only, local-only and hybrid routes.

| Metric | What to measure |
|---|---|
| Answer quality | Accuracy against a reviewed task set and marking rubric |
| Cost | Total cost per successfully completed, quality-passing task |
| Latency | Median and tail response times, including cold starts |
| Data use | Network bytes per task and model download size |
| Offline reliability | Share of supported tasks completed without network access |
| Energy | Battery or energy impact on representative devices |
| Resource footprint | Peak memory, storage and CPU/GPU/NPU usage |
| Resilience | Behaviour when providers, connectivity or peer participants disappear |
| Privacy | Data categories transmitted, retention, consent and revocation test results |
| Learning impact | Improvement on pre/post assessments, not engagement alone |

Use a documented benchmark set, representative low- and mid-range devices, repeatable test conditions and confidence intervals where sample sizes allow. Publish limitations and negative results. Never compare unlike tasks or hide the cost of failed attempts, retries, model downloads or coordination.

### Competition pitch (short form)

ShadeCode is building a cooperative intelligence platform for affordable AI access in Africa. It combines on-device models, existing AI services and carefully governed opt-in computing so that useful intelligence can run closer to the learner, work through unreliable connectivity and avoid unnecessary cloud calls. Its first application is Cortex OS, a learning-control system for students. Rather than claiming that phones replace data centres, ShadeCode will prove where local and cooperative computing reduce cost, data use and infrastructure dependence without compromising privacy or educational quality.

## 11. Commercial and operational model

Potential value streams, subject to validation:
- ShadeCode Student subscriptions or institutional licensing for premium learning workflows;
- school and organisation deployments with managed policy, administration and support;
- paid API access or integration services for the shared intelligence layer, if demand emerges;
- specialist curriculum-grounded models and tools licensed to institutions;
- deployment, onboarding and support services.

Do not build a token, speculative compute marketplace or user-payment reward scheme as a prerequisite. Do not promise participants cash, credits or other rewards until the legal, tax, abuse, fraud and economic models are understood. Participation must remain voluntary and must not be required to access core learning.

The cost model must account for model-provider charges, hosting, storage, bandwidth, local model distribution, support, evaluation, security, moderation, failed tasks and the cost of operating the contribution network. Device contributions are only attractive when their full cost is lower than a suitable alternative.

## 12. Risks and mitigations

| Risk | Mitigation |
|---|---|
| Device battery, heat or wear | Default-off opt-in, strict resource governor, foreground and charging preferences, thermal/battery stop conditions |
| Privacy leakage | Data minimisation, task allowlists, local processing, no raw learner content in compute pool, independent review |
| Malicious or manipulated results | Signed tasks, sandboxing, redundant checks, reputation is not a substitute for verification, robust validation |
| Poisoned federated updates | Cohort thresholds, secure aggregation, anomaly detection, robust aggregation and rollback |
| Unequal device access | Never make participation a condition of access, grades, ranking or service quality |
| Provider outages or price changes | Multiple eligible providers, budget limits, local fallback and transparent degradation |
| Poor local model quality | Capability checks, task-specific thresholds, verified fallback and clear uncertainty |
| Coordination costs exceed savings | Benchmark total cost per verified task; discontinue uncompetitive workloads |
| Legal and child-safety exposure | Age-appropriate defaults, guardian/school review, documented data rights and independent legal/privacy review |
| Overstated environmental claims | Measure energy use across local devices and remote infrastructure; make no carbon-saving claim without lifecycle evidence |

## 13. Prototype acceptance plan

The first prototype should be deliberately small and measurable.

### Prototype A: Local + cloud hybrid Cortex
- One bounded learning task, such as a short concept explanation or question classification.
- A small, appropriately licensed local model in Web and Android where hardware supports it.
- A shared, versioned task schema and capability response.
- A server-side provider route for tasks that local inference cannot satisfy.
- A deterministic offline fallback.
- A reviewed evaluation set with answer-quality, latency, memory, download-size, data-use and energy measurements.

**Acceptance:** local execution works on documented supported devices; unsupported devices fall back cleanly; no provider secret is shipped to clients; the same task contract is used by Web and Android; and measured quality/cost trade-offs are published internally.

### Prototype B: Cooperative compute sandbox
Only after Prototype A and the trust controls are established:
- invited adult testers or an appropriately governed test group;
- default-off, separate consent;
- synthetic or public/licensed non-sensitive workloads only;
- signed, expiring tasks with strict CPU, memory, network, storage and time limits;
- visible pause, stop and revoke controls;
- task receipts and resource telemetry;
- comparison against an equivalent central service.

**Acceptance:** revocation and interruption are demonstrated; no raw private learner data is transmitted; invalid or malicious results are rejected; and the full cost per verified task is better than the baseline for at least one defined workload.

### Prototype C: Federated-learning research
A research-only phase, not a production promise. It requires data rights, threat modelling, secure aggregation, privacy-budget design, robust aggregation, independent review and a documented utility-versus-privacy evaluation before any real learner data is considered.

## 14. Governance and claims policy

- Distinguish shipped features, prototypes, research and future ambitions in every competition submission.
- Do not describe external models as ShadeCode-owned models.
- Do not call a system federated learning unless model updates are actually trained locally and aggregated under a documented protocol.
- Do not call a system private or anonymous solely because raw data is not intentionally uploaded; assess update leakage, metadata, logs and provider processing.
- Do not claim lower energy, lower cost or lower emissions until measured against a defined baseline.
- Keep model and dataset licences, provenance, permitted uses and attribution records.
- Maintain a public-facing explanation of opt-in participation, data flows, resource limits and withdrawal.
- Competition judges may inspect the prototype, benchmark methodology, consent flows and evidence supporting every impact claim.

## 15. Current status and next engineering decision

The architecture and competition proposition are documented. They are not implemented product capabilities. The existing local-model dependency in Web is only a dependency signal, not evidence of a working local inference feature. Android and Windows local runtime integration remain to be built and tested.

**Next engineering sequence:**
1. Resolve the current repository typecheck failure and restore green CI.
2. Inventory current Web and Android AI entry points, provider routing and local-runtime dependencies.
3. Define the shared versioned task contract and capability registry with contract tests.
4. Prototype one local learning task in Web and Android and benchmark it.
5. Unify provider routing behind a server-owned policy boundary.
6. Only then design the default-off cooperative-compute beta.
7. Keep federated learning research-only until privacy and security gates are independently met.

The immediate product priority remains completing and releasing ShadeCode Student. Distributed Intelligence must strengthen Cortex without becoming a reason to postpone the core student product.
