# Shadecode Master Roadmap & Progress Matrix

**Date:** 2026-09-02  
**Status:** Authoritative strategic/engineering tracker  
**Scope:** All Shadecode capabilities discussed in the September 1-2 product-design work, reconciled against the verified repository state and known production foundations.

> This is the master scope. The three education experiences are only one workstream. Shadecode is being built as a local-first learning operating system with shared intelligence, learning, assessment, creation, people, knowledge, safety and platform foundations.

## 1. North Star

**Learn → Practice → Make mistakes → Understand why → Adapt → Re-test → Master → Remember**

The system should improve the learner's next action from real evidence, remain useful when connectivity disappears, and preserve useful learning state over time.

## 2. Build / Release principle

**Build aggressively. Release progressively.**

The engineering target is capability completeness, not exposing every capability immediately. A capability can be built, tested and kept behind contextual/progressive release while the default experience remains focused for the learner's education level. See `docs/CAPABILITY_REGISTRY.md` for the separate engineering-truth and product-release views.

## 3. Status legend

- 🟢 **SHIPPED** — verified working capability/foundation exists.
- 🟡 **PARTIAL** — meaningful implementation exists but is incomplete or needs hardening.
- 🔵 **FOUNDATION** — architecture/data/UI groundwork exists; full end-user capability is not complete.
- 🟣 **IN DEVELOPMENT** — active execution priority.
- ⚪ **PLANNED** — agreed direction without sufficient implementation.
- 🔴 **REWORK / BLOCKED** — existing implementation needs correction before expansion.
- 🔬 **RESEARCH** — exploratory, not a current delivery dependency.

Status is conservative. A screen, API or prototype is not automatically a shipped capability.

---

# 4. Master Progress Matrix

## A. Cortex / Intelligence

| Capability | Status | Current truth / next move |
|---|---|---|
| Cortex intelligence layer | 🟡 | Existing production surface; unify evidence, state and recommendations. |
| Canonical learning events | 🟢 | Canonical authenticated ingress and durable `cortex_events` exist; ingress is persistence-only. |
| Event idempotency | 🟢 | Canonical identity is enforced by durable storage. |
| Account-scoped offline event queue | 🟢 | Queue is owner-scoped and only flushes events for the active learner. |
| Learning observation adapter | 🟢 | Canonical events translate into Cortex observations, including optional graded percentage evidence. Aggregate-only completions are excluded from mastery observations. |
| Topic mastery | 🟡 | Established `topic_mastery` store is authoritative; shared score transition and richer reducer now feed the production exam consumer, with broader evidence consumers still to migrate. |
| Rich learning-state reducer | 🟢 | Deterministic pure reducer exists for mastery, retention, confidence, stability, exposure, error rate, response speed, improvement and uncertainty; first real evidence establishes the mastery baseline. |
| Durable richer mastery projection | 🟣 | First production consumer is now wired through graded exam topic results. Remaining work is idempotent evidence identity, broader consumer integration and browser verification. |
| Retention / confidence / stability / exposure | 🔵 | Durable fields exist; deterministic reducer exists; calibration remains. |
| Error rate / response speed | 🔵 | Durable fields exist; richer evidence semantics remain. |
| Prerequisite health | 🔵 | Durable field exists; graph-backed inference remains. |
| Recent improvement / uncertainty | 🔵 | Durable fields exist; longitudinal semantics remain. |
| Learning DNA | ⚪ | Planned unified learner model. |
| Knowledge graph | 🔵 | Direction/data relationships defined; broad implementation remains. |
| Concept prerequisites | 🔵 | Architecture direction exists; graph inference remains. |
| Weak-area detection | 🟡 | Existing Cortex/analytics signals; canonical evidence integration remains. |
| Mistake intelligence | 🟡 | Existing analysis foundations; taxonomy/longitudinal patterns remain. |
| Forgetting radar | ⚪ | Planned. |
| Adaptive intervention engine | ⚪ | Planned after evidence/mastery semantics stabilize. |
| Next-best-action engine | 🔵 | Recommendation foundations exist; needs stronger evidence loop. |
| Recommendation engine | 🟡 | Existing recommendations; unify decision model. |
| Reflection engine | ⚪ | Planned. |
| Learning Replay | ⚪ | Planned. |
| Longitudinal learning | 🔵 | Data foundation exists; cross-time intelligence remains. |
| Tutor / Examiner / Coach / Analyst roles | 🟡 | Existing role-like capabilities across Cortex, exams and planning; consolidate semantics. |
| Career intelligence | 🟡 | Careers surface exists; evidence-based recommendations remain. |
| Multi-agent Cortex | 🔬 | Research until role separation is justified. |
| Model routing | 🟡 | Provider routing exists; local/cloud policy needs expansion. |
| Local specialized models | 🔬 | Research. |
| Quantization / distillation / pruning | 🔬 | Engineering research, not a product milestone. |
| AI provenance / safety | 🟡 | Principles and foundations exist; broaden across generated content. |

