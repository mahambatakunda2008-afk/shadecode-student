# Zero-Cost Infrastructure and AI Capacity Plan

**Date:** 2026-12-19  
**Status:** Proposed cost-control architecture and validation backlog  
**Scope:** Shadecode Student first; reusable infrastructure principles for Shadecode products  
**Decision boundary:** This document does not authorize DNS changes, production hosting migration, database migration, provider-key rotation, paid-resource activation or production AI routing changes.

## 1. Executive objective

Target the lowest sustainable operating cost while Shadecode Student grows toward 1,000 active learners. The engineering objective is **$0 in recurring hosting and AI inference charges where actual provider allowances permit**, not a promise that 1,000 students will always fit within free tiers.

The proposed design combines:
- Cloudflare Pages for static frontend assets where the app can be exported or split safely.
- Cloudflare Workers/Pages Functions for small edge endpoints that fit the Workers runtime and quotas.
- Supabase for the existing PostgreSQL/Auth system of record, subject to its free-tier limits and inactivity-pause risk.
- Cloudflare R2 or repository/CDN distribution for suitable static learning assets.
- A server-side AI gateway with provider-specific limits, caching, usage metering and graceful no-AI fallback.
- Pre-generated, curriculum-reviewed revision content for high-repeat topics.

**Important architecture constraint:** Shadecode Student is currently a substantial Next.js application with Node.js-specific dependencies and server routes. Cloudflare Pages is not a drop-in replacement for the existing Node.js runtime. The existing hosting audit documents API routes, Node-only PDF/image dependencies, long-running requests and scheduled work. A static Pages frontend can be considered independently, but every dynamic route must be migrated to a compatible Worker/Pages Function, another supported Node host, or an appropriate managed job runner and then tested. Do not switch the native app's API origin until parity is proven.

The existing infrastructure evaluation names Cloud Run in Johannesburg as the first full-application container pilot and Cloudflare as a front door/static/edge candidate. This free-tier proposal is an additional cost-minimization path to test, not a silent reversal of that decision. Compare both against the actual route compatibility matrix before selecting production architecture.

## 2. Workload assumptions: 1,000 learners is not a capacity guarantee

The submitted estimate of 10,000–30,000 page views/month for 1,000 active students is a planning hypothesis only. Actual usage depends on session frequency, page design, static asset sizes, offline behaviour, API polling, announcements, sync frequency, image/PDF delivery and caching.

Before committing to a capacity claim, collect:
- monthly active users and daily active users;
- page/static asset requests and transferred GB;
- Supabase uncached and cached egress;
- database size, CPU, connection count and query latency;
- Storage usage and signed-download traffic;
- Worker/Pages Function requests, CPU time and error rates;
- AI requests, input/output tokens, provider/model, cache-hit ratio, latency, 429s and spend;
- peak concurrency and exam-period burst patterns.

Run a load test using realistic anonymised/synthetic data and measured request profiles. Do not infer capacity from the student count alone.

## 3. Hosting and data stack

### 3.1 Cloudflare Pages and Workers

Current documented Cloudflare Pages behaviour:
- Static asset requests are free and unlimited on Pages.
- Pages Functions are billed as Workers requests.
- The Workers Free allocation is 100,000 requests/day shared with Pages Functions; daily quota resets at 00:00 UTC.
- If a Pages project has Functions, configure routing (including `_routes.json` where appropriate) so static paths do not invoke a Function unnecessarily.
- Workers Paid starts at $5/month. Do not activate it without explicit approval.

Sources:
- https://developers.cloudflare.com/pages/functions/pricing/
- https://developers.cloudflare.com/pages/functions/routing/
- https://developers.cloudflare.com/workers/platform/pricing/

**Use case:** static public website, downloadable/static revision assets, and small compatible edge endpoints. Do not assume the complete Next.js application or its Node-only APIs can run unchanged on Pages.

### 3.2 Supabase Free

Current published Free plan allowances include:
- 50,000 monthly active users;
- 500 MB database size per project;
- 5 GB uncached egress plus 5 GB cached egress;
- 1 GB file storage;
- two active Free projects per organisation (subject to plan rules);
- projects can pause after a week of insufficient activity.

