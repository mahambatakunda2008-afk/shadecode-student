# Hosting Dependency Audit and Migration Plan

**Date:** 2026-12-14  
**Scope:** `main` branch repository review  
**Decision:** Cloudflare for the official Shadecode website; no permanent dependency on Vercel, Netlify, or Render for Shadecode Student. Preserve essential backend capabilities and data services.

## Executive finding

We can remove the *hosting-provider dependency*, but we cannot safely remove the backend. The native Android client is real Kotlin/Jetpack Compose and does not embed the Next.js website in a WebView. It currently uses Supabase directly for core account/data operations, while at least two native capabilities still call the deployed Next.js API:

- Cloud Cortex lesson generation: `NativeCloudCortex` -> `/api/learn/generate`.
- Cortex Verify: `NativeVerifyApi` -> `/api/cortex/verify`.

The web application is a dynamic Next.js application with a substantial App Router API surface. It is not currently a static website that can simply be copied to Cloudflare Pages. Its API handlers include authentication, AI provider routing, curriculum grounding, rate limiting, server-side Supabase access, and other application logic.

**No existing hosting project, DNS record, or database has been deleted. Three JWT-protected Supabase Edge Functions (`native-exam-paper`, `native-focus-complete`, and `native-task-complete`) now cover three native route families. Existing web traffic has not been globally switched.**

## Confirmed repository findings

### 1. Native Android architecture

- `android/README.md` identifies Android as a Kotlin/Jetpack Compose native client, not a WebView wrapper.
- The native client uses Supabase Auth/REST, Room, DataStore, WorkManager and native Cortex components.
- `NativeApi.kt` sets its base URL from `BuildConfig.SUPABASE_URL` and performs direct Supabase Auth/REST/RPC operations. Task completion, focus completion and past-paper signed URLs now call Supabase Edge Functions directly.
- `NativeCloudCortex.kt` and `NativeVerifyApi.kt` now read `BuildConfig.APP_BASE_URL`; neither contains a hardcoded Vercel fallback. Their respective routes remain on the configured Next.js app origin until migrated.
- The Android build receives `SHADECODE_APP_URL` through the `android.yml` workflow. Its current configured value has not been inspected and must not be assumed to have changed from Vercel.
- `MainActivity.kt` constructs `NativeVerifyApi`; the adapter is therefore part of the native application path.
- The Android README explicitly says native feature parity is incomplete. Removing the web deployment does not itself complete native parity.

### 2. Next.js backend and web runtime

- Root `package.json` uses Next.js build/start scripts and includes server-side dependencies.
- The repository contains a large `src/app/api/**` route surface.
- `/api/learn/generate` uses Node crypto, Next request/cookie APIs, Supabase SSR/service clients, Cortex runtime execution, curriculum grounding, learner evidence, quality checks and rate limiting.
- `/api/cortex/verify` uses Supabase authentication/context, shared Cortex provider routing, Gemini/OpenAI fallback, image processing and structured output validation.
- The README now describes Cloudflare-first hosting as the target, while explicitly stating that production cutover is not verified.
- A source recheck on 2026-12-26 found that `src/app/layout.tsx` no longer imports Vercel Analytics or Speed Insights and its canonical metadata is a relative `/` URL. The two analytics packages remain unused direct dependencies in `package.json`; PR #746 proposes removing them and is awaiting CI. The broader source/reference audit is not exhaustive.

### 3. Native API endpoint inventory

The native client uses these application-server routes in addition to direct Supabase REST/Auth. The two AI adapters now use the configured app origin, not a hardcoded Vercel default:

| Native operation | Current Next.js route | Migration requirement |
|---|---|---|
| Lesson generation | \`POST /api/learn/generate\` | Preserve provider chain, curriculum grounding, learner evidence, quality gates and recoverable saves |
| Mark / Help (Verify) | \`POST /api/cortex/verify\` | Preserve JWT auth, visual evidence consent, image limits, structured validation and provider fallback |
| Task completion | \`PUT /api/tasks/[id]/complete\` | Preserve ownership checks and XP/progress side effects |
| Focus completion | \`POST /api/focus/complete\` | Preserve validation, session recording and XP side effects |
| Exam paper signed URL | \`GET /api/native/exam-hub/papers/[id]\` | Preserve authorization and signed storage URL behavior |
| Exam Sim generation | \`POST /api/native/exam-sim/generate\` | Preserve subject access, question quality and server-side AI credentials |
| Exam Sim marking | \`POST /api/native/exam-sim/mark\` | Preserve attempt identity, marking, persistence and Cortex/outbox events |

This inventory means native Vercel dependence is broader than the two AI adapters. The exact route implementations must be migrated and tested before the current app origin can be switched away from the existing deployment.

### 4. Scheduled and automated work

- The current `.github/workflows/process-exam-outbox-supabase.yml` runs every 15 minutes and calls the Supabase Edge Function `process-exam-outbox` directly at the project's Supabase Functions endpoint, using the `CRON_SECRET` header. It does not call a Vercel-hosted Next.js route.
- The Edge Function owns the durable outbox processing path; the current scheduled workflow no longer depends on the old `shadecodestudent.vercel.app/api/internal/process-exam-outbox` endpoint.
- Other GitHub Actions workflows run CI, Android builds, curriculum checks and Cortex automation. GitHub Actions is a CI/automation runner, not a replacement web host, and should remain where useful.
- `.github/workflows/publish-portable-image.yml` is a manual OCI image publishing workflow to GHCR. GHCR is an artifact registry, not a required application host.

### 5. Hosting configuration visibility

The Supabase project `shadecode-student` is active and healthy. It now has three deployed Edge Functions: `native-exam-paper` (version 2), `native-focus-complete` (version 1), and `native-task-complete` (version 4); all use `verify_jwt=true`. The recursive tracked-file tree contains no root `vercel.json`, `netlify.toml`, `render.yaml` or `wrangler.toml` deployment configuration. The repository does contain `worker/index.js`, but its comments and implementation identify it as service-worker code for browser push notifications, not a Cloudflare deployment worker.

This means the official-site Cloudflare deployment configuration is not established by this Student repository alone. It may live in a separate website/worker repository or in the Cloudflare dashboard.

## Target architecture

| Responsibility | Target |
|---|---|
| Official Shadecode website | Cloudflare Pages/Workers and Cloudflare DNS |
| Android application | Native Android; no web-hosting dependency for navigation or core UI |
| Desktop application | Native desktop distribution when its implementation is ready |
| Authentication, database, RLS, durable learner records | Supabase |
| Native cloud lesson generation | Cloudflare Worker or Supabase Edge Function |
| Native Cortex Verify | Cloudflare Worker or Supabase Edge Function |
| Exam completion outbox processing | Supabase Edge Function + Supabase Cron, or a secured GitHub Actions invocation of a Supabase Edge Function |
| Source control and CI | GitHub |
| Native release artifacts | GitHub Releases / approved distribution channel |
| Optional AI providers | Server-side only; never expose provider secrets in native clients |

The default preference should be **Supabase Edge Functions for database-adjacent authenticated jobs** and **Cloudflare Workers for public edge/API workloads where Cloudflare is already the chosen platform**. Choose per workload, not by adding another hosting platform.

## Migration sequence

### Phase 0: Freeze destructive changes

- Do not delete Vercel, Netlify or Render projects yet.
- Do not remove old deployment URLs until all consumers have been migrated.
- Do not remove Next.js API handlers merely because native code is being migrated.
- Keep existing production data, Supabase policies, migrations and secrets intact.

### Phase 1: Complete dependency inventory

- Search the full tracked source tree for Vercel, Netlify and Render domains, SDKs, analytics, environment variables, workflow URLs and deployment assumptions.
- Classify each reference as: runtime-critical, build-only, telemetry-only, documentation, stale URL or deployment configuration.
- Identify every API endpoint actually called by the native client and by any external client.
- Identify which web-only routes remain required while the web/PWA experience is supported.
- Record all scheduled jobs, webhooks, file storage and release-download paths.

### Phase 2: Move native API dependencies

1. Extract the lesson-generation business logic into a provider-neutral server module.
2. Expose it through a Cloudflare Worker or Supabase Edge Function with Supabase JWT validation.
3. Preserve curriculum grounding, learner evidence, quality gates, rate limits, provider fallback, logging and recoverable local-save behavior.
4. Move Cortex Verify with its multipart image limits, consent handling, authorization, structured output checks and provider fallback.
5. Change Android adapters to use explicit build configuration for the new API origin; do not hardcode a Vercel domain.
6. Add contract tests and native integration tests before switching production traffic.
7. Keep the old Next.js endpoints temporarily for the web client until the web migration/retirement decision is complete.

### Phase 3: Move background processing

- Port exam outbox processing without weakening the claim-token lease, idempotency or retry semantics.
- Prefer a Supabase Edge Function invoked by Supabase Cron if the required extensions and project configuration support it.
- Alternatively, have GitHub Actions call the secured Edge Function directly.
- Verify all completion, failure, retry and duplicate-delivery cases before disabling the Vercel route.
- Keep curriculum and other GitHub Actions automation that already talks directly to Supabase.

### Phase 4: Remove platform-specific residue

- Remove Vercel Analytics and Speed Insights only after deciding on replacement telemetry or explicitly choosing no client analytics.
- Replace Vercel canonical metadata and public links with the official domain when it is configured and verified.
- Update README, deployment docs, release notes and workflow URLs.
- Remove unused provider SDKs and configuration only after a full import/reference scan and successful build.
- Remove Vercel/Netlify/Render deployment hooks and projects only after traffic, logs, scheduled jobs and external consumers are confirmed migrated.

### Phase 5: Decide the fate of the web/PWA app

There are two valid paths:

**A. Keep the web/PWA experience:** deploy the dynamic Next.js application on Cloudflare Workers using a compatible Next.js adapter (for example, OpenNext for Cloudflare), then test every server route and runtime constraint. Cloudflare Pages static hosting alone is not sufficient for the current dynamic app.

**B. Retire the web/PWA product experience:** only after native parity and a deliberate user migration. Keep the official Shadecode website on Cloudflare and retain the Next.js code in source control until all required functionality and data workflows are accounted for.

The current audit does not authorize choosing B automatically. Native parity is still incomplete.

## Acceptance criteria before Vercel can be retired

- No native runtime request depends on a Vercel URL.
- Native lesson generation works with authentication, quality checks, learner context, provider fallback and local recovery.
- Native Verify works for text and consented visual evidence.
- Exam completion outbox jobs process and retry correctly without Vercel.
- All critical web/PWA flows either run on the replacement runtime or have been deliberately retired after user migration.
- CI, Android builds, database contract tests and end-to-end tests pass.
- Canonical URLs, downloads, deep links, authentication redirects and email links use verified destinations.
- Production logs confirm no meaningful traffic remains on the old deployment.
- Rollback instructions and a tested recovery path exist.

## Current status

| Work item | Status |
|---|---|
| Confirm native Android is not a WebView wrapper | Verified |
| Identify direct Supabase native data path | Verified in source |
| Identify native Vercel API dependencies | Seven route families confirmed; three now call Supabase directly and the two AI adapters no longer hardcode Vercel |
| Recheck scheduled exam-outbox job (2026-12-26) | Current workflow calls the Supabase Edge Function directly; the old Vercel route is no longer used by this schedule |
| Recheck Vercel analytics and canonical metadata (2026-12-26) | Root layout has no analytics imports and canonical metadata is relative; unused package dependencies are proposed for removal in PR #746; full reference audit remains open |
| Identify all external consumers and all provider references | Not yet exhaustive |
| Select final Edge Function/Worker split | Pending implementation design |
| Remove hardcoded Vercel origin from native generation and Verify adapters | Committed; adapters now use `BuildConfig.APP_BASE_URL` |
| Migrate native past-paper signed URL endpoint | Source committed; Supabase Edge Function v2 active with `verify_jwt=true`; full authenticated request test still pending |
| Migrate native focus completion endpoint | Source committed; Edge Function v1 active; focus session RLS confirmed; guarded `increment_profile_xp` migration applied; full authenticated request test still pending |
| Migrate native task completion | Source committed; `native-task-complete` v4 deployed with `verify_jwt=true`; Android client now calls Supabase directly. Canonical event IDs preserve the existing curriculum-resolution rules. Authenticated request test pending |
| Supabase Edge Function inventory | `native-exam-paper` v2, `native-focus-complete` v1 and `native-task-complete` v4 deployed; JWT verification enabled on all |
| CI on latest migration audit commit | Typecheck, lint, tests and production build passed; Android App build passed |
| Android workflow on latest migration audit commit | Build completed successfully |\n| Migrate native server routes (generation, Verify, tasks, focus, papers, Exam Sim) | Task completion, focus completion and paper signed-URL migrated in source and deployed; four AI/Exam Sim route families still use the app backend |
| Migrate exam outbox processor | Portable Supabase Edge Function `process-exam-outbox` v3 ACTIVE; Supabase GitHub Actions workflow now runs every 15 minutes and supports manual dispatch; first successful invocation still pending verification |
| Remove Vercel deployment | Not authorized; blocked by dependencies |
| Confirm official-site Cloudflare configuration in this repository | Not present in tracked root configuration |

**Bottom line:** Cloudflare can be our only hosting platform for public web presence, while Supabase remains our essential backend service. Vercel, Netlify and Render are not permanent requirements. The safe route is to migrate the small set of native Vercel dependencies first, then handle the much larger web/PWA runtime deliberately.

## Portable Cortex AI runtime: implementation findings (2026-12-14)

The shared AI execution path is not just a provider HTTP call. The current `src/lib/ai.ts` runtime owns provider ordering, per-provider hard timeouts, retry-after handling, circuit breakers, Gemini/Groq hedging, chain-budget sharing, multimodal routing, curriculum grounding and non-blocking usage telemetry. Cortex calls it through `src/lib/cortex/runtime/execution.ts`. Exam Sim generation and marking both enter through this shared Cortex boundary.

The shared runtime currently imports Next.js alias-based modules and reads Node-style `process.env`. Curriculum grounding and AI usage tracking each create privileged Supabase clients using the server-side service-role credential. This means a safe Edge Function migration needs a portable runtime boundary and explicit server-side environment injection; simply copying the two Exam Sim route handlers would not work and would risk dropping safeguards.

The Vercel project environment inventory was inspected by variable name only; secret values were not decrypted or copied. Existing provider variable names include `CAIMEX_API_KEY`, `GROQ_API_KEY`, `GEMINI_API_KEY` and numbered Gemini keys, `OPENROUTER_API_KEY`, `CLOUDFLARE_API_TOKEN`, and `OPENAI_API_KEY`. The inventory did not show `AI_GATEWAY_API_KEY`. Optional model/account settings may use code defaults. Presence in Vercel does not mean a credential is configured in Supabase.

The connected Supabase management tools currently expose Edge Function deployment and inspection, but no production Edge Function secret-setting operation. Do not read/decrypt provider secrets just to move them. Before a portable runtime can serve production AI requests, the required provider credentials must be added securely to Supabase Edge Function Secrets (or another approved server-side secret store), and a non-secret configuration check plus authenticated end-to-end test must pass.

**Current migration gate:** portable runtime extraction and secret provisioning are not yet complete. Exam Sim generation, Exam Sim marking, Learn, Verify and scheduled exam-outbox processing remain on their existing server paths. No native traffic has been switched to an unverified AI endpoint.


## Exam outbox portability implementation (2026-12-14)

- Added `supabase/functions/process-exam-outbox/index.ts` and deployed Supabase Edge Function `process-exam-outbox` (version 2, ACTIVE).
- The function is a server-side worker. It uses the Supabase-injected service-role credential and requires a SHA-256 digest comparison with a constant-time byte comparison for the shared-secret header (`x-cron-secret`) before doing any work. Platform JWT verification is disabled because the worker authenticates the scheduled caller with its own shared secret; this is not a public unauthenticated job.
- The worker preserves the existing database sequence: claim up to 10 jobs with `claim_exam_completion_outbox`; persist the durable `exam.completed` Cortex event; record exam score memory; project each topic mastery result; record completion analytics; invalidate recommendation cache; and finish the claim-token lease. Failed jobs are returned to pending through the existing retry/backoff RPC.
- The old Next.js worker and existing scheduled workflow remain untouched. No job processing traffic has been redirected yet.
- A separate manual GitHub Actions workflow, `.github/workflows/process-exam-outbox-supabase.yml`, is added as the first controlled invocation path. It uses the existing repository secret `CRON_SECRET` and calls the Supabase function.
- The user confirmed that the Supabase `CRON_SECRET` has now been configured. The new workflow has been changed from manual-only to `workflow_dispatch` plus a 15-minute schedule. The existing Vercel schedule remains untouched as a fallback until the first successful Supabase run is verified.
- Supabase deployment is ACTIVE (version 3 after the project secret update). A real secret-backed processing run has not yet been observed. The existing outbox row is already `completed`, but that predates verification of the new worker; it is not evidence that this function processed it.


## Cortex AI portability readiness endpoint (2026-12-14)

- Added and deployed `supabase/functions/cortex-ai-health/index.ts` as Supabase Edge Function `cortex-ai-health` (version 1, ACTIVE, `verify_jwt=true`).
- The endpoint requires an authenticated Supabase user and reports only boolean provider-secret presence and Gemini key-slot count. It never returns secret values.
- Provider readiness covers Gemini (including numbered key slots), Groq, OpenRouter, Cloudflare Workers AI, Caimex, and optional paid OpenAI. Vercel AI Gateway is deliberately excluded from the portable runtime.
- This is a readiness probe only. It does not generate content, change native routing, or claim that provider secrets are configured. It explicitly reports that portable circuit breakers, curriculum grounding and AI usage telemetry are not yet migrated.
- The portable AI migration still needs a shared Deno-compatible provider runtime, curriculum grounding/data-access adapter, telemetry adapter, and route-specific migrations for Learn, Verify, Exam Sim generation and marking. Existing Vercel routes remain unchanged until those replacements pass authenticated tests.


## 2026-12-26 source recheck

The December 14 audit above is historical evidence and some statements have since changed:

- The current README describes Cloudflare-first web delivery as the target and explicitly says the production cutover is not verified.
- The current root layout does not import or render Vercel Analytics or Speed Insights. The canonical metadata uses a relative `/` URL, not the old Vercel hostname.
- `@vercel/analytics` and `@vercel/speed-insights` remain in the root dependency manifest and lockfile on `main), despite no imports in the inspected root, authenticated-app or public layouts. PR #746 removes these two unused direct dependencies; its CI validation is pending.
- The repository still contains `public/vercel.svg`; it has been retained pending a complete reference check.
- This source recheck does not establish that Vercel is retired. Native/API route origins, scheduled jobs, environment variables, external consumers, the Vercel project and GitHub App integration still require a complete migration audit and verified cutover.


The scheduled exam-outbox path was rechecked on 2026-12-26. The current workflow is `.github/workflows/process-exam-outbox-supabase.yml` and invokes the Supabase Edge Function directly. This removes that particular scheduled-job dependency on Vercel; it does not establish that all runtime routes or external consumers have been migrated.


## Stacked validation note (2026-12-27)

The Vercel analytics dependency cleanup is validated on top of the survey-interruption correction in PR #744. The survey fix suppresses optional feedback UI on active learning routes and keeps the prompt collapsed elsewhere. This is a validation dependency only; it does not change the Cloudflare-first hosting target or represent a hosting cutover.

The survey-fix base branch now explicitly allows pull requests targeting it to run the repository CI and offline-browser workflows. This makes the stacked dependency-cleanup PR independently verifiable before either branch is merged.