## B. Learning OS

| Capability | Status | Current truth / next move |
|---|---|---|
| Learn | 🟡 | Major production surface; evidence integration and coverage need work. |
| Curriculum-aware learning | 🟡 | Existing curriculum workflows; broader coverage required. |
| Deep lessons | 🟡 | Existing foundation; coverage/structure expansion remains. |
| Personalized explanations | 🟡 | AI capability exists; tie more tightly to learner state. |
| Multiple solution paths | ⚪ | Planned. |
| Show Your Work | 🟡 | Existing math/learning direction; expand structured evidence. |
| Question mutation | ⚪ | Planned. |
| Adaptive difficulty | 🟡 | Partial assessment/learning foundation. |
| Micro-learning | ⚪ | Planned. |
| Flashcards | 🟡 | Existing/partial revision capability; evidence-driven generation remains. |
| Revision packs | 🟡 | Foundations exist; make adaptive/offline-aware. |
| Personalized revision | 🟡 | Timetable/recommendation foundations; strengthen Cortex loop. |
| Oral learning | ⚪ | Planned. |
| Explain-it-like-X | ⚪ | Planned. |
| Curiosity / Why mode | ⚪ | Planned. |
| Real-world learning | ⚪ | Planned. |
| Cross-subject connections | ⚪ | Knowledge-graph dependency. |
| Personal Textbook | ⚪ | Planned. |
| Formula Book | 🔵 | Direction/foundation; unify as learner-owned artifact. |
| Concept Atlas | ⚪ | Planned. |
| Mistake Museum | ⚪ | Planned. |
| Local knowledge packs | 🔵 | Direction exists; packaging pipeline remains. |
| Local-language learning | ⚪ | Planned, Zimbabwe-first. |

## C. Assessment / Exam Intelligence

| Capability | Status | Current truth / next move |
|---|---|---|
| Exam Simulation | 🔴 | Existing surface has prior reliability issues; stabilize and browser-verify before expansion. |
| Real past-paper mode | 🟡 | Exam Hub/past-paper foundations exist. |
| Paper ingestion | 🟡 | Bulk ingestion work exists; mapping/coverage remains. |
| Question extraction | 🔵 | Structured ingestion direction exists; question database needs maturity. |
| Question provenance | 🔵 | Required architecture; broaden consistently. |
| Syllabus/topic mapping | 🟡 | Known ingestion gap. |
| Mark schemes | 🟡 | Resource pipeline foundation; coverage remains. |
| Examiner reports | ⚪ | Authorized-source integration planned. |
| Paper Intelligence | 🔵 | Architecture direction; implementation remains. |
| Question Forge | ⚪ | Planned shared generation engine. |
| Question similarity | ⚪ | Planned. |
| Topic frequency analysis | ⚪ | Planned. |
| Paper Replica | ⚪ | Planned. |
| Weakness Paper | ⚪ | Planned. |
| Quick Fire | ⚪ | Planned. |
| Boss / Nightmare | ⚪ | Planned. |
| Recovery assessments | ⚪ | Planned misconception-repair loop. |
| Post-exam intervention | 🟡 | Recommendation foundations exist; make evidence-driven. |
| Assessment analytics | 🟡 | Existing analytics; unify with Cortex state. |
| Cambridge | 🟡 | Core supported target; coverage must keep expanding. |
| ZIMSEC | 🟡 | Core supported target; coverage must keep expanding. |
| University / TVET assessment | 🔵 | Direction/foundation only. |