The original proposal's “5 GB monthly egress” is incomplete: current pricing separates 5 GB uncached and 5 GB cached egress. The project still has shared CPU/RAM and database-size constraints, and a 50,000 MAU allowance does not imply that a production workload will fit.

Supabase says a few real database requests per day are usually enough to avoid inactivity pausing, but this is not guaranteed. A synthetic cron ping is not a production reliability strategy. Monitor project status and pause warnings; plan for recovery or a paid upgrade before schools depend on uninterrupted service.

Free-tier prompts/responses and student data must be assessed against Supabase's terms, security, backup and data-protection obligations. Never put secrets or unnecessary child data in cache entries.

Sources:
- https://supabase.com/pricing
- https://supabase.com/docs/guides/platform/free-project-pausing
- https://supabase.com/kb/faqs/platform/free-project-pausing

### 3.3 Static study assets and R2

Cloudflare R2 currently includes, on Standard storage:
- 10 GB-month storage;
- 1 million Class A operations/month;
- 10 million Class B operations/month;
- no egress charge for internet data transfer.

This is useful for public/licensed static assets and generated revision packs. It does not mean every object, operation or workload is free. Check copyright/licensing before distributing Cambridge/ZIMSEC papers, mark schemes or third-party material. Prefer assets Shadecode owns or is authorised to redistribute. Keep private learner work and sensitive records out of public buckets.

Sources:
- https://developers.cloudflare.com/r2/pricing/
- https://developers.cloudflare.com/r2/

### 3.4 Domain cost

A domain is a separate annual cost, not part of a free hosting tier. The earlier `.co.zw` quote of USD 4.99/year was not a completed purchase and must be reconfirmed with the registrar, including renewal price, taxes and DNS control. The submitted USD 15/year estimate is not a verified current quote.

At USD 15/year, the arithmetic average is USD 1.25/month, but this does not make the hosting stack itself cost USD 1.25/month. The total is only that low if all free allowances remain available and no other paid services, email, monitoring, backup or transaction fees are required.

## 4. Multi-provider AI routing

The current Student architecture already has provider-routing and usage-tracking foundations. The objective is not to spray every request across free providers. It is to route safely, preserve quality, prevent quota surprises and fail gracefully.

### 4.1 Candidate provider roles

| Provider | Proposed role | Current verified allowance / caveat |
|---|---|---|
| Google Gemini API | Primary for eligible text/multimodal tasks when its free model and project limits permit | Free model availability varies. RPM, input TPM and RPD are project/model-specific and should be checked in AI Studio. Limits are not a guaranteed shared pool. Free-tier data-use terms differ from paid tier. |
| Groq | Fast fallback for short text tasks | Limits are model- and organisation-specific. Current docs list free limits by model; for example, the listed `openai/gpt-oss-120b` free row shows 100 requests/day and 200K tokens/day, not a universal 1,000 requests/day. Check the account's live Limits page. |
| Cloudflare Workers AI | Edge-compatible fallback for supported models | 10,000 Neurons/day free allocation, reset 00:00 UTC. Some models require Workers Paid; free usage can return quota/capacity errors. A neuron is not the same thing as a request. |
| OpenRouter free models | Last-resort overflow / experimentation only | Free models are capped at 50 requests/day by default, with 20 requests/minute. The 1,000/day figure requires at least USD 10 in purchased credits, so it is not a $0 allowance. Free models may be unsuitable for production reliability. |

Sources:
- Gemini rate limits: https://ai.google.dev/gemini-api/docs/rate-limits
- Gemini pricing: https://ai.google.dev/gemini-api/docs/pricing
- Groq rate limits: https://console.groq.com/docs/rate-limits
- Cloudflare Workers AI pricing: https://developers.cloudflare.com/workers-ai/platform/pricing/
- OpenRouter free models: https://openrouter.ai/collections/free-models/
- OpenRouter pricing: https://openrouter.ai/pricing

The provider order must be chosen by task capability and observed reliability, not assumed quota volume. Image/PDF understanding, long lesson generation, marking and short definitions have different model needs. A provider that cannot meet the task's quality contract must not be selected merely because it is free.

