# Portable host environment and runtime dependency matrix

Status: initial source audit, 2026-12-11. This is not yet a complete secret export. It intentionally does not contain secret values.

## Required Supabase connection settings

| Variable | Purpose | Exposure | Evidence |
|---|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase API URL used by browser, server and admin clients | Public URL, included in browser build | `src/lib/supabase/client.ts`, `server.ts`, `admin.ts` |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Public/anon key used by browser and cookie-aware server client | Public key, included in browser build | `src/lib/supabase/client.ts`, `server.ts` |
| `SUPABASE_SERVICE_ROLE_KEY` | Privileged server-side Supabase operations, outbox processing, generation jobs | Secret, runtime only | `src/lib/supabase/admin.ts`, `src/app/api/internal/process-exam-outbox/route.ts`, `src/app/api/cortex/generation/route.ts` |

Do not put `SUPABASE_SERVICE_ROLE_KEY` in Docker build arguments, `NEXT_PUBLIC_*` variables, client bundles, logs or source control. Supply it to the running container through a secret manager or protected runtime environment.

The two `NEXT_PUBLIC_*` values are build-time inputs for the current Docker image because Next.js inlines public variables into browser bundles. Changing the Supabase endpoint requires rebuilding the image. The service-role key remains runtime-only.

## Confirmed application integration secrets

| Variable | Purpose | Status |
|---|---|---|
| `CRON_SECRET` | Bearer authorization for `/api/internal/process-exam-outbox` | Required if the outbox worker is scheduled |
| `WHATSAPP_VERIFY_TOKEN` | WhatsApp webhook GET challenge verification | Required to enable webhook verification |
| `WHATSAPP_APP_SECRET` | HMAC signature verification for WhatsApp webhook POST | Required to accept webhook events |
| `GEMINI_API_KEY` | Gemini image extraction and AI calls | Used in code |
| `GEMINI_API_KEY_2`, `GEMINI_API_KEY_3` | Additional Gemini key slots in Verify extraction | Used in code |

Other AI provider keys (including CAIMEX, Groq and OpenRouter) and mail/Sentry integrations must be enumerated from the full provider/router source and existing deployment configuration before migration. Do not assume an environment variable is unused merely because it is not listed in this initial matrix.

## Container configuration

| Setting | Value |
|---|---|
| Runtime | Node.js 24, Linux container |
| Process | `node server.js` |
| Bind address | `0.0.0.0` |
| Port | `3000` |
| Health endpoint | `GET /api/ping` |
| Filesystem | Application should be treated as ephemeral/read-only except explicitly mounted temporary/cache paths |
| Persistent user data | Supabase database and Storage, plus client-side offline storage |
| Background work | Must be run by an independent scheduler or durable worker, not assumed to be provided by the hosting platform |

## Operational dependencies discovered

### Scheduled processing

`/api/internal/process-exam-outbox` requires `Authorization: Bearer <CRON_SECRET>`, uses the service-role key and can run for up to 60 seconds. A Vercel cron configuration will not automatically transfer to a self-managed Node host. Before cutover, install an external scheduler (systemd timer, host cron or a durable job runner) with authenticated requests, retries, overlap protection, monitoring and missed-run alerts.

### WhatsApp webhook

The application explicitly uses Node.js runtime and validates Meta's GET challenge and POST HMAC signature. Preserve the public HTTPS webhook URL, raw request body for signature verification, both secrets, and sufficient request-body/time limits. Re-register the callback URL and verify the webhook after DNS cutover. Do not point Meta at a test endpoint.

### Long-running routes and uploads

The source declares routes with 10, 45 and 60 second platform durations, and teacher media upload supports signed uploads up to 50 MiB. The new reverse proxy must be configured for appropriate request/response timeouts and body limits. The application should continue to upload large files directly to Storage using signed upload URLs rather than proxying file bytes through the Node container.

### In-memory rate limiter

`src/lib/rate-limit/limiter.ts` stores counters in a process-local Map and uses a cleanup interval. This is not a shared rate limit across multiple Node processes or replicas, and counters reset on restart. During a move to multi-instance hosting, replace or wrap this with a shared atomic backend (Postgres RPC or Redis) before relying on it as a security boundary. A local limiter may remain as a secondary abuse guard, but must not be the only global control.

### Sentry and observability

Next config wraps the application with Sentry. Confirm DSN, organization/project settings, source-map upload credentials and environment/release tagging before removing Vercel. Keep source-map upload credentials in build secrets, not runtime public variables. Verify error reporting from the replacement host.

## Cutover checklist

- [ ] Enumerate all environment variables from source and current deployment settings; record names, purpose, scope and required/optional status, never secret values.
- [ ] Recreate runtime secrets in the replacement host's secret store.
- [ ] Build the image with only the two public Supabase build args.
- [ ] Verify service-role credentials are absent from image layers and browser assets.
- [ ] Configure HTTPS, reverse proxy, request size/timeouts and health checks.
- [ ] Configure external scheduling for outbox processing.
- [ ] Reconfigure and verify WhatsApp webhook callback.
- [ ] Configure Sentry build/runtime integration.
- [ ] Replace process-local-only rate limiting before horizontal scaling.
- [ ] Verify auth cookie domain, secure flags, redirects and OAuth callbacks on the final domain.
- [ ] Run end-to-end tests against a restored staging backend before DNS changes.

## Safety

This document records code-level configuration requirements only. It does not contain or export live secret values and does not change any production configuration.


## Automated source inventory

Run the secret-safe environment name audit from the repository root:

```sh
node scripts/ops/audit-env-usage.mjs > environment-usage.json
```

The report contains variable names, source file/line references and dynamic environment-access locations only. It never reads `.env` files and never prints environment values. Review the output before migration, classify each variable as build-time public, runtime secret, optional integration or obsolete, then compare it against the host's configured secret names. Delete the generated report after the review if it contains internal source structure that should not be shared.

The scanner intentionally reports dynamic environment access separately because computed variable names cannot be safely inferred from static text. It is a source audit, not proof that every integration is enabled in production.