## D. Math / Science / Practical Intelligence

| Capability | Status | Current truth / next move |
|---|---|---|
| Cortex Verify | 🟡 | Existing Workmate/CortexVerifyPanel; consolidate Mark Mode and Help Mode, integrate SNAP & EXTRACT as shared capture/extraction, and complete offline + cross-platform workflows. |
| Handwriting recognition | 🔵 | Image/math direction exists; robust reasoning extraction remains. |
| Step-by-step working analysis | 🔵 | Direction exists; structured evidence needed. |
| Graph intelligence | ⚪ | Planned. |
| Physics-aware tutoring | 🟡 | Existing curriculum/AI capability; formal subject intelligence remains. |
| Chemistry-aware tutoring | 🟡 | Partial generic/curriculum capability. |
| Biology-aware tutoring | 🟡 | Partial generic/curriculum capability. |
| Practical simulator | ⚪ | Planned. |
| Measurement / uncertainty lab | ⚪ | Planned. |
| SNAP & EXTRACT (within Cortex Verify) | 🟡 | Android has local ML Kit OCR and a private text library. Web/PWA now has consent-gated cloud transcription, editable text review, and local IndexedDB source-image/artifact recovery; local browser OCR and Android-to-shared-Verify handoff remain incomplete. Desktop parity, graph/diagram semantics, structured tables/equations, PDF image OCR, audio/video, and irreversible visual redaction remain future work. See `docs/architecture/SNAP_AND_EXTRACT_LOCAL_FIRST_2026-10-26.md` and `docs/architecture/CORTEX_VERIFY_2026-11-13.md`. |
| Diagram understanding | ⚪ | Planned. |

## E. Creation / Projects / Research

| Capability | Status | Current truth / next move |
|---|---|---|
| Project Studio | 🟡 | Production surface with strong evidence/integrity foundations; finish-line verification remains. |
| Project planning | 🟢/🟡 | Staged workflow and deterministic production planning exist. |
| Research mode | 🔵 | Direction/foundations. |
| Research Vault | 🔵 | Direction/foundations. |
| Evidence collection | 🟡 | Project evidence capture exists. |
| Provenance / integrity | 🟡 | Existing project integrity work; broaden. |
| Portfolio | 🔵 | Direction exists. |
| Presentations | 🔵 | Direction/scaffolding exists. |
| Reflection | ⚪ | Planned. |
| STEM / science challenges | ⚪ | Planned. |
| Data Lab | ⚪ | Planned. |
| Creative mode | ⚪ | Planned. |
| Visual programming | ⚪ | Planned. |
| Coding Lab | 🟡 | Project/coding foundations exist; dedicated lab remains. |
| Algorithm visualisation | ⚪ | Planned. |
| Robotics | 🔬 | Future research/creation track. |
| Cortex Game Factory | 🔬 | Future research/creation track. |

## F. Engagement / Gamification

| Capability | Status | Current truth / next move |
|---|---|---|
| XP | 🟡 | Existing; centralization/reconciliation needed. |
| Levels | 🟡 | Existing foundation. |
| Achievements | 🟡 | Existing; event/completeness gaps remain. |
| Streaks | 🟡 | Existing. |
| Daily Challenges | 🟡 | Existing. |
| Leaderboards | 🟢 | Existing. |
| Missions | 🔵 | Direction; make missions evidence-driven. |
| Collections | 🔵 | Direction. |
| Learning worlds | ⚪ | Planned. |
| Gamified mastery | 🟡 | Connect rewards to meaningful learning evidence. |
| Weekly leagues | ⚪ | Planned. |
| Friend battles | ⚪ | Planned with safety controls. |
| Controlled class challenges | ⚪ | Planned. |
| Primary-safe rewards | 🟡 | First Discovery activity has child-safe local star rewards; broader reward system remains. |

## G. Education Experiences

