# Hosting portability audit

Date: 2026-12-12
Audited branch: `infra/cloud-run-pilot`
Audited commit: `16d958577363afd57466d561455fc15faee22c19`

## Decision

Do not upgrade Vercel and do not move production yet. Keep the existing production deployment untouched while testing alternatives. The current application is a full Node.js Next.js application, not a static site. Any replacement must pass the complete application and offline acceptance checks before it can become production.

## What the application actually needs

- Next.js App Router and Node.js route handlers.
- Supabase SSR cookies and server-side service-role operations.
- A manually maintained service worker and durable browser-side IndexedDB data.
- Long-running and memory-intensive paper processing.
- Native Node.js package support for PDF rendering.
- Environment variables for Supabase, AI providers, scheduled processing and other integrations.
- Background/scheduled work and reliable request timeouts.
- The existing Docker standalone output for portable Node.js hosting.

Relevant implementation:
- `next.config.ts` uses `output: "standalone"`, externalizes `@napi-rs/canvas` and `pdfjs-dist`, and includes the PDF.js worker in output tracing.
- `src/app/api/learn/paper/route.ts` explicitly selects the Node.js runtime, accepts PDF uploads up to 12 MiB, and sets `maxDuration = 90`.
- `src/lib/learn/paperLearning.ts` dynamically imports `@napi-rs/canvas` and `pdfjs-dist` to render and inspect PDF pages.
- `Dockerfile` builds a Node 24 standalone production image, runs as a non-root user, and exposes the app on port 8080.
- `.github/workflows/cloud-run-pilot-application-verification.yml` runs typecheck, lint, unit tests and a production build.
- The x86_64 and ARM64 smoke workflows build and start the actual container and check `/api/ping`.

## Candidate findings

### Netlify

**Useful for a preview and potentially for most of the app, but not yet a drop-in full replacement.**

Netlify's current Next.js integration uses OpenNext and supports App Router, route handlers, SSR, middleware and Server Actions. However, the current PDF endpoint is outside the default synchronous function envelope:

- Netlify documents a 6 MB buffered request/response limit. Binary payloads are Base64-encoded, reducing the practical binary request limit to about 4.5 MB.
- Synchronous functions have a 60-second execution limit.
- Shadecode's PDF endpoint accepts up to 12 MiB and requests 90 seconds.

Therefore, the current paper-processing endpoint cannot be assumed to work unchanged on Netlify. A proper adaptation would upload the PDF directly to Supabase Storage using a signed URL, then hand off processing to a suitable background/Node worker. The existing 12 MiB acceptance limit and processing behaviour must remain intact. Do not silently lower the product limit to fit the platform.

No Netlify adapter has been pinned and no provider-specific configuration has been added. Netlify auto-detects Next.js and manages its adapter, so a speculative `netlify.toml` is not required for the first preview.

### Cloudflare Workers

**Not suitable as the first whole-app migration target in the current architecture.**

Cloudflare documents Next.js 16 support through OpenNext, while recommending vinext for new projects; vinext is still beta. More importantly, the application imports `@napi-rs/canvas`, a native Node.js addon, in the paper-processing path. Cloudflare Workers' Node compatibility layer does not make native Node addons available. PDF rendering would need to be moved to a separate Node.js service or rewritten around a compatible WebAssembly/browser implementation.

Cloudflare remains useful for static assets, caching, and possibly selected edge services. Reconsider it as the main application host only after a compatibility test proves the PDF and other Node-specific paths can be separated cleanly.

### Google Cloud Run

**Closest technical fit to the current application.**

Cloud Run runs the existing Node 24 standalone container rather than requiring the app to be translated into a different runtime. The current pilot has successful CI evidence for:
- application typecheck, lint, unit tests and production build;
- x86_64 container build and startup;
- ARM64 container build and startup;
- non-root execution and checks that server secrets are not baked into the image.

This is build/smoke evidence, not a live Cloud Run deployment or proof of production readiness. Cloud Run still requires a Google Cloud billing account and usage monitoring. A free allowance is not a guarantee that no billing setup or charges will ever be required. Do not create a Cloud Run service or change billing without explicit approval.

### Render

**Useful no-card preview candidate, not a production replacement on its free tier.**

Render offers free Docker web services without a credit card, with 750 instance hours per workspace each month. The free service has 512 MB RAM, spins down after 15 idle minutes, takes about a minute to wake, may restart, and has an ephemeral filesystem. Render explicitly says not to use free instances for production. Free web services also cannot run background workers, cron jobs or persistent disks. This makes Render useful for testing whether the existing Docker image starts and for a temporary preview, but not a dependable always-on student service or a home for persistent application data. Supabase remains the data store, so ephemeral local storage is not a data-loss risk only if the app never relies on it for durable server-side state.

### Self-hosting / other OCI hosts

The existing standalone Docker image is portable to ordinary Node 24 hosts that support containers. This is the strongest route to infrastructure independence, but it needs reliable power, connectivity, backups, monitoring and security. It is a future option when suitable hardware and operating conditions are available, not a production cutover today.

## Work completed and evidence

The pilot branch's three relevant GitHub Actions runs completed successfully:

- Application verification: https://github.com/mahambatakunda2008-afk/shadecode-student/actions/runs/48991156293
- x86_64 container smoke test: https://github.com/mahambatakunda2008-afk/shadecode-student/actions/runs/48991156416
- ARM64 container smoke test: https://github.com/mahambatakunda2008-afk/shadecode-student/actions/runs/48991156339

These workflows do not publish an image or deploy a service.

## Next steps

1. Keep Vercel production untouched. No plan upgrade.
2. Use Render only as an optional, temporary Docker preview if an account is connected. Do not treat its free instance as production hosting.
3. Prepare a Netlify preview only after the account is connected and the provider's current free limits are confirmed. First verify build, authentication, SSR, route handlers, uploads and the offline service worker.
4. Before any Netlify production decision, move large PDF upload/processing behind a storage-first, background Node processing boundary and test the 12 MiB / 90-second use case without reducing capability.
5. Keep Cloudflare as a separate compatibility experiment, not a migration assumption. Test the actual dependency graph and Worker bundle size before porting any runtime code.
6. Preserve the Docker/Node path as the portable fallback. Do not publish images or deploy infrastructure without approval.
7. Require a clean-profile offline acceptance run: automatic provisioning, disconnect, direct app launch, lesson reading, quiz/work persistence, restart, and sync after reconnect.

## Non-negotiable migration gate

No provider becomes primary until it passes the same functional acceptance suite as production, including login/session recovery, all critical APIs, PDF processing, lesson provisioning, offline lessons and progress preservation. A successful homepage or build is not enough.
