# Cross-Platform Capability Parity Contract

**Recorded:** 2026-12-19  
**Status:** Mandatory product and architecture requirement  
**Applies to:** Shadecode Student Web and every supported native client (Android, iOS, desktop, and future native targets).

## 1. Non-negotiable product rule

Shadecode Student is one cross-platform product, not a web edition plus reduced native editions. Every product capability we build must be available on Web and all supported native platforms. This includes online capabilities, APIs, AI, provider integrations, data services, synchronisation, content delivery, collaboration, communications, and future connected services.

A capability is not considered delivered if it works only in the browser, only in Android, or only on one selected platform.

## 2. What "everywhere" means

The same user-facing capability and equivalent product outcome must be available on every supported platform:

- **Backend APIs and online services:** all clients use the same supported service contracts and receive equivalent access, subject to the same authorization and safety rules.
- **AI and Cortex:** the same Cortex workflows, model/provider orchestration, retrieval, tools, memory policies, usage controls, and fallback behaviour are exposed across clients. Provider secrets remain server-side.
- **Learning and assessment:** lessons, courses, practice, past papers, exam simulation, marking, study plans, progress, insights, and other shipped learning workflows remain available across clients.
- **Account and data:** authentication, learner state, persistence, cross-device synchronisation, recovery, and conflict handling follow shared contracts.
- **Connected features:** notifications, communications, collaboration, content delivery, and integrations are implemented through cross-platform service contracts rather than being silently omitted from a client.
- **Offline operation:** each client has a platform-appropriate local implementation and a defined degraded/offline behaviour. Offline mode does not justify permanently removing an online capability from a platform.

## 3. Architecture rule

Prefer a shared capability layer and stable, versioned API contracts, with thin platform adapters:

1. Shared domain logic and capability definitions.
2. Shared server-side API/service contracts for online operations.
3. Shared authorization, validation, rate limits, provider routing, telemetry, and privacy controls.
4. Platform-specific presentation and device adapters for storage, notifications, files, background work, speech, camera, and other operating-system features.
5. Contract and integration tests that exercise every client against the same service behaviour.

Do not duplicate provider orchestration in individual clients. Do not embed provider API keys in web bundles or native packages. Do not make a native app depend on a browser-only endpoint or a web client depend on a native-only implementation.

## 4. Capability registry and parity gate

Every capability must have a registry entry recording:

- stable capability ID and user-visible outcome;
- API/service contract and owning shared module;
- Web status and each native platform's status;
- authentication, authorization, privacy and data-flow requirements;
- online, offline, retry, queue and synchronisation behaviour;
- platform adapters and any genuine OS-specific limitation;
- automated contract/integration tests and release evidence.

A feature cannot be marked complete until parity is verified on Web and every supported native target. If a platform is temporarily blocked, record it as incomplete, not as shipped. Exceptions must be explicit, technically justified, time-bounded where possible, and must not quietly remove core product functionality.

## 5. Delivery sequence for every new capability

- Define the user outcome and shared contract first.
- Implement or extend the shared service/domain layer.
- Add the Web client and every supported native client in the same delivery workstream.
- Add platform-specific adapters only where the operating system requires them.
- Test authorization, error handling, rate limits, offline recovery, sync, and equivalent results on each platform.
- Update the capability registry, master milestones, and release notes with evidence for each target.

Do not build a web-only feature and leave native parity as an indefinite future task, or vice versa.

## 6. Practical boundaries

"Available everywhere" means equivalent product capability, not identical UI or identical operating-system internals. Native clients may use native navigation, storage, notifications, speech, files, background execution, and device integrations. The web client uses browser-appropriate equivalents. Where a browser or operating system genuinely lacks an API, provide the best supported adapter or a clearly documented fallback while preserving the core user outcome.

A provider outage, quota limit, lost network connection, or platform-specific permission denial must produce consistent and honest fallback behaviour across clients. Do not imply every third-party provider is always available or free.

## 7. Acceptance criteria

- No shipped core capability is intentionally restricted to one platform.
- All clients use the same authoritative API contracts and security rules.
- All online integrations and AI capabilities are reachable from Web and every supported native client.
- Secrets remain server-side.
- Cross-platform tests prove equivalent authorization, data semantics, errors, and outcomes.
- Offline behaviour and eventual synchronisation are tested separately on each platform.
- The master milestone and capability registry identify platform-by-platform status and evidence.

**Standing rule: Build once at the capability/service level, expose it everywhere, and adapt the experience to each platform.**


## 8. Universal online capability rule

This rule explicitly covers **every API and online capability**, not only features traditionally labelled as cross-platform:

- All existing and future application APIs, Supabase Auth/REST/Edge Functions/RPCs, Cortex endpoints, AI model gateways, provider integrations, curriculum/content services, search, uploads/downloads, sync, messaging, collaboration, analytics and other connected services must be reachable from Web and every supported native client.
- The Web client and native clients must use the same versioned service contracts, identity model, authorization decisions, validation, privacy boundaries, quotas, error semantics and canonical data.
- Native clients must not be limited to a small hand-picked subset of endpoints. Web clients must not receive privileged capabilities that native clients cannot use.
- Online provider selection and fallback remain server-owned. Clients call the shared application service, never provider APIs with embedded provider credentials.
- A capability implemented through Supabase directly on a client must still be represented in the parity registry and tested against the same RLS, data and error contract. Prefer a shared server endpoint where business rules, secrets or orchestration require it.
- Platform-specific code may adapt transport, persistence, background execution, permissions and presentation. It must not fork product rules or remove online functionality.
- For every existing API, audit Web call sites, Android call sites, and each additional supported native client. Record absent clients as **not implemented / not verified**, not as parity.

### Required API inventory fields

For each API/service, record: stable ID; route/function/RPC; purpose; owning server module; auth/session requirements; roles/RLS; request and response schema/version; Web integration; Android integration; iOS integration; desktop-native integration; online/offline behaviour; retry/idempotency/sync rules; secrets/data classification; contract tests; and verification date.

### Release-blocking parity checks

1. Every online API/capability has a named entry in the registry.
2. Web and each supported native target can invoke the same capability through the authoritative contract.
3. The same account sees consistent authorized data and outcomes across clients.
4. Auth expiry, permission denial, rate limits, provider outage and network loss are handled consistently.
5. No client contains provider secrets or bypasses server-side authorization.
6. New API work includes Web and all supported native adapters/tests in the same milestone.

**No web-only APIs. No native-only online services. No reduced native provider chain.**
