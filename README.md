# Shadecode Student

**A personal learning system that continuously learns how you learn.**

Shadecode Student is the current production experience in the wider Shadecode education platform. It is built around one idea: studying should not be a collection of disconnected tools. Lessons, questions, mistakes, exams, projects, revision and progress should become useful evidence that helps decide what the learner should do next.

Built with a strong focus on Cambridge and ZIMSEC learners, Shadecode is expanding across primary, secondary, university, college and polytechnic/TVET study. The long-term product family is **Shadecode Discovery** for Primary, **Shadecode Student** for Secondary and exam-focused learning, and **Shadecode Campus** for tertiary/project-oriented learning. They share a common intelligence foundation rather than becoming cloned codebases.

> **Observe → Understand → Predict → Act → Evaluate → Learn**

## Current product surface

- **Cortex** — learning-intelligence foundations, insights, weak-area signals and recommendations
- **Learn** — AI-assisted, curriculum-aware learning workflows
- **Exam Simulation** — timed assessment and performance workflows
- **Exam Hub** — past-paper and question-bank workflows
- **Cortex Verify** — Mark Mode and Help Mode share SNAP & EXTRACT; web/PWA now supports consent-gated cloud transcription, editable text review, and private local capture recovery. Android already has bundled on-device OCR; shared offline parity is still in progress.
- **Project Studio** — staged project planning, evidence capture, integrity checks, recovery and learner-owned document assembly
- **Study organisation** — tasks, timetables, focus sessions and analytics
- **Gamification** — XP, levels, achievements, streaks, daily challenges and leaderboards
- **Careers explorer**
- **PWA / local-first foundations** — useful state is being moved toward durable local storage and reliable synchronization

Feature maturity varies. The project distinguishes shipped foundations from strategic roadmap items instead of presenting prototypes as finished intelligence.

## Shared platform direction

Shadecode is converging on a shared platform with three specialized experiences:

| Experience | Learner context | Primary design goal |
|---|---|---|
| **Discovery** | Primary | Curiosity, play, foundations and safe exploration |
| **Student** | Secondary, Cambridge, ZIMSEC | Mastery, independence, revision and exam readiness |
| **Campus** | University, college, polytechnic/TVET | Coursework, research, projects, skills and careers |

Underneath them is **Cortex OS**, a shared learning-intelligence layer for learner state, curriculum, evidence, mastery, memory, interventions and local-first intelligence. The learner's useful academic history can persist across transitions without forcing every education level into one UI or data model.

**Master scope and live progress:** `docs/MASTER_SHADECODE_ROADMAP_2026-09-01.md` is the authoritative matrix for all discussed workstreams, including Cortex, Learning, Assessment, Creation, Engagement, Primary, Student, Campus, Teacher/School, Parent, Knowledge, Offline/Local-first, Trust/Platform and Business. It is broader than the three-experience architecture.

**Execution register and growth plan:** `docs/MASTER_WORK_REGISTER_AND_GROWTH_PLAN_2026-10-24.md` consolidates current execution priorities, verification rules, privacy-respecting sharing, honest reviews, owned educational content, outreach, and measurement. It supplements the strategic roadmap; it does not replace architecture or implementation evidence.

See `docs/PRODUCT_VISION_2026-09-01.md`, `docs/PRIMARY_DISCOVERY_V1.md` and `docs/architecture/PLATFORM_BOUNDARIES.md` for the product and architecture records.

## Canonical learning evidence

The core architecture is:

`product action → source event → canonical normalization → authenticated durable persistence → learning observation/mastery state → intervention → measured outcome`

The canonical event boundary is `POST /api/intelligence/events`. Events are persisted idempotently in `public.cortex_events`, preserving canonical identity and source provenance. Browser delivery is queue-backed for offline/retry behavior. Topic learning state continues to use the established `topic_mastery` store rather than introducing a competing mastery system.

See `docs/architecture/canonical-learning-events.md` for the implementation contract.

