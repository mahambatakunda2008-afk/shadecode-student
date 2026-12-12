# Netlify staging deployment

## Status

Preparation only. This branch is intended for a separate Netlify staging site. It does not change production hosting, DNS, Supabase data, authentication settings, or existing users.

## Framework configuration

- Framework: Next.js App Router.
- Build command: `npm run build`.
- Publish directory: `.next`.
- Node.js: 24.
- Netlify's current Next.js OpenNext adapter is automatically detected. Do not pin `@netlify/plugin-nextjs`; automatic adapter updates are preferred.
- No static-export mode. Server rendering, route handlers, middleware, authentication and API routes are required.

Official platform guidance: https://docs.netlify.com/build/frameworks/framework-setup-guides/nextjs/overview/

## Create the staging site

1. In the Netlify dashboard, add a new site by importing the GitHub repository `mahambatakunda2008-afk/shadecode-student`.
2. Select branch `infra/netlify-staging`, not `main`.
3. Confirm the detected settings match `netlify.toml`.
4. Use a temporary Netlify subdomain only. Do not attach the production domain or change Cloudflare DNS.
5. Configure environment variables for the staging context only. Do not copy secrets into this repository or build logs.

## Environment variables

The following are a starting checklist, not a complete production export. Reconcile against the secret-safe source audit and the existing deployment configuration before testing all features.

### Build-time public browser configuration

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`

These are public client configuration values, not privileged secrets. They must point to the intended Supabase project. For the first staging deployment, use the existing project only if the staging site is deliberately allowed to authenticate against the existing data; otherwise stop and provision an isolated staging backend first. Do not accidentally use production data in tests.

### Server-side secrets

Set only the secrets needed for the specific staging tests, using Netlify's protected environment-variable UI. Never add their values to Git, `netlify.toml`, build arguments, or client-prefixed variables.

Examples identified in the initial environment audit include:
- `SUPABASE_SERVICE_ROLE_KEY`
- `CRON_SECRET`
- `GEMINI_API_KEY` and any additional provider keys required by the selected feature tests
- WhatsApp verification and app secrets only if webhook testing is explicitly arranged
- Sentry DSN and source-map upload credentials if Sentry is enabled for staging

The environment matrix is intentionally incomplete. Audit every route and provider integration before claiming parity with the existing deployment. Do not copy production secrets wholesale into a staging site.

## Staging test gates

- Build succeeds using the current Next.js version and Netlify's automatically selected adapter.
- Root page and public routes load without authentication redirects.
- Auth sign-in, return visits, cookie refresh, protected routes and logout work.
- Supabase reads/writes use an explicitly approved test dataset.
- API route handlers, PDF processing and image/canvas processing work within platform runtime limits.
- AI provider routing and error fallbacks work with staging-only credentials.
- PWA service worker installs and updates correctly; lessons already downloaded remain available offline after browser restart.
- Queued local work survives offline/online transitions and syncs without duplicate writes.
- Upload size and execution-time constraints are measured.
- Scheduled outbox processing is configured separately with authentication, retries and overlap protection. Do not assume existing Vercel cron configuration transfers automatically.
- Check function logs, deploy logs, usage and billing before any production decision.

## Known platform considerations

- Next.js server-side functionality is adapted to Netlify Functions; middleware is adapted to Edge Functions.
- Netlify's standard synchronous Functions have execution and payload limits. Verify large uploads and long-running routes rather than assuming every workload fits.
- Background Functions support longer asynchronous work but do not provide a general replacement for durable job queues.
- Netlify environment changes require a new deploy before the new values are reflected in deployed functions.
- Region selection matters: the current Supabase database is in Ireland. Measure round-trip latency from Zimbabwe before choosing a production region or moving the database.

## Verified environment audit (2026-12-12)

This is a source-inspected minimum matrix for the primary application paths, not a claim that every legacy/optional route has been exhaustively audited. CI on this branch completed typecheck, lint, tests and `next build` successfully without deployment secrets, so the build itself does not require production credentials.

### Core application configuration

| Variable | Purpose | Staging rule |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL used by browser and server clients | Required for authenticated/data-backed use. Must point to an isolated staging project before exercising writes. |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Public Supabase client key | Required with the URL. Staging project only. |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-side privileged operations, including admin APIs and exam outbox | Only add if the relevant server features are tested, and only from the isolated staging project. Never expose with a `NEXT_PUBLIC_` prefix. |
| `CRON_SECRET` | Bearer authentication for `/api/internal/process-exam-outbox` | Staging-only random secret. Do not run the worker against production data. |

### AI provider configuration (server-side only)

The inspected `src/lib/ai.ts` provider chain supports these optional keys. Missing keys cause the corresponding provider path to be skipped; do not add every provider just to make the site boot.

- `GEMINI_API_KEY_4`, `GEMINI_API_KEY`, `GEMINI_API_KEY_2`, `GEMINI_API_KEY_3`: direct Gemini keys; Gemini is also the image/vision-capable provider in this chain.
- `GROQ_API_KEY`: Groq text generation.
- `OPENROUTER_API_KEY`: OpenRouter text fallback.
- `CLOUDFLARE_API_TOKEN`: Cloudflare Workers AI; `CLOUDFLARE_ACCOUNT_ID` has a source-code fallback, while `CLOUDFLARE_AI_MODEL` and `CLOUDFLARE_AI_FALLBACK_MODEL` are optional overrides.
- `CAIMEX_API_KEY`: Caimex text provider; optional `CAIMEX_MODEL` and `CAIMEX_FALLBACK_MODELS` overrides. Caimex remains an internal provider in Cortex, not a separate product.
- `OPENAI_API_KEY`: only used when `ALLOW_PAID_AI=true`; keep paid AI disabled in staging unless explicitly approved. `ALLOW_PAID_AI` defaults to false.
- `OLLAMA_BASE_URL` and `OLLAMA_MODEL`: optional local inference configuration; normally not applicable to Netlify's hosted functions.

**Vercel dependency found:** the current AI chain contains an optional Vercel AI Gateway call to `https://ai-gateway.vercel.sh`, enabled only when `AI_GATEWAY_API_KEY` is present. Do not configure that key in Netlify. With it absent, the code skips that provider and continues to Gemini/Groq/OpenRouter/Cloudflare/Caimex. This is an existing application dependency to remove or replace in a later portability cleanup; it is not a Netlify build requirement.

### Observability

- `NEXT_PUBLIC_SENTRY_DSN` is optional in the inspected Sentry config; the source currently falls back to a placeholder DSN. Do not assume it is a live project DSN.
- `SENTRY_AUTH_TOKEN` may be needed only if Sentry source-map upload is enabled in the build environment; verify before adding it.

### Safe first deployment

A secrets-free build is proven by CI. It is acceptable to deploy a private, non-production staging build without environment variables only as a build/runtime smoke test, provided it is kept private and no one treats missing-auth behavior as a valid app test. Do not connect production Supabase. Full application validation waits for isolated staging Supabase URL/anon/service-role credentials and any explicitly selected provider keys.

### Known remaining audit scope

The repository has many API route handlers and integrations. This source inspection confirms the core Supabase, Cortex AI, outbox and Sentry paths above, but does not certify every optional admin, messaging, upload, email, analytics or legacy route. Review those before production parity or cutover.

## Explicitly out of scope

- Production domain or Cloudflare DNS changes.
- Production cutover or disabling the existing host.
- Supabase migrations, project changes or data deletion.
- Copying production secrets into staging.
- Enabling paid plans or billing.
- Replacing the portable Node.js container work.