| Experience | Status | Scope |
|---|---|---|
| Shadecode Student | 🟢 | Current production experience for Secondary/Cambridge/ZIMSEC. |
| Shadecode Discovery | 🟣 | First Primary Number Explorer vertical slice is implemented at `/discovery`; browser/E2E verification remains. |
| Shadecode Campus | 🔵 | University/Polytechnic/TVET architecture foundation; product surface remains planned. |

## 5. Current execution order

1. **Evidence spine:** canonical event ingress, offline queue, durable persistence, deterministic observation.
2. **Mastery reconciliation:** shared score transition and deterministic richer reducer are now implemented; one production exam consumer persists the richer state, while remaining evidence consumers still need migration and idempotency verification.
3. **Offline sync protocol:** authenticated revision/conflict path is live for `tasks`, `subjects`, and `learn_lessons`; ownership hardening is represented in source migration.
4. **Verification:** authenticated, offline, reconnect, replay/idempotency, and browser/E2E coverage.
5. **Primary vertical slice:** Number Explorer now uses a unique activity instance ID so repeated runs cannot collapse into one canonical event identity. Verify the complete My Day → activity → attempt → feedback → learning event → mastery → next activity loop, then add the next Primary activity.
6. **Student hardening:** stabilize Exam Simulation and connect the mature evidence loop to existing Student surfaces.
7. **Campus foundation:** extend shared platform contracts only where real Campus requirements demand it.
8. **Capability expansion:** continue implementing the underlying capability registry while controlling which capabilities are exposed by default in each experience.

## 6. Documentation synchronization contract

Whenever engineering changes a capability, update the relevant architecture/status document in the same workstream. Do not describe a prototype as shipped. The repository, production database and deployment behavior are the sources of truth.

## 7. September 2 engineering checkpoint

- **Capability registry:** 🟢 added `docs/CAPABILITY_REGISTRY.md` to separate engineering capability completeness from progressive product release.
- **Discovery event identity:** 🟢 each Number Explorer run now has a unique persisted activity instance ID; question and completion event identities are scoped to that run.
- **Aggregate evidence semantics:** 🟢 aggregate-only completion events are explicitly excluded from mastery observations to prevent future double-counting when question evidence is already present.
- **Richer-state reducer:** 🟢 deterministic pure reducer now treats the initial mastery value as a placeholder and uses the first real evidence as the baseline; later evidence uses the shared 70/30 transition.
- **Durable richer projection:** 🟣 the graded exam topic consumer now persists the reducer's richer state into `topic_mastery` alongside the existing compatibility fields. Broader consumer migration and idempotent replay verification remain.
- **Offline sync ownership:** 🟢 live ownership hardening and matching source migration remain in place.
- **Discovery Primary:** 🟣 first Number Explorer activity remains implemented; browser/E2E verification is still required.
- **Production deployment:** 🟡 do not call the latest engineering changes production-shipped until the corresponding Vercel deployment is observed and browser-verified.

## 8. Immediate next engineering moves

1. Add browser/E2E coverage for `/discovery`, offline resume, canonical event replay, and sync conflicts.
2. Make richer projection idempotent at the evidence-consumer boundary and document which event types are mastery-bearing versus analytics-only.
3. Stabilize and browser-verify Exam Simulation.
4. Audit Learn completion/question evidence call sites.
5. Add the next Primary activity only after the first loop is verified.
6. Continue filling the capability registry in dependency order, while keeping default UI release progressive.


---

## 9. Economic Intelligence & Commercial Systems

**Status:** 🟣 Strategic workstream approved; research and implementation planned.  
**Canonical workstream:** `docs/strategy/SHADECODE_ECONOMIC_INTELLIGENCE_AND_COMMERCIAL_SYSTEMS_2026-12-19.md`

ShadeCode will build around verified economic realities affecting schools, parents, and learners. This workstream covers Zimbabwe-first macroeconomic intelligence, affordability research, SCS institutional finance operations, dual-currency recordkeeping, Student pricing/unit economics, school-calendar commercial planning, and country-by-country African market readiness.

### Workstream milestones