Cortex should reuse the existing mastery, weak-area, retention and recommendation semantics. A foundation model can explain, tutor or generate content, but it must not become the deterministic source of truth for learning state.

## Product roadmap

The complete roadmap is maintained in `docs/MASTER_SHADECODE_ROADMAP_2026-09-01.md`.

### Current priority

1. Make the existing learning evidence spine trustworthy.
2. Reconcile local learning-state, existing mastery blending and durable mastery semantics.
3. Audit offline persistence and sync/revision behavior.
4. Stabilize Learn and Exam Simulation.
5. Connect real learner actions to evidence, state and useful next actions.
6. Expand assessment intelligence and curriculum coverage.
7. Build Primary, Campus, Teacher/School and Parent capabilities on the shared spine instead of cloning systems.

### Direction after the spine is trustworthy

- Mistake intelligence and prerequisite graph;
- Learning DNA and retention/forgetting intelligence;
- Question Forge and Paper Intelligence;
- Concept Atlas, Mistake Museum and Personal Textbook;
- Snap & Learn and handwriting intelligence;
- Primary Discovery activity loops;
- Campus/TVET academic workflows;
- teacher and parent intelligence;
- offline learning packs and local AI research;
- school-local infrastructure research.

## Evidence and safety principles

- Never fabricate mastery, scores, interviews, measurements, observations or project evidence.
- Preserve source provenance wherever generated content depends on external material.
- Keep deterministic calculations and learning-state rules separate from generative AI.
- Server-side authorization and RLS remain authoritative.
- Do not introduce peer-to-peer student data sharing or foundation-model training as hidden dependencies.
- Prefer reversible, observable changes over silent mutations.
- Primary experiences require stronger child-safety and teacher/parent boundaries.

## Infrastructure and cost-control strategy

The $0-first hosting and AI capacity proposal is documented in `docs/ZERO_COST_INFRASTRUCTURE_AND_AI_CAPACITY_PLAN_2026-12-19.md`. It evaluates Cloudflare Pages/Workers, Supabase Free, R2, quota-aware multi-provider routing, curriculum-safe answer caching and pre-generated revision packs. This is a validation plan, not a promise that 1,000 students will fit within free tiers or an approval to migrate production. The existing Next.js API surface has Node-specific and long-running routes; route parity, load tests, privacy review, cost measurements and rollback must pass first. See also `docs/INFRASTRUCTURE_EVALUATION.md`, `docs/HOSTING_DEPENDENCY_AUDIT_AND_MIGRATION_PLAN_2026-12-14.md` and `docs/AI_PROVIDERS.md`.

## Offline and intelligence strategy

Shadecode is being engineered for real student conditions, including unreliable connectivity. Offline is a product requirement, not a fallback screen. The goal is for lessons, questions, diagrams, notes, progress, timetable, tasks, projects and selected intelligence to progressively remain useful without an internet connection, with deterministic synchronization when connectivity returns.

For AI, the project investigates **useful intelligence at low latency, low cost and small device footprint**. Compression is an engineering tool, not the product goal. Quantization, distillation, specialization, retrieval, caching and routing are evaluated according to actual learning utility.

## Positioning

Shadecode is not trying to win by being another general-purpose chatbot. Its potential moat is:

**deep curriculum + persistent learner state + adaptive intervention + offline/edge intelligence + measurable learning outcomes.**

The long-term question is:

> **Does the system measurably improve what the learner does next?**

## Business direction

The product should prove value and retention before aggressive monetization. Possible future models include a meaningful free tier, optional Student Plus capabilities, school plans and education infrastructure/API products. Pricing remains experimental rather than a committed promise.

## Tech stack

- **Framework:** Next.js App Router + TypeScript
- **Database/Auth:** Supabase Postgres, RLS and Auth
- **AI:** routed provider chain with local/cloud research evolving independently of deterministic learning state
- **Hosting direction:** Cloudflare-first web delivery with Supabase services. A production cutover is not yet verified; do not treat Cloudflare as live or Vercel as retired until the deployed SHA, route compatibility, secrets, data flows, and rollback are tested.
- **PWA:** `@ducanh2912/next-pwa`
- **Testing:** Vitest
- **CI:** GitHub Actions
- **Monitoring:** Sentry

