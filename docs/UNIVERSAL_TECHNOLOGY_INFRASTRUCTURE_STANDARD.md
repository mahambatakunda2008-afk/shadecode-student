# Shadecode Universal Technology & Infrastructure Standard

**Version:** 1.0  
**Status:** Adopted direction; implementation is incremental  
**Scope:** All Shadecode products, services, development systems and production infrastructure  
**Owner:** Shadecode engineering  
**Primary objective:** Portability, interoperability, resilience, security and operational independence.

> **Engineering principle: Build on open interfaces, package reproducibly, own our data, and keep every critical dependency replaceable.**

This document is the engineering standard, not a claim that every capability described here is already implemented. The repository, live services and verification evidence remain the source of truth for implementation status.

---

## 1. Why this standard exists

Shadecode must not be trapped by one hosting provider, deployment platform, database vendor, operating system, CPU architecture, AI provider or developer machine.

Products should be able to move between compatible environments with configuration and deployment work rather than application rewrites. Critical data must remain recoverable independently of the provider currently serving it.

Universal does **not** mean that every application must use every technology, that every service must be self-hosted, or that all providers are interchangeable without adaptation. It means that we choose stable contracts, isolate provider-specific features, and maintain tested exit and recovery paths.

## 2. Non-negotiable principles

1. **Portability by design:** Prefer documented standards and reproducible builds.
2. **Provider independence:** No single provider should own every critical layer or become an unreplaceable control point.
3. **Data ownership:** Maintain independent exports, backups, keys and restoration procedures.
4. **Modular boundaries:** Replace infrastructure adapters without rewriting product logic.
5. **Offline-first where appropriate:** Core product workflows must degrade gracefully when connectivity is unavailable.
6. **Security by default:** Least privilege, explicit trust boundaries, encrypted transport and protected secrets.
7. **Observable operations:** Health, errors, performance, backup freshness and deployment state must be verifiable.
8. **Reversibility:** Prefer additive, staged and reversible changes. Destructive changes require a verified recovery path.
9. **Architecture follows workload:** Do not introduce complexity without a demonstrated requirement.
10. **Evidence over claims:** A build, backup, deployment or failover is not proven until the relevant end-to-end test passes.

## 3. Standard technology baseline

These are preferred defaults. Exceptions are allowed when documented and justified by product requirements, performance, security, licensing, cost or platform constraints.

| Concern | Preferred baseline | Portability requirement |
|---|---|---|
| Web application | TypeScript, React, Next.js where suitable | Standard browser APIs; avoid unnecessary platform-only APIs |
| Server runtime | Supported Node.js LTS | Pin runtime; document native/system dependencies |
| Other services | Go, Python, Rust or other fit-for-purpose languages | Expose stable network contracts; package reproducibly |
| Packaging | OCI-compatible images | Reproducible multi-stage builds |
| Container tools | Docker-compatible tooling | Do not require one proprietary daemon in production |
| Server OS | Linux | Document distribution and system requirements |
| CPU | x86-64 and ARM64 | Build/test both where dependencies support them |
| Database | PostgreSQL | SQL migrations, standard drivers, independent dumps/restores |
| Object/file storage | S3-compatible interface where suitable | Provider adapter; preserve object metadata and access rules |
| API contracts | HTTP, REST, OpenAPI; events where appropriate | Versioned, documented contracts |
| Identity | Standards-based OAuth 2.0 / OpenID Connect where appropriate | Keep identity provider and application authorization distinct |
| Desktop | Tauri or native platform tooling when justified | Shared API/data contracts; native capabilities behind adapters |
| Mobile | React Native or native clients when justified | Shared API/data contracts; local persistence and sync |
| CI/CD | GitHub Actions or portable automation | Builds and tests must not require a hosting-provider dashboard |
| Infrastructure config | Version-controlled declarative config | Recreate environments from documented inputs |
| Observability | OpenTelemetry-compatible signals where practical | Exportable logs, metrics and traces |