| ID | Milestone | Status |
|---|---|---|
| EICS-01 | Establish dated economic source register and verify macro/education claims | ⚪ Planned |
| EICS-02 | Conduct school, bursar, parent, and learner affordability discovery | ⚪ Planned |
| EICS-03 | Define shared currency and money-domain contract | 🟡 In Progress |
| EICS-04 | Design SCS fee-account, reminder, receipt, and reconciliation workflows | 🟡 In Progress |
| EICS-05 | Prototype USD/ZiG recordkeeping without processing payments | 🟡 In Progress |
| EICS-06 | Verify web/native API parity and offline-safe behavior | ⚪ Planned |
| EICS-07 | Validate Student pricing and cost-to-serve | ⚪ Planned |
| EICS-08 | Validate SCS pricing and institutional procurement | ⚪ Planned |
| EICS-09 | Complete payment-provider and regulatory assessment | ⚪ Planned |
| EICS-10 | Pilot reconciliation through an authorized partner, subject to gates | ⚪ Planned |
| EICS-11 | Establish official-calendar-based commercial operations | ⚪ Planned |
| EICS-12 | Complete first regional country-readiness pack | ⚪ Planned |
| EICS-13 | Establish recurring-revenue and contribution-margin reporting | ⚪ Planned |

**Non-negotiable controls:** Never hardcode exchange rates; preserve original amount/currency and dated rate provenance; distinguish payment records from confirmed settlement; do not process or custody funds without appropriate authorization; separate gross payment volume from ShadeCode revenue; verify economic claims against original dated sources; maintain web/native capability parity and safe offline boundaries.

See the canonical workstream document for detailed scope, acceptance evidence, security/privacy requirements, research protocol, and execution order.


### Software-linked revenue extensions

**Canonical strategy:** `docs/strategy/SHADECODE_ECONOMIC_INTELLIGENCE_AND_COMMERCIAL_SYSTEMS_2026-12-19.md`

ShadeCode will test high-fit, software-linked revenue beyond subscriptions while protecting engineering focus. Candidate streams: fixed-scope SCS onboarding/data migration; rights-cleared digital revision packs; capped exam revision programmes; and, only after provider/legal approval, payment-partner integrations. Inventory-heavy hardware and unrelated labour-intensive services are deferred.

| ID | Milestone | Status |
|---|---|---|
| EICS-14 | Define fixed-scope SCS onboarding and migration offer | ⚪ Planned |
| EICS-15 | Pilot onboarding/migration with a consenting institution | ⚪ Planned |
| EICS-16 | Audit content rights and define revision-pack production workflow | ⚪ Planned |
| EICS-17 | Validate paid digital revision-pack demand | ⚪ Planned |
| EICS-18 | Assess capped revision-programme pilot | ⚪ Planned |
| EICS-19 | Complete payment-provider commercial and technical assessment | ⚪ Planned |
| EICS-20 | Establish per-stream revenue and contribution-margin reporting | ⚪ Planned |
| EICS-21 | Establish hardware deferral and exception criteria | ⚪ Planned |

**Guardrails:** No assumed 70–90% margins or guaranteed revenue. Measure actual costs, hours, taxes, provider fees, refunds, disputes, and contribution margin. Obtain authority/consent for school-data migration; verify content rights and quality; apply safeguarding for minors; never impose undisclosed payment fees or process/custody funds without required authorization. Separate one-time revenue and gross payment volume from recurring software revenue.


### Implementation checkpoint: shared money foundation

**Status:** 🟡 In progress. The repository now contains `src/lib/money/currency.ts` and `src/lib/money/currency.test.ts`. The module stores amounts as integer minor units, parses decimal strings without floating-point storage, and converts currencies only with an explicit rational rate plus effective timestamp and source. No live rate is embedded.

This is the first code foundation only. It does not yet constitute SCS fee accounts, invoices, receipts, reconciliation, payment processing, or complete web/native integration. Execute the tests and build the ledger/API/UI layers before marking the relevant milestones complete.

| ID | Implementation milestone | Status |
|---|---|---|
| EICS-22 | Implement shared exact-money and auditable FX primitives | 🟡 In Progress |


### Implementation checkpoint: SCS fee ledger

**Status:** 🟡 In progress. Added migration `20261219190000_school_fee_ledger_v1.sql` and shared authenticated API `/api/school/finance/ledger`.