## Getting started

```bash
npm install
npm run dev
```

Never commit secrets. Environment requirements belong in deployment configuration.

| Command | Purpose |
|---|---|
| `npm run dev` | Local development server |
| `npm run build` | Production build |
| `npm run start` | Serve a production build |
| `npm test` | Run Vitest |
| `npm run lint` | Run ESLint |
| `npm run test:curriculum` | Run curriculum data tests |

## Documentation map

- `docs/MASTER_SHADECODE_ROADMAP_2026-09-01.md` — **authoritative master scope, status matrix and execution priorities**
- `docs/ZERO_COST_INFRASTRUCTURE_AND_AI_CAPACITY_PLAN_2026-12-19.md` — $0-first infrastructure, AI quotas, caching, pre-generation and load-test gates
- `docs/INFRASTRUCTURE_EVALUATION.md` — hosting options, runtime compatibility and deployment decision record
- `docs/AI_PROVIDERS.md` — provider routing, diagnosis and quota-aware fallback policy
- `docs/GROWTH_FEEDBACK_REPUTATION_PLAN_2026-10-18.md` — student pilot, feedback loop, retention metrics, honest reviews and repeatable growth experiments
- `docs/GROWTH_FEEDBACK_REPOSITORY_AUDIT_2026-10-18.md` — source audit plus verified production feedback schema/RLS observations and feedback abuse-control remediation status
- `docs/DB_MIGRATION_DRIFT_AUDIT_2026-10-19.md` — read-only comparison of production Supabase migration ledger and tracked SQL files, with a safe reconciliation procedure
- `docs/FEEDBACK_PILOT_KIT_2026-10-19.md` — practical two-week student pilot kit with recruitment, participant guidance, metrics and honest-review guardrails
- `docs/BETA_RELEASE_GATE_2026-12-12.md` — beta readiness gates, offline acceptance, cohort protocol and stop criteria
- `docs/ADOPTION_SWOT_ZIMBABWE_AFRICA_2026-10-25.md` — adoption SWOT, positioning, low-data/cost hypotheses, pilot gates and first growth metrics for Zimbabwe and African learners
- `docs/PRODUCT_VISION_2026-09-01.md` — expanded product vision and platform direction
- `docs/PRIMARY_DISCOVERY_V1.md` — Primary Discovery first implementation contract
- `docs/architecture/PLATFORM_BOUNDARIES.md` — shared platform and experience ownership
- `docs/architecture/canonical-learning-events.md` — canonical learning-event contract and durable implementation
- `docs/architecture/CORTEX_INSPIRED_ARCHITECTURE_CONTRACT.md` — system-wide cortex-inspired design contract for every Shadecode Cortex, including Student / Cortex OS
- `docs/PROJECT_STATUS_2026-08-29.md` — current product truth and release posture
- `docs/architecture/project-studio-finish-line.md` — Project Studio completion boundary
- `docs/LEARNING_EXPERIENCE_V2.md` — Learning Experience direction
- `docs/CANVAS_AND_TOOLING_V2.md` — shared Canvas and tooling direction
- `docs/ARCHITECTURE.md` — system architecture
- `docs/AUDIT_2026-08.md` — reliability/schema audit history
- `.cortex/tasks.md` — executable engineering roadmap

## Documentation synchronization rule

The master roadmap is updated whenever meaningful implementation changes. Architecture changes update architecture records; user-visible capabilities update product copy and the public landing page where appropriate; database changes are recorded in migrations; discovered differences between documentation and runtime are resolved in favor of verified runtime behavior.

## Engineering discipline

Before opening a PR:

```bash
npm run lint
npx tsc --noEmit
npm test
npm run build
```

CI and production deployment checks remain part of the release gate. Automation can accelerate implementation, but it does not replace review or verification.