Do not upgrade frameworks, major runtimes or dependencies solely to match this table. Assess compatibility, security support, migration effort and release risk first.

## 4. Reference architecture

Shadecode infrastructure is separated into layers with explicit contracts:

1. **Products and clients:** web, PWA, desktop, mobile, APIs and future devices.
2. **Application services:** product rules, workflows, background jobs and domain logic.
3. **Shared platform:** identity integration, permissions, learning/product state, events, sync, AI routing and shared APIs.
4. **Data services:** relational database, object storage, search/indexes, caches and local device storage.
5. **Compute:** managed application platforms, containers, virtual machines, edge functions and optional local nodes.
6. **Network and delivery:** registrar, DNS, TLS, CDN, WAF, routing and connectivity.
7. **Operations and trust:** CI/CD, secrets, monitoring, backups, recovery, audit and incident response.

Provider-specific SDKs and APIs belong at infrastructure boundaries. Product logic should depend on Shadecode-owned interfaces, not provider-specific response shapes, wherever a meaningful abstraction exists.

## 5. Runtime and deployment contract

A portable server application should:

- Build from a clean checkout using pinned dependencies and a committed lockfile.
- Have a documented supported runtime and CPU architecture.
- Provide an OCI image when container deployment is appropriate.
- Read runtime configuration from environment variables or a managed secret/configuration system.
- Never bake production secrets into source, images, build logs or public client bundles.
- Listen on the configured port and interface.
- Handle termination signals and shut down cleanly.
- Avoid relying on ephemeral local disk for durable user data.
- Expose separate liveness and readiness checks where useful.
- Declare resource requirements, persistent storage needs, outbound network needs and background process requirements.
- Run as a non-root user where feasible.
- Pin base images and review image/dependency vulnerabilities.
- Support deployment and rollback without mutating user data unexpectedly.

A container is a packaging and execution contract, not a guarantee that every platform supports persistent processes, writable disks, long-running jobs, WebSockets or identical networking. Verify each target's actual workload limits before selecting it.

### 5.1 Workload classes

| Workload | Suitable deployment shape |
|---|---|
| Static pages/assets | CDN or static hosting |
| Next.js SSR / API routes | Node-compatible managed runtime or container host |
| Long-running workers | Managed worker service or container/VM |
| Scheduled tasks | Scheduler invoking authenticated, idempotent jobs |
| Durable multi-step jobs | Durable workflow/queue service or application-owned equivalent |
| Realtime connections | Supported realtime service or persistent service with tested connection limits |
| Local/offline work | Browser/device storage and local application logic |
| Model inference | Local, edge or cloud runtime selected by capability, privacy, latency and cost |

Do not force all workloads into serverless functions or all workloads into one always-on server.

## 6. Data architecture and portability

### 6.1 PostgreSQL

PostgreSQL is the preferred relational database standard.

- Keep schema changes in reviewed, version-controlled migrations.
- Use standard PostgreSQL types and SQL where practical.
- Isolate provider-specific extensions, RPCs and managed features behind documented boundaries.
- Record required extensions, versions, roles, grants, policies and database settings.
- Treat production schema inspection as authoritative when migration history may have drifted.
- Never blindly replay historical migrations against production.
- Test migrations and restoration against an isolated target before production changes.

### 6.2 Authentication and identity

Authentication is more than copying an `auth` schema. A recovery or migration plan must account for:

- User and identity records.
- Password hashes and supported credential formats.
- OAuth provider configuration and secrets.
- JWT signing keys, rotation and token validity.
- Redirect URLs and callback configuration.
- SMTP/email delivery and templates.
- MFA, sessions, refresh tokens and provider-specific settings.
- Application roles, claims, authorization rules and RLS.
- Any managed Auth features that cannot be exported as ordinary SQL.

Never copy managed authentication internals into another provider without confirming version compatibility and an officially supported migration path. Preserve the existing identity service until an isolated, end-to-end identity migration has been proven.

### 6.3 Object and file storage