Implemented in code:
- Role-checked school charge creation.
- Payment reporting as pending evidence.
- Explicit staff/admin review to confirm or reject reported payments.
- Audit events for financial actions.
- Currency-separated ledger output and balances.
- Direct client table access revoked; reads and writes use secured database functions.

Not yet implemented or verified: migration application, role-matrix SQL tests, full test/type-check execution, parent/guardian access, invoice generation, web/native UI, offline queue, provider integrations, and external bank/provider reconciliation.

| ID | Implementation milestone | Status |
|---|---|---|
| EICS-23 | Build SCS fee ledger, secured RPCs and shared web/native API | 🟡 In Progress |


### Implementation checkpoint: SCS Finance Desk

**Status:** 🟡 In progress. The repository now contains a first administration web interface at `/school-finance`, plus authenticated institution/learner discovery at `/api/school/finance/institutions`. It uses the shared fee-ledger API at `/api/school/finance/ledger`.

Implemented in source:
- Active administrator/staff institution discovery; no arbitrary institution IDs are exposed by the discovery endpoint.
- Authorized learner roster retrieval.
- Fee-charge entry and payment-report entry.
- Currency-separated balances and recent ledger activity.
- Pending payment review with explicit confirm/reject actions.

Remaining: test Supabase migration application, SQL authorization matrix, type-check/lint/unit tests, browser acceptance, learner/guardian views, native administration integration, and offline-safe synchronization. The desktop sidebar now shows the Finance Desk link only when the authenticated discovery API returns an active administrator/staff institution. Do not treat a committed route as a verified production workflow.

| ID | Implementation milestone | Status |
|---|---|---|
| EICS-24 | Build SCS Finance Desk web administration interface | 🟡 In Progress |


### Implementation checkpoint: learner self-service school fees

**Status:** 🟡 In progress. Added `/my-school-finance` and `GET /api/school/finance/my-ledger`. A new RPC discovers only the caller's active student memberships; the API derives institution IDs on the server and fetches each ledger for the authenticated learner's own ID. The learner view is read-only and shows balances by currency plus fee activity.

The shared currency module now also formats arbitrary-size integer minor-unit balances without converting the ledger amount through floating-point arithmetic. Unit coverage was added for large values, negative values, zero-decimal currency formatting, and invalid input.

Remaining: apply the migration, test student/staff/admin/unauthenticated access, run CI and browser acceptance, add guardian relationship/consent controls before any parent access, and integrate the read-only view into native clients.

| ID | Implementation milestone | Status |
|---|---|---|
| EICS-25 | Build learner self-service school finance view | 🟡 In Progress |


### Implementation checkpoint: Android learner finance parity

**Status:** 🟡 In progress. The Android Student client now includes `NativeMySchoolFinanceScreen` and a `NativeApi.loadMySchoolFeeLedgers` method. It discovers only the signed-in learner's active school memberships, then calls the same secured ledger RPC with the authenticated learner ID. Balance arithmetic uses `BigInteger` and preserves currency separation.

Remaining: Android CI/emulator verification, account-scoped offline read cache with freshness metadata, and equivalent integrations for other native clients. Android calls the shared secured Supabase RPC contract directly; it does not call the Next.js server route.

| ID | Implementation milestone | Status |
|---|---|---|
| EICS-26 | Integrate learner finance into Android Student | 🟡 In Progress |


### Implementation checkpoint: school administration API foundation

**Status:** 🟡 In progress. Added authenticated `/api/school/admin` transport for institution group listing, directory search, institution membership assignment, group creation, and group membership assignment. It reuses existing database RPCs for authorization rather than duplicating permission rules in the route.

Implemented in source: `/school-admin` workspace for group creation, directory search, institution membership assignment, and class roster management, with a role-aware sidebar entry. Remaining: invitation/acceptance workflow, role-matrix and API tests, database/runtime verification, and native-client integration. This is not a guardian relationship system and does not enable parent access.

| ID | Implementation milestone | Status |
|---|---|---|
| EICS-27 | Add authenticated school administration API foundation | 🟡 In Progress |