### 4.2 Router requirements

Implement/retain one server-side gateway with:
1. task-specific provider eligibility and model allowlists;
2. per-provider request/token concurrency and daily budgets;
3. parsing of provider rate-limit headers and retry-after values;
4. circuit breakers with bounded cooldowns;
5. idempotency keys and bounded retries;
6. explicit per-request timeout and total latency budget;
7. provider fallback only for retryable failures (429, selected 5xx, transient network failures), not for invalid input or safety rejection;
8. prompt/response size limits appropriate to each task;
9. usage logging by feature, provider, model, tokens, latency, cache status and estimated cost;
10. hard paid-spend guardrails, defaulting to disabled until explicitly approved;
11. a no-AI fallback that preserves core study access when every provider is unavailable.

Do not expose provider API keys in Android or browser code. Never create extra API keys or accounts to evade provider rate limits. Do not route student content to a provider unless its data terms, retention and permitted use have been reviewed.

## 5. AI caching: reuse only safe, grounded answers

The proposal to hash normalized prompts and cache answers is directionally useful, but unsafe if applied to arbitrary learner prompts or unverified model output.

### 5.1 Cache only eligible reusable content

Good candidates:
- stable syllabus explanations for common topics;
- glossary definitions;
- formula explanations;
- generic worked examples;
- reviewed topic summaries and revision packs.

Do not shared-cache:
- personal learner records, submissions, marks, feedback or uploaded images;
- questions containing names, school identifiers or other personal data;
- time-sensitive answers;
- answers dependent on learner history or personalised Cortex context;
- unverified/generated assessment keys or marking judgements.

### 5.2 Cache key contract

Use a canonical key that includes at minimum:
- exam board and syllabus/code/version;
- subject and topic/subtopic identifier;
- language and requested level;
- task type and answer format;
- normalised prompt fingerprint;
- prompt/template version;
- model/provider generation version;
- curriculum corpus/version and source references.

A hash alone is not enough. Cache metadata must include:
- answer status (candidate, reviewed, approved, rejected, stale);
- reviewer/validation provenance where human-reviewed;
- created/updated/expiry timestamps;
- source references and syllabus version;
- quality checks and known limitations;
- cache-hit and invalidation counters.

Only approved, current, non-personal content should be shared across learners. A generated answer must not become “verified” merely because it was stored once. Provide a correction/invalidation path and re-review when the syllabus changes.

### 5.3 Expected savings

A 70%+ token reduction is a hypothesis, not a guaranteed outcome. Measure cache hit ratio and tokens avoided by task and topic. Compare answer quality, latency and stale-answer rate against uncached generation. Do not optimise token savings at the expense of correct syllabus coverage or exam marking quality.

## 6. Output budgets and mobile-data efficiency

A default 350–500 output-token cap may work for definitions or quick hints, but is too restrictive for some step-by-step explanations, essay feedback, proof walkthroughs, paper marking and multimodal tasks.

Use task-specific budgets:
- quick definition / hint: short;
- worked example: enough tokens for every reasoning step;
- lesson section: bounded by the section contract and quality checks;
- marking: bounded by mark allocation and evidence requirements;
- image/PDF tasks: include input size and image/page constraints.

Prefer concise structured answers where pedagogically appropriate. Measure completion, truncation, student success and bytes transferred. The goal is efficient learning, not artificially short answers.

## 7. Pre-generated revision packs

Pre-generation can reduce peak inference demand and improve availability:
- generate topic packs in a controlled CI/background job;
- ground every item in the registered ZIMSEC/Cambridge syllabus corpus;
- validate answers and mark schemes before publication;
- version by exam board, syllabus code, subject, topic and syllabus year;
- publish static JSON or other compact assets to an appropriate cache/CDN;
- retain a clear correction and withdrawal process.

Do not hard-code 02:00 CAT as a universal quota reset. Provider reset times differ: Cloudflare Workers AI resets at 00:00 UTC; Gemini daily quotas reset at midnight Pacific time; other providers may have their own windows. Schedule based on the provider's actual documented reset and local operational constraints, and avoid bursty jobs that compete with student usage.

## 8. Capacity and cost model