- Record buckets/containers, policies, MIME types, metadata and object keys.
- Back up object bytes independently of database metadata.
- Preserve relationships between database rows and stored objects.
- Verify object counts, byte totals and checksums where available.
- Keep storage access behind a Shadecode-owned adapter when multiple backends are required.
- Do not assume that an S3-compatible API means identical lifecycle, consistency, versioning or access-control behavior.

### 6.4 Other stateful services

Inventory and document caches, queues, realtime subscriptions, vector indexes, search indexes, analytics, cron schedules, webhooks, email providers and AI-provider configuration. Identify which are authoritative, rebuildable, transient or externally managed.

## 7. Backup, restore and disaster recovery

A backup is only a recovery point after its contents, decryption and restoration have been tested.

Minimum controls:

1. Scheduled, automated backups for critical data.
2. Encrypted copies stored outside the primary provider and account where practical.
3. Independent, access-controlled backup decryption keys.
4. Versioned manifests recording source, timestamp, components, versions and checksums.
5. Separate coverage for database, authentication configuration, storage objects, secrets/configuration and operational schedules.
6. Retention and lifecycle policies appropriate to data importance and cost.
7. Regular isolated restore drills.
8. Documented recovery time objective (RTO) and recovery point objective (RPO).
9. A runbook with verification steps and rollback/abort conditions.
10. Alerts for failed, stale or incomplete backups.

Never place private backup keys in Git, CI artifacts, application images or the same storage location as encrypted backups. Do not claim complete Supabase/platform recovery from a PostgreSQL dump alone.

## 8. Provider independence and initial responsibility map

Providers are replaceable suppliers. The following is the initial target, not a permanent vendor commitment.

| Capability | Initial direction | Required exit path |
|---|---|---|
| Domain registration | WebZim for `shadecode.co.zw` | Keep registrar access, transfer/EPP details and renewal control |
| DNS / edge security | Cloudflare | Export DNS records; retain registrar nameserver control |
| Application compute | Portable external compute | OCI image, environment inventory and redeploy runbook |
| Database / Auth | Existing Supabase initially | Independent DB backup, schema inventory and tested migration plan |
| Object storage | R2 or another S3-compatible service where appropriate | Object inventory, checksums and portable transfer |
| Source control | GitHub | Local clone, tags, lockfiles and repository export |
| CI/CD | GitHub Actions initially | Reproducible scripts and documented alternative runner |
| Email | Separate suitable email provider | Domain DNS records, mailbox/export and DNS migration plan |
| Monitoring | Existing Sentry plus portable telemetry | Exportable alerts/events and independent uptime checks |
| AI | Existing routed provider chain | Provider adapter, quotas, timeouts, fallback and non-AI path |

Avoid a single-provider dependency across registrar, DNS, compute, database, storage and backups. Avoid needless multi-provider duplication where it adds cost without a tested resilience benefit.

## 9. Network, domain and delivery standards

- The registrar is the legal/administrative control point for the domain; DNS/CDN providers are separate services.
- Maintain registrar account security, MFA where available, recovery contacts and renewal reminders.
- Keep an export of DNS records and document nameserver changes.
- Use HTTPS/TLS for public and service-to-service connections.
- Configure redirects, canonical hosts, security headers and caching intentionally.
- Do not proxy or cache authenticated, private or mutation endpoints indiscriminately.
- Test DNS propagation, certificate coverage, origin reachability and rollback before changing production nameservers.
- Subdomains should have documented owners and purposes.
- Avoid HSTS `includeSubDomains` until every affected subdomain is known to support HTTPS.

## 10. Application and API boundaries

- Keep product/domain logic independent of hosting-specific request and response objects where practical.
- Publish OpenAPI specifications for stable public/internal HTTP APIs.
- Version breaking API changes and provide migration windows.
- Use idempotency keys for retryable mutations and background jobs.
- Define timeouts, bounded retries, backoff and circuit-breaking behavior.
- Authenticate service-to-service requests and validate authorization at the receiving service.
- Keep secrets and privileged credentials server-side.
- Treat webhooks as untrusted input: verify signatures, timestamps and replay protection.
- Make event delivery at-least-once safe through idempotent consumers.
- Document rate limits, payload limits and data retention.

