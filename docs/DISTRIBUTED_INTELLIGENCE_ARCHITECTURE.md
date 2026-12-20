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