The proposed “0–1,000 students = $0 hosting and AI” table is a target scenario, not a forecast or guarantee.

| Layer | Candidate | Free allowance to validate | Main trigger for cost |
|---|---|---|---|
| Static frontend | Cloudflare Pages | Unlimited static asset requests | Dynamic Functions/Workers, build limits, compatibility or paid features |
| Edge/API | Workers Free | 100,000 requests/day shared with Pages Functions | Request/CPU/feature limits; Workers Paid starts at $5/month |
| Database/Auth | Supabase Free | 50,000 MAU, 500 MB DB, 5 GB uncached + 5 GB cached egress, 1 GB storage | DB size, egress, reliability needs, backups/support, inactivity pause |
| Static objects | R2 Standard | 10 GB-month, 1M Class A, 10M Class B, free egress | Storage/operation overages, non-free storage class |
| AI | Gemini/Groq/Workers AI/OpenRouter | Per-model/provider quotas, not a combined guaranteed pool | Quota exhaustion, model capacity, quality requirements, provider terms |
| Domain | Registrar | No universal free allowance | Annual registration/renewal and taxes |

There is no honest exact “student count at which we must upgrade” without measured usage. The upgrade trigger should be the first of:
- a provider quota or database/storage/egress limit repeatedly reached;
- sustained latency/error rate beyond the service target;
- insufficient backup, support or availability for schools;
- legal/security requirements not met by the free tier;
- a forecast showing the next billing period will exceed a hard approved budget.

Before any paid tier is enabled, produce a cost model from measured 30-day and peak-day usage, compare the cost per active learner, identify the revenue source and obtain explicit approval. Never silently enable auto-billing or paid overages.

## 9. Implementation work order

### F0 — Baseline and evidence
- [ ] Record current host, domain, DNS, deployment origin and environment-variable owners.
- [ ] Map every dynamic Next.js route to a target runtime and compatibility requirements.
- [ ] Capture current Supabase plan, project region, DB size, egress, storage and pause status.
- [ ] Capture per-provider model limits, terms, key status and current usage in the provider dashboards.
- [ ] Establish 30-day baseline for requests, AI tokens, cache ratio, errors, latency and transfer.

### F1 — Architecture compatibility
- [ ] Separate static assets from dynamic application routes.
- [ ] Prototype the public static website on Cloudflare Pages without changing production DNS.
- [ ] Test representative API routes on the proposed runtime, especially long-running lesson generation, paper parsing, image processing, auth/cookies and scheduled outbox processing.
- [ ] Compare Cloudflare-compatible routes against the existing Cloud Run container pilot and current Vercel baseline.
- [ ] Keep a tested rollback path and preserve the native API origin until parity is proven.

### F2 — AI efficiency and reliability
- [x] Audit the existing provider chain before adding duplicate routing logic (2026-12-19; see the implementation findings in [AI_PROVIDERS.md](AI_PROVIDERS.md)).
- [ ] Record live provider quotas and terms; remove unsupported hard-coded quota assumptions.
- [ ] Implement measured shared per-provider request/token budgets and hard paid-spend ceilings. Paid OpenAI remains opt-in only via `ALLOW_PAID_AI=true`.
- [x] Add Retry-After-aware 429/503 cooldown handling to OpenRouter and Cloudflare; regression tests added, CI pending.
- [ ] Design the curriculum-aware shared answer cache with approval/version/invalidation states.
- [ ] Add task-specific output budgets and truncation tests.
- [ ] Build and validate the first pre-generated O-Level revision pack.

### F3 — Load and cost validation
- [ ] Run synthetic 100, 300 and 1,000 learner workload profiles.
- [ ] Include exam-week bursts, slow mobile networks, retries, offline sync and cache cold-start.
- [ ] Measure database and egress usage, not just page views.
- [ ] Verify all provider fallback paths and the all-providers-down no-AI experience.
- [ ] Produce a cost-per-active-learner and upgrade-trigger report.

### F4 — Production migration gate
- [ ] All route parity and security tests pass.
- [ ] Privacy and data-processing review is complete for every AI provider.
- [ ] Backup/recovery, monitoring and incident procedures are tested.
- [ ] Cost ceilings and billing safeguards are approved.
- [ ] DNS/API-origin cutover and rollback are documented.
- [ ] Production migration receives explicit approval.