## 11. Local-first, offline and distributed operation

Offline support is a product capability, not merely a service-worker cache.

For relevant products:

- Persist user-owned work locally before reporting success.
- Define local data ownership, schema versioning and migration behavior.
- Use bounded, durable, account-scoped outboxes for retryable events.
- Make synchronization idempotent and conflict-aware.
- Distinguish unsent, pending, accepted and durably committed state.
- Never make essential scoring, completion or user-data persistence depend on a network AI response.
- Minimise data transferred over low-bandwidth connections.
- Provide clear recovery and export paths for local-only work.

Peer-to-peer, device federation, distributed compute and local model execution remain separately gated capabilities. They require identity, consent, trust, abuse prevention, privacy, resource limits, revocation and multi-device validation. They must not become hidden prerequisites for core product operation.

## 12. AI and external-provider independence

- Route AI through application-owned interfaces rather than calling vendors directly from product components.
- Keep deterministic product state, scoring, permissions and financial decisions outside model authority.
- Support timeouts, rate limits, quota awareness, provider failure and a non-AI fallback.
- Track model/provider identity and provenance when it affects user-visible output.
- Avoid sending private user data to external providers without an explicit, justified policy.
- Make prompts, schemas and model configuration versionable.
- Treat provider-specific tools, embeddings and file APIs as adapters with migration notes.
- Local inference is optional and must be selected by measured capability, hardware, battery, privacy and latency.

## 13. Security and operational controls

- Least-privilege service accounts and database roles.
- RLS and server-side authorization remain authoritative for user data.
- Never expose service-role, admin or backup secrets to clients.
- Rotate credentials after suspected exposure and document the procedure.
- Keep dependencies and base images patched; scan for vulnerabilities.
- Apply request validation, rate limiting and abuse controls.
- Use secure headers and explicit CORS policies.
- Log operational events without logging passwords, tokens, private keys or unnecessary personal data.
- Separate development, staging and production credentials and resources.
- Audit privileged changes and protect deployment workflows.
- Maintain incident response and restore runbooks.

## 14. CI/CD and release discipline

A normal release pipeline should:

1. Check out a known commit.
2. Install pinned dependencies from the lockfile.
3. Run formatting/lint, type checks and unit/integration tests.
4. Build the application.
5. Build and inspect portable images where applicable.
6. Run architecture-specific smoke checks.
7. Scan dependencies/images and validate required configuration.
8. Deploy to a non-production target or controlled rollout.
9. Run health checks and end-to-end smoke tests.
10. Verify critical user journeys and data access.
11. Promote only after evidence passes.
12. Record commit, image digest, environment and rollback target.

A green build does not prove production availability. A healthy homepage does not prove login, APIs, storage, background work or data integrity.

## 15. Observability and service reliability

For each critical service, define:

- Owner and purpose.
- Public/internal endpoints.
- Dependencies and failure modes.
- Health/readiness signals.
- Error, latency and availability measures.
- Resource and cost limits.
- Backup/restore coverage.
- Alert thresholds and escalation.
- Recovery and rollback procedure.

Use structured logs, metrics and traces where useful. Prefer portable instrumentation such as OpenTelemetry, while allowing managed observability providers behind exportable interfaces.

## 16. Architecture choices we will deliberately defer

Do not introduce these until workload evidence justifies them:

- Kubernetes or a complex orchestration platform.
- A large microservice split.
- Multi-region active-active databases.
- Multiple write-primary databases.
- Automatic database failover without tested consistency and fencing.
- A bespoke identity provider.
- A bespoke object-storage protocol.
- A full service mesh.
- Peer compute or distributed storage as a production dependency.
- Unnecessary database replicas or duplicate paid services.

