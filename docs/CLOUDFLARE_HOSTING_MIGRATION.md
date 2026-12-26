# Cloudflare hosting migration assessment

## Goal

Move ShadeCode Student off Vercel without reducing Web capability or breaking the shared authenticated API used by Cortex. Keep the migration reversible and verify it before changing production traffic.

## Current repository facts

- Next.js App Router, Next.js 16.x.
- API route handlers, server components, Supabase SSR, and server-side AI orchestration.
- Custom service worker and offline asset/navigation behavior.
- Sentry Next.js integration.
- The root layout no longer imports Vercel Analytics or Speed Insights. The two packages remain unused direct dependencies on `main`; PR #746 proposes removing them. No replacement telemetry has been selected.
- Server packages include `@napi-rs/canvas`, `pdfjs-dist`, and `sharp`; native/runtime compatibility must be tested.
- `next.config.ts` includes `serverExternalPackages` and PDF worker file tracing.

## Recommended migration strategy

Use Cloudflare Workers as the target, not a static Pages export. Student's authenticated API routes and server-side features require a server runtime.

Cloudflare currently documents two Next.js routes:

1. **OpenNext for Cloudflare**: conservative first compatibility spike for an existing Next.js 16 application. It supports App Router, Route Handlers, SSR, SSG, middleware and streaming. Use this as the first evaluation because it preserves the Next.js runtime model.
2. **vinext**: Cloudflare's newer recommended default for new Next.js applications, but it is beta. Evaluate it separately after the first compatibility pass; do not make an irreversible production migration solely because it is the newest path.

Official references:
- Cloudflare Next.js guidance: https://developers.cloudflare.com/workers/framework-guides/web-apps/nextjs/
- OpenNext adapter: https://developers.cloudflare.com/workers/framework-guides/web-apps/opennext/
- OpenNext for Cloudflare guide: https://opennext.js.org/cloudflare

## Compatibility gates before production

- [ ] Build with the selected adapter in a dedicated migration branch.
- [ ] Preview using the Workers runtime, not only Node-based `next dev`.
- [ ] Exercise sign-in, Supabase SSR cookies, refresh, sign-out, and authenticated `POST /api/cortex/chat`.
- [ ] Exercise AI provider fallbacks, rate limiting, timeouts, and request-size limits.
- [ ] Exercise all critical API route handlers and scheduled/outbox jobs.
- [ ] Verify the custom service worker still owns only intended static/navigation paths and never caches authenticated API responses.
- [ ] Verify PDF rendering/processing and canvas generation. Native binaries may need to move to a separate compatible service or be replaced.
- [ ] Verify image handling without assuming Node-native `sharp` binaries work in Workers.
- [ ] Replace or remove `@vercel/analytics` and `@vercel/speed-insights`; neither should be a hidden hosting dependency.
- [ ] Verify Sentry reporting and source maps on the target runtime.
- [ ] Configure Supabase URL/anon key and service-role key as encrypted server-side secrets/bindings. Never put service-role credentials in client bundles.
- [ ] Run production-like smoke tests and compare feature coverage before changing DNS or traffic.

## First implementation sequence

1. Create a dedicated `cloudflare-migration` branch.
2. Run the current Next.js compatibility check and inspect route/runtime assumptions.
3. Add the OpenNext adapter and Wrangler config on that branch only.
4. Run adapter build and Workers preview.
5. Fix or isolate incompatible packages and services.
6. Run the full CI suite plus targeted end-to-end tests.
7. Deploy a non-production Worker and validate the Student API.
8. Only then configure Cortex's `CORTEX_AI_UPSTREAM_URL` and perform a real signed-in live conversation.

## Important boundary

Do not deploy Student as a static export. That would remove or break the server-side API and authenticated capabilities Cortex depends on. Do not switch production hosting or DNS until all gates above pass.
