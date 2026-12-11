# Portable Node.js hosting migration

## Goal

Make Shadecode Student deployable as a standard Node.js container, independent of Vercel-specific runtime behavior. Preserve the current Next.js App Router application, Supabase Auth/Postgres, existing data, API contracts, PWA behavior and current production deployment until a replacement has passed end-to-end verification.

## Why container-first

The application uses Next.js 16 App Router and a large set of server route handlers, including AI generation, PDF processing and authenticated data workflows. It also externalizes `@napi-rs/canvas` and `pdfjs-dist`. A standard Node.js runtime is the lowest-risk portability target because it preserves Node APIs and avoids forcing the entire application into a restricted edge runtime.

Cloudflare Workers remains useful for DNS, CDN and static delivery. It is not assumed to be the primary application runtime: its Free plan allows 10 ms CPU per invocation, while authenticated SSR and parsing workloads can exceed that. The Workers Paid plan starts at $5/month, so it is not a no-cost assumption.

## Current branch implementation

- Enable Next.js standalone output.
- Add a multi-stage Node 24 Dockerfile.
- Keep runtime secrets outside the image. Only the two already-public Supabase build variables are build arguments.
- Run as a non-root user.
- Include a health check against the existing unauthenticated `/api/ping` route.
- Add an ARM64 build-and-run smoke test, targeting an Oracle Cloud Ampere A1 Always Free VM as one candidate host.
- Keep the image portable to other ARM64 or x86_64 container hosts.

## Portable image publishing

The repository now includes a manual GitHub Actions workflow: `.github/workflows/publish-portable-image.yml`.

It builds and publishes a multi-platform OCI image to GitHub Container Registry (GHCR):
- `ghcr.io/mahambatakunda2008-afk/shadecode-student:<full-commit-sha>` — immutable deployment reference.
- `ghcr.io/mahambatakunda2008-afk/shadecode-student:portable-latest` — convenience tag only; do not use it as the production release pin.
- Platforms: `linux/amd64` and `linux/arm64`.
- Authentication uses the workflow-scoped `GITHUB_TOKEN` with `packages: write`.
- The only image build arguments are `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`, which are public client configuration. Server secrets remain runtime-only.

To publish:
1. Open GitHub Actions > **Publish portable OCI image (manual)**.
2. Select the reviewed commit on `infra/portable-container-host` and run the workflow.
3. Wait for both architecture builds and the registry push to succeed.
4. Record the immutable SHA tag and image digest from the workflow summary.
5. Confirm the package visibility and access policy in GitHub Packages. If the selected host should pull anonymously, explicitly make the image package public; otherwise provision a narrowly scoped read-only package credential on the host.
6. Pull the immutable SHA tag on the target host and verify the image manifest includes both required architectures.

This workflow publishes an image only. It does not provision a server, configure secrets, run a container, change DNS or deploy production. Do not put a registry token into the image or repository. A registry package may be private by default and must not be assumed publicly pullable.

## Candidate hosting

### Oracle Cloud Infrastructure Always Free

Potential fit for a persistent Node.js container without a monthly compute subscription, subject to account eligibility and capacity in the tenancy's home region. The current published Always Free A1 allowance is 1,500 OCPU-hours and 9,000 GB-hours monthly, equivalent to 2 OCPUs and 12 GB RAM. Capacity is not guaranteed. Account signup, VM provisioning, firewall hardening, backups, monitoring and patching remain operational responsibilities.

#### Important Always Free reliability limit

Oracle's current Always Free resources page lists 1,500 OCPU-hours and 9,000 GB-hours per month for A1, equivalent to **2 OCPUs and 12 GB RAM** for an Always Free tenancy. Capacity is not guaranteed in the home region. Oracle also documents reclamation of idle Always Free compute: an A1 instance may be considered idle when, over a seven-day period, CPU p95 is below 20%, network utilization is below 20%, and memory utilization is below 20%.

Therefore, Always Free A1 is a candidate for a cost-constrained deployment, not a guaranteed production SLA. Do not generate artificial traffic to evade reclamation. Before choosing it as the only production host, assess expected real workload, availability requirements and the consequences of reclamation. If the risk is unacceptable, choose a low-cost paid VPS or managed container service with explicit spend controls instead.

Official references:
- https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm
- https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier.htm

## Google Cloud Run

A managed container option with a monthly free tier, but it requires a billing account and usage beyond the free allowance is chargeable. Do not enable billing or deploy without explicit approval and a spend-control plan.

### Cloudflare Workers

Useful for DNS/CDN and potentially lightweight request handling. Do not move the full Student runtime onto Workers Free without evidence that the real SSR/API CPU budget fits the 10 ms per-invocation ceiling. Paid Workers begins at $5/month.

### Railway / Render

Not selected as the default production target: their free tiers sleep or have very limited monthly resource allowances and are not a dependable always-on production replacement.

## Region placement

The current Student Supabase database is in `eu-west-1` (Ireland). Do not choose a compute region using student proximity alone: placing the app in Johannesburg while leaving the database in Ireland adds cross-region latency to authenticated reads and writes.

Two coherent options need measured latency tests:
- Keep Supabase managed in `eu-west-1` and place the Node host near the database, then measure student-facing latency from Zimbabwe.
- Move the complete Supabase stack and app together to a Johannesburg host, then verify database compatibility, capacity, backups and operational recovery before cutover.

Oracle lists South Africa Central (Johannesburg) as `af-johannesburg-1`. Always Free compute is provisioned only in the tenancy's home region, and Oracle says the home region cannot be changed after signup. Choose it deliberately; capacity is not guaranteed and an "out of host capacity" response may require waiting. Do not create the account or provision infrastructure until the region and account constraints are confirmed.

References:
- https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier.htm
- https://docs.oracle.com/en-us/iaas/Content/General/Concepts/regions.htm

## Release gates

1. ARM64 container build succeeds in CI.
2. Container starts and health endpoint responds.
3. Test authenticated login, cookie refresh, protected routes and logout.
4. Test Learn generation, Cortex, Verify, Exam Sim, paper upload/processing, image/canvas flows, WhatsApp webhook and scheduled/outbox processing.
5. Test PWA install, offline cache, queued writes and sync after reconnect.
6. Confirm all required runtime environment variables and secrets are mapped without exposing them in logs or image layers.
7. Verify database access, RLS, Supabase auth signing and webhook callbacks.
8. Add monitoring, backups, TLS, firewall and automated deploy/rollback.
9. Test on a temporary host and temporary hostname before touching production DNS.
10. Switch production traffic only after explicit approval and successful end-to-end checks. Keep the existing Vercel deployment and DNS rollback path intact during the cutover window.

## Safety boundaries

- No Vercel upgrade.
- No Cloudflare paid plan, Google billing enablement, Railway upgrade or other paid service without explicit approval.
- No production DNS changes, database migrations, data deletion or Vercel project deletion as part of this preparation.
- Do not place service-role keys, AI provider keys, webhook secrets or other private values in Docker build arguments or image layers.
