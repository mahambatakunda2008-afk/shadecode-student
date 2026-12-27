# Dependency Security Audit and Remediation Plan

Date: 2026-12-27  
Source: GitHub Actions CI run `52143300614`, commit `ff145bfdcb59584627056d720631f66455467803`.  
Lockfile baseline: `package-lock.json` on `feat/offline-integration-inventory`.

## Verified audit result

The CI install audited 981 packages and reported **29 findings: 2 critical, 1 high, 21 moderate, and 5 low**. The audit output was expanded to identify package names, direct/transitive status, affected ranges, advisories and whether npm reports an available fix.

The lockfile resolved these important direct packages:

| Package | Resolved version | Role |
|---|---:|---|
| `next` | 16.4.2 | Production framework |
| `vite` | 8.3.5 | Development/test tooling |
| `vitest` | 4.1.11 | Test runner |
| `@ducanh2912/next-pwa` | 10.2.9 | PWA/service-worker build integration |
| `katex` | 0.16.47 | Mathematical rendering |
| `shadcn` | 4.22.0 | UI tooling |

The following high-priority transitive versions were resolved:

| Package | Resolved version | Introduced through |
|---|---:|---|
| `cross-spawn` | 7.0.6 | `eslint`, `execa`, `@modelcontextprotocol/sdk` dependency paths |
| `ws` | 8.21.0 | `@supabase/realtime-js` |
| `@vitest/mocker` | 4.1.11 | `vitest` |
| `@hono/node-server` | 2.1.5 | Transitive dependency |
| `hono` | 4.13.24 | Transitive dependency |

## Severity triage

### Critical

- **`cross-spawn@7.0.6`:** Windows command/argument injection issues. This is particularly important for the Windows development and release toolchain. The advisory fixes include 7.1.0 and a later correction at 7.1.1. Upgrade to at least 7.1.1. See [GHSA-ghv9-86vm-4v8m](https://github.com/advisories/GHSA-ghv9-86vm-4v8m) and [CVE-2026-137197](https://advisories.gitlab.com/npm/cross-spawn/CVE-2026-137197/).
- **`vite@8.3.5`:** Critical development-server remote code execution. The advisory affects network-exposed Vite development servers; a normal production build served as static output is not affected. Vite 8.3.7 is the patched 8.3 branch. See [GHSA-p4f5-76q4-ffq7](https://github.com/advisories/GHSA-p4f5-76q4-ffq7).

### High

- **`ws@8.21.0`:** Memory-exhaustion denial of service from unbounded automatic Pong responses. It is in the Supabase Realtime dependency path. The patched 8.x release is 8.23.0. See [GHSA-37g9-w4hg-h9qr](https://github.com/advisories/GHSA-37g9-w4hg-h9qr).

### Moderate and low

The audit identified these additional packages:

- Moderate: `@ducanh2912/next-pwa`, `@hono/node-server`, `@ts-morph/common`, `@typescript-eslint/eslint-plugin`, `@typescript-eslint/parser`, `@typescript-eslint/type-utils`, `@typescript-eslint/typescript-estree`, `@typescript-eslint/utils`, `@vitest/mocker`, `fast-uri`, `glob`, `hono`, `minimatch`, `next`, `postcss-selector-parser`, `semver`, `shadcn`, `terser`, `ts-morph`, `typescript-eslint`, `vitest`.
- Low: `@rollup/plugin-terser`, `katex`, `serialize-javascript`, `workbox-build`, `workbox-webpack-plugin`.

The `@vitest/mocker` issues are fixed in Vitest 4.1.12. See [GHSA-qxg6-89mg-rqv8](https://github.com/advisories/GHSA-qxg6-89mg-rqv8) and [GHSA-xp26-3454-mjgp](https://github.com/advisories/GHSA-xp26-3454-mjgp).

## Remediation strategy

1. Prefer non-breaking updates within the existing declared semver ranges, then regenerate and commit the lockfile.
2. Verify the resulting lockfile resolves `cross-spawn >=7.1.1`, `vite >=8.3.7`, `ws >=8.23.0`, and `@vitest/mocker >=4.1.12`.
3. Update Next.js to a patched release and run the full production build and app test suite.
4. Re-audit after the lockfile update. A finding is closed only when the resolved package is outside every affected range.
5. Review major-version changes separately. npm's suggested `@ducanh2912/next-pwa` fix points to 8.3.0 with a major-version flag despite the project resolving 10.2.9; do not accept that downgrade automatically. KaTeX's suggested 0.19.4 update also requires rendering/regression checks.
6. Do not use `npm audit fix --force` or blanket overrides without checking the dependency graph and running compatibility tests.

## Current remediation experiment

A CI-only trial has been added to run `npm audit fix --package-lock-only --ignore-scripts`, reinstall from the resulting lockfile, and report the post-fix audit. The job also emits a compressed copy of the generated lockfile for review. This trial does not modify the repository's committed lockfile by itself.

The completed trial in CI run `52144052368` audited 947 packages after the semver-compatible update attempt and reduced the generated-lockfile findings from 29 to **8: 0 critical, 0 high, 7 moderate, and 1 low**. The remaining package findings were `@ducanh2912/next-pwa`, `@sentry/bundler-plugins`, `@sentry/nextjs`, `@sentry/webpack-plugin`, `glob`, `katex`, `minimatch`, and `semver`. The trial therefore eliminated all critical and high findings in its temporary lockfile, but did not establish a clean audit.

No dependency upgrade is considered complete until the generated lockfile is reviewed, committed, and all relevant CI checks pass. In particular, do not accept the major-version PWA downgrade or KaTeX major upgrade merely to reduce the audit count.

## Boundaries

- The audit is a dependency inventory, not proof that every vulnerable code path is reachable in production.
- The Vite advisory specifically concerns a network-exposed development server; confirm server exposure before assessing runtime exploitability.
- The Windows command-injection finding remains a priority because this repository includes Windows development/release workflows.
- No production data, credentials, or deployed environments were changed during this audit.