## 10. Decisions recorded

- Keep Supabase as the current system of record; do not add Firebase or another database merely to chase free quotas.
- Keep provider credentials server-side.
- Treat free AI providers as opportunistic capacity, not guaranteed production SLAs.
- Use caching only for reviewed, reusable, non-personal curriculum content.
- Use pre-generation for stable syllabus content, not unreviewed exam answers.
- Cloudflare Pages is a strong static/edge candidate, but is not yet approved as the complete Next.js application host.
- Keep the existing Cloud Run container pilot and current deployment as comparison/rollback baselines until measured compatibility proves a better option.
- Do not purchase a domain or activate paid infrastructure without a verified quote and explicit approval.

## 11. Source notes

Provider pricing and limits change. Re-check official provider documentation and the account-specific dashboard before each deployment decision. The third-party links in the original proposal are useful leads, not authoritative evidence for quotas or commercial terms.


## 12. Initial read-only production baseline (2026-12-19)

Supabase project `shadecode-student` (`zczdtffwzkctkxwmvalb`) was confirmed `ACTIVE_HEALTHY`, PostgreSQL 17.6.1.104, region `eu-west-1`. Read-only aggregate queries only; no rows were inserted, updated or deleted.

- Database size: 108 MB (112,921,747 bytes) at capture time.
- AI usage log table: 4,007 rows total.
- Storage: 58 objects; sum of object metadata sizes approximately 40,462,742 bytes. This is metadata-derived and should be reconciled with the provider's storage dashboard.
- AI activity in the rolling 30-day query: 698 provider attempts across six providers, 438 successes and 260 failures (62.8% overall attempt success rate).
- Provider breakdown: Gemini 368/498 (73.9%); Groq 68/103 (66.0%); Vercel AI Gateway 0/56; Caimex 1/14 (7.1%); OpenRouter 0/14; Cloudflare Workers AI 1/13 (7.7%).
- Gemini p50/p95 latency: 2.91 s / 10.00 s. Groq p50/p95: 1.89 s / 4.42 s.
- AI usage logs show only two distinct user IDs in the period. This is not a platform MAU count and must not be presented as total Student adoption.
- Latest AI usage log was 2026-12-11 03:32:45 UTC. No newer AI log was present at capture time; check whether telemetry stopped, traffic moved, or users simply did not invoke AI before drawing conclusions.
- The AI tracker cost estimate is not an invoice or dependable provider-cost measure. The old tracker used a generic OpenRouter fallback and stale zero-cost Cloudflare entries. On 2026-12-19 it was changed to return SQL NULL for unpriced models and to avoid updating monetary budgets with fabricated estimates. Static rates remain empty until current model/provider-specific rates are verified and explicitly configured. Existing historical log rows were not rewritten.

Still not measured: complete MAU/DAU, page/API request volume, egress, storage dashboard totals, peak concurrency, provider account quota consumption, and actual billed spend. These require host/provider dashboards or dedicated privacy-minimised metrics.


## 13. AI telemetry integrity follow-up (2026-12-19)

- Fixed a misleading fallback pricing behaviour: unpriced model IDs now produce `estimated_cost = NULL`, not a generic estimated amount or assumed free cost.
- Supabase schema inspection confirmed `ai_usage_logs.estimated_cost` is nullable.
- Unknown-price calls continue to log provider, model, prompt/completion token estimates, latency and success/failure; monetary budget counters are not incremented without a verified rate.
- Explicit rate configuration remains possible through `setModelCost`; populate only after matching the exact provider model ID and current official rate.
- Added unit tests for known explicitly configured test rates and unknown OpenRouter/Groq/Cloudflare model IDs.
- The previous full CI run: TypeScript passed, lint passed, 3,285 tests passed, 2 tests failed due mock responses lacking a `headers` object; build was skipped. The optional-header guard is fixed. Latest CI runs for the subsequent commits are pending at the time of this update.
- Do not use the historical logged estimated-cost aggregate in budgets, pricing, or forecasts until historical entries are reconciled. No production usage rows were changed.
