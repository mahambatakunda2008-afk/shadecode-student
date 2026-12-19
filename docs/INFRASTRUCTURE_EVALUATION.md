# Shadecode Infrastructure Evaluation

**Status:** assessment and pilot plan  
**Date:** 2026-12-12  
**Scope:** Shadecode Student first; reusable decisions for Shadecode's other products  
**Production policy:** no production migration, DNS change, database migration, or paid-resource activation as part of this evaluation.

## Executive decision

Keep the current Vercel production deployment untouched while evaluating alternatives. The existing portable-container branch is the starting point for the container pilot; do not create a second Docker implementation. The leading pilot is **Google Cloud Run in Johannesburg (africa-south1) using a standard Node.js container**, with **Cloudflare in front for DNS/CDN/security only after a controlled test**. Evaluate Netlify as the managed Next.js comparison. Keep Supabase as the system of record.

Do not adopt Cloudflare Workers/vinext as the first SC Student migration target. It is worth a separate compatibility experiment, but the existing app uses Node.js-specific dependencies and a custom offline service worker. Do not introduce Firebase as a second database/auth platform without a specific requirement that Supabase cannot meet.

This is a hypothesis to test, not a final vendor selection.

## Repository facts verified

Repository: mahambatakunda2008-afk/shadecode-student, default branch main.

- Next.js 16 (package manifest currently declares ^16.3.6), React 18, TypeScript 6 and npm lockfile v3.
- Supabase SSR and Supabase JS are used for authentication/data access.
- Node-specific dependencies include @napi-rs/canvas, pdf-parse, pdfjs-dist and sharp.
- next.config.ts declares @napi-rs/canvas and pdfjs-dist as server external packages and explicitly includes the PDF.js worker for /api/learn/paper.
- The paper-learning API route explicitly selects the Node.js runtime and declares maxDuration = 90.
- Offline support is implemented by a hand-maintained public/sw.js registered at the root scope. The worker deliberately does not intercept API calls or writes.
- Sentry is configured. The package manifest also contains Vercel Analytics and Speed Insights dependencies, which need a portability review.
- **Main branch:** no root Dockerfile or .dockerignore is present. An existing branch, infra/portable-container-host, contains a Node.js 24 multi-stage Dockerfile, .dockerignore, Next.js standalone output, /api/ping health route, and ARM64/x86-64 smoke workflows. Both architecture smoke workflows reported success (runs 23 and 18). However, that branch is 71 commits ahead of main and 4 commits behind main, so it must not be merged wholesale without review.
- A clean pilot branch, infra/cloud-run-pilot, has now been created from current main. It selectively reuses the container approach, sets the runtime port to 8080 for Cloud Run, and adds fresh x86-64 and ARM64 build-and-smoke workflows. These new runs are pending/in progress; do not call the new pilot verified until both pass.
- The manual OCI publishing workflow has also been copied onto main, but main does not yet contain the Dockerfile it expects. Do not run that publishing workflow on main until the portable container files are safely integrated and the build is verified.
- No root Netlify config, Cloudflare Wrangler config, Firebase App Hosting config, or Cloud Build config was found on main.

## Candidate roles

| Candidate | Proposed role | Initial decision |
|---|---|---|
| Google Cloud Run | Full Node.js application container and background services | First hosting pilot |
| Cloudflare | DNS, CDN, WAF/DDoS protection; later R2/Queues where useful | First infrastructure pilot, not app-runtime migration |
| Netlify | Managed Next.js comparison deployment | Second hosting pilot |
| Vercel | Existing production and rollback baseline | Keep unchanged during tests |
| Supabase | PostgreSQL, Auth and existing storage | Retain; do not duplicate |
| Firebase | FCM/push or a specific mobile service if justified | Evaluate narrowly; not a parallel database/auth migration |
| Oracle Cloud Infrastructure | Self-managed VM/container host; Always Free ARM capacity where available | Add to shortlist, but signup requires eligible card verification and Always Free capacity is not guaranteed in every home region |
| AWS / Azure | Future enterprise-scale alternatives | Defer until a concrete requirement warrants the complexity |
| Docker + Coolify | Portable packaging and eventual self-hosting | Build toward this after a server is available |

## Why Cloud Run is the first application-hosting pilot

Cloud Run supports deploying an existing Next.js app and standard container images. Deployment requires a Google Cloud project with billing enabled, so no service should be created until billing access and spending controls are confirmed. Google's current region list includes Johannesburg (africa-south1), which is geographically relevant for Zimbabwe. Cloud Run is regional, so the selected region and the locations of connected services must be considered together.

The Johannesburg region is a strong latency candidate, not a guarantee of lowest end-to-end latency: Supabase, AI providers, file storage and other dependencies may be in different regions. Measure real request paths before deciding.