Start with a small number of well-understood services, then expand when reliability, scale, cost or product requirements demand it.

## 17. Shadecode implementation roadmap

### Workstream A: Restore service availability now

This workstream takes priority over architectural refactoring.

1. Confirm current production state and the exact Vercel restriction.
2. Inventory every application, domain, environment variable, API route, scheduled job, webhook and external integration.
3. Preserve source code and current production data.
4. Complete the encrypted database export and verify its manifest/checksum.
5. Inventory Auth configuration and Storage objects separately.
6. Select a suitable external compute target based on real Next.js workload requirements, cost, architecture and operational access.
7. Build the existing portable container from a clean checkout.
8. Deploy to a temporary/test hostname first.
9. Verify authentication, core learning flows, APIs, uploads/downloads, AI routing, scheduled work and monitoring.
10. Cut traffic over only after tests pass; retain the old deployment and rollback path where available.

**Do not** use a developer's personal PC as production compute, change DNS prematurely, overwrite the only database, or call a backup complete recovery before a restore test.

### Workstream B: Portable foundation

- Audit repository and all deployment assumptions.
- Standardise runtime, Dockerfile/OCI image and architecture builds.
- Centralise environment-variable documentation and validation.
- Add health/readiness endpoints and graceful shutdown.
- Separate durable state from ephemeral container storage.
- Add deployment, rollback and incident runbooks.
- Remove unnecessary provider-specific dependencies.

### Workstream C: Data independence

- Complete v3 encrypted database export verification.
- Verify database restoration in an isolated compatible environment.
- Inventory and separately back up storage objects.
- Record Auth provider settings, secrets, SMTP, signing-key and redirect configuration without exposing secret values.
- Reconcile migration drift carefully.
- Define RPO/RTO and recurring restore drills.

### Workstream D: Network and domain

- Secure the Shadecode domain and registrar account.
- Configure Cloudflare DNS, TLS, CDN and security.
- Add main-site and Student subdomains only when their origins are ready.
- Test DNS rollback and origin health.
- Configure email separately.

### Workstream E: Resilience and multi-provider operation

- Add independent uptime and application monitoring.
- Establish off-provider backup storage.
- Test redeployment to a second compatible compute provider.
- Add a secondary database strategy only after restore, consistency and failover semantics are proven.
- Automate recovery evidence and operational alerts.

### Workstream F: Product and client portability

- Keep APIs stable and documented.
- Separate browser, desktop and mobile platform capabilities behind interfaces.
- Strengthen local-first persistence and synchronization.
- Add local/edge intelligence only where useful and measurable.
- Preserve one shared product/data contract rather than cloning business logic per platform.

## 18. Definition of done

A product is not considered portable merely because it has a Dockerfile.

A critical product meets this standard when:

- [ ] A clean build is reproducible from a known commit.
- [ ] The runtime and configuration requirements are documented.
- [ ] The image runs on every claimed architecture.
- [ ] The product can be deployed without its original hosting provider.
- [ ] Critical flows pass end-to-end checks on the alternate target.
- [ ] Data is stored outside ephemeral compute.
- [ ] Database and object data have independent backups.
- [ ] A compatible isolated restore has succeeded.
- [ ] Authentication, secrets and external integrations have a documented recovery path.
- [ ] Monitoring, alerts, rollback and incident procedures exist.
- [ ] The migration and recovery process has been exercised.

## 19. Repository governance

- This document defines the cross-product engineering standard.
- Product-specific architecture documents define current implementation and boundaries.
- Infrastructure runbooks define exact operational procedures.
- The master roadmap records capability status and priorities.
- A documented standard must never be used as evidence that a feature is implemented.
- Update this standard when a durable engineering decision changes.
- Record exceptions with rationale, risks, owner and exit plan.

**Final direction:** Shadecode owns its source, application contracts, deployment process, domain control, data recovery strategy and technical decisions. Providers supply capabilities; they do not own the future of our products.