Important operational note: Cloud Run custom-domain mapping is not available in every region. For a Johannesburg deployment, plan to use a supported load-balancing/custom-domain approach or a Cloudflare front door after verifying the exact configuration. Do not assume the built-in domain-mapping feature is available in africa-south1.

## Compatibility risks to test

1. **Native Node modules and binaries:** verify @napi-rs/canvas, sharp, PDF.js and PDF parsing inside the target Linux container architecture.
2. **PDF worker tracing:** verify the configured PDF.js worker is present in the production image and that the paper-learning endpoint works.
3. **Long-running requests:** the paper-learning endpoint declares a 90-second maximum. Confirm platform timeout and request limits; do not silently truncate or move the work into a short-lived edge function.
4. **Memory and CPU:** test realistic PDF sizes and concurrent requests; establish memory/CPU limits and safe concurrency.
5. **Supabase SSR and cookies:** test sign-in, refresh, sign-out, callback URLs, server actions and authenticated API routes.
6. **Offline/PWA:** test service-worker registration at the final origin, cache updates, offline navigation, sign-out cache clearing and API/write bypass.
7. **Observability:** preserve Sentry or replace it deliberately; review Vercel-specific analytics packages.
8. **Secrets:** use each provider's secret manager/environment settings. Never commit production keys or copy secrets into build logs.
9. **Background processing:** identify which existing jobs need durable queues/workers instead of relying on request lifetimes.
10. **Backups and restore:** validate an actual restore procedure for database and file data before calling the architecture production-ready.

## Oracle Cloud Infrastructure as a cost/access alternative

OCI Always Free includes limited compute resources, including an Ampere A1 allowance equivalent to up to 2 OCPUs and 12 GB RAM, subject to home-region availability and capacity. Oracle's signup documentation says most users need a mobile phone number and credit/debit card for account verification; prepaid and virtual cards are not accepted. It is therefore a technically attractive self-managed host but not an assumed accessible option until signup succeeds. It also lacks the same managed application experience as Cloud Run, so Shadecode would own OS patching, firewalling, monitoring, backups and deployment operations.

Official references: https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm and https://www.oracle.com/africa/cloud/free/faq/.

## Pilot sequence

### Pilot 0: baseline and safety

- Record the current production URL, deployment commit, environment variable names (never values), database region and current error/performance baseline.
- Confirm the Vercel production deployment remains healthy and rollback is available.
- Do not change production DNS or the production domain.
- Do not enable paid billing or create billable cloud resources until account verification, payment availability, budgets and spending alerts are confirmed.

### Pilot 1: container portability

- Use infra/cloud-run-pilot as the clean, current-main-based pilot. It carries the selected portable container files without importing the older branch's unrelated commits.
- Keep infra/portable-container-host as the reference implementation and audit source; do not merge its 71-commit delta wholesale.
- Confirm the new ARM64 and x86-64 smoke workflows pass against the current main source before publishing any image.
- Build locally with the repository's locked npm dependencies.
- Run the production container locally and test health, auth, PDF processing, image processing, service worker and API routes.
- Use a non-production Supabase project or safe test data. Never point a test deployment at production write paths by default.

### Pilot 2: Cloud Run Johannesburg

- Deploy a staging service in africa-south1 only after billing/access is verified.
- Start with minimum instances at zero where appropriate, explicit maximum instances, conservative concurrency, request timeout and memory limits.
- Keep secrets in Secret Manager/environment configuration.
- Run the same functional and load tests as the local container.
- Record latency from Zimbabwe, errors, cold starts, CPU/memory use and actual cost.

### Pilot 3: Netlify comparison

- Connect a separate staging deployment, not the production domain.
- Test App Router, route handlers, Server Actions, caching/revalidation, image optimization, PDF endpoint runtime limits and the service worker.
- Verify the OpenNext adapter supports the exact Next.js release and features used by this app.
- Compare build reliability, cold starts, regional behaviour, limits and projected cost.

### Pilot 4: Cloudflare front door and storage

- First test DNS, TLS, caching rules, WAF and DDoS settings on a staging hostname.
- Ensure authenticated pages, API responses, Supabase session traffic and private files are never cached publicly.
- Evaluate R2 only for a defined file-storage use case. Egress pricing alone is not sufficient reason to move files.
- Evaluate Workers/Queues for small edge tasks and asynchronous work, not as a blanket replacement for the Node.js app.

### Pilot 5: Firebase services

- Evaluate Firebase Cloud Messaging for push notifications only if it fills a real cross-platform requirement.
- Compare consent, token lifecycle, delivery diagnostics, platform support and operational overhead.
- Do not migrate Supabase Auth/Postgres to Firebase as part of hosting selection.

## Release gates

A candidate is eligible for production only if all gates pass:

- Full functional test suite and critical end-to-end flows pass.
- Auth/session lifecycle passes on web and mobile-sized layouts.
- Offline/PWA tests pass on the candidate's real origin.
- PDF learning, canvas rendering and image processing work with realistic files.
- 90-second paper-learning path is supported or safely redesigned as a durable job.
- No private/authenticated response is accidentally cached.
- Monitoring, alerts, backup and restore are proven.
- Measured latency and error rates meet agreed targets.
- Cost is predictable at 100, 1,000, 10,000 and 100,000 monthly active users.
- Account/payment access and spending controls are confirmed.
- Rollback to the existing production deployment is rehearsed.

## Decision record

**Current recommendation:** retain Vercel as production baseline; pilot Cloud Run Johannesburg as the first portable Node.js host; evaluate Netlify as the managed Next.js alternative; use Cloudflare initially for network edge services; retain Supabase; evaluate Firebase only for specific services such as push messaging.

**Not approved:** production migration, DNS cutover, database migration, broad Firebase adoption, Cloudflare Workers/vinext production migration, or paid cloud resource creation.

## Official references

- Google Cloud Run Next.js quickstart: https://docs.cloud.google.com/run/docs/quickstarts/frameworks/deploy-nextjs-service
- Cloud Run regions: https://docs.cloud.google.com/run/docs/locations
- Cloud Run custom domains: https://docs.cloud.google.com/run/docs/mapping-custom-domains
- Netlify Next.js support: https://docs.netlify.com/build/frameworks/framework-setup-guides/nextjs/overview/
- Cloudflare Workers pricing and limits: https://developers.cloudflare.com/workers/platform/pricing/
- Cloudflare R2 pricing: https://developers.cloudflare.com/r2/pricing/
- Firebase App Hosting: https://firebase.google.com/docs/app-hosting
## Related Shadecode main-site Cloudflare pilot

A separate Cloudflare Worker is already configured for the main Shadecode website in the private repository mahambatakunda2008-afk/Shadecode. The Cloudflare dashboard shows the production Worker named shadecode at shadecode.mahambatakunda2008.workers.dev, connected to branch infra/cloudflare-compatibility-check. Its deploy command is npm run deploy:vinext and the repository uses vinext with the Cloudflare Vite plugin.

This is an existing live Cloudflare-hosting experiment, not merely a proposed CDN configuration. Keep it separate from the SC Student container pilot because the main website and Student have different dependency/runtime profiles.

Dashboard inspection showed two runtime secrets (AMBASSADOR_ADMIN_SECRET and CRON_SECRET), no configured resource bindings, no cron triggers and no queue consumers on this Worker at the time of inspection. Logs and traces are configured to persist. These observations are a point-in-time dashboard snapshot; recheck before changing the Worker.

The main-site branch uses Next.js, React 19, vinext and the Cloudflare Vite plugin, with Node 26 declared for local tooling. The Cloudflare deployment is therefore a distinct compatibility track. Validate route coverage, form/API behaviour, caching, runtime secrets, observability and rollback before treating it as equivalent to the standard Next.js/Vercel deployment.

Do not redirect the main domain or assume the Worker is a complete backend replacement solely because its production environment is deployed. Confirm all user journeys and external dependencies first.

## Additional cost-minimisation proposal (2026-12-19)

A separate, more aggressive $0-first capacity proposal is now documented in [ZERO_COST_INFRASTRUCTURE_AND_AI_CAPACITY_PLAN_2026-12-19.md](ZERO_COST_INFRASTRUCTURE_AND_AI_CAPACITY_PLAN_2026-12-19.md).

This proposal evaluates Cloudflare Pages for static assets and compatible edge routes, Supabase Free, R2 and a quota-aware multi-provider AI gateway. It is **not yet a production host decision** and does not replace the existing Cloud Run container pilot. The reason is technical: the current Next.js app has Node-specific dependencies, long-running API routes, auth/cookie flows and scheduled work that cannot be assumed to run unchanged on Pages/Workers.

The cost proposal also corrects several overstatements in the submitted estimate:
- Pages static assets are free/unlimited, but Pages Functions consume the shared Workers Free request allowance (100,000/day).
- Supabase Free currently lists 50,000 MAU, 500 MB database, 5 GB uncached + 5 GB cached egress, and 1 GB file storage; inactivity pausing remains a reliability risk.
- Cloudflare Workers AI is 10,000 Neurons/day, not 10,000 generic requests.
- OpenRouter's default free-model allowance is 50 requests/day; 1,000/day requires at least USD 10 of credits and is therefore not a $0 allowance.
- Groq limits are model/account-specific; the current published free row for gpt-oss-120b shows 100 requests/day and 200K tokens/day, not a universal 1,000 requests/day.
- Gemini limits are project/model-specific and must be read from AI Studio; free-tier data-use terms require a separate privacy review.
- The proposed 70%+ token saving is a hypothesis to measure, not a guarantee.

No migration, DNS cutover, new provider key, paid activation or production data movement is authorised. The existing production baseline and rollback path remain untouched until route parity, load tests, security review and cost measurements pass.
