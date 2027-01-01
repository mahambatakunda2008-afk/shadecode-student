# SIF-002 Portable AI Core: Source Audit

**Date:** 2026-12-29  
**Status:** Source audit complete; automated parity gate implemented; single-source extraction remains open  
**Branch:** `feat/sif-002-portable-ai-core`  
**Tracking:** [Issue #782](https://github.com/mahambatakunda2008-afk/shadecode-student/issues/782)

## Objective

Make the Node and Deno inference paths consume one maintained provider execution core. This is a correctness and maintainability milestone, not a new provider router.

## Current source layout

- Node implementation: `src/lib/ai-core/`
- Deno implementation: `supabase/functions/cortex-chat/_shared/ai-core/`
- Canonical authenticated entry point: `supabase/functions/cortex-chat/index.ts`
- Compatibility route: `src/app/api/cortex/chat/route.ts`

The Edge Function's shared modules are not all independent implementations. Most are byte-identical copies, but the two directories have started to drift.

## Blob-level comparison

The following source files have identical Git blob hashes on the audited `main` branch:

| Module | Node blob | Deno blob | Result |
|---|---|---|---|
| attempt.ts | `5d0fe873` | `5d0fe873` | Identical |
| budget.ts | `02421e55` | `02421e55` | Identical |
| chat-completions.ts | `59453e81` | `59453e81` | Identical |
| circuit-breaker.ts | `709e73ef` | `709e73ef` | Identical |
| cloudflare-ai.ts | `7bdb35b5` | `7bdb35b5` | Identical |
| cortex-chat-contract.ts | `21881f68` | `21881f68` | Identical |
| gemini-content.ts | `559c2e2f` | `559c2e2f` | Identical |
| hedge.ts | `4e1bb5f0` | `4e1bb5f0` | Identical |
| provider-error.ts | `e1eede3a` | `e1eede3a` | Identical |
| provider-plan.ts | `cc5c229c` | `cc5c229c` | Identical |

The following modules differ:

| Module | Difference observed | Required investigation |
|---|---|---|
| chat-completion-transport.ts | Import/source hash differs | Determine whether only Deno extension/import adaptation or behaviour changed |
| gemini-transport.ts | Source hash differs | Compare transport and runtime-specific dependencies |
| provider-attempt.ts | Source hash differs | Compare semantics, not only imports |
| provider-coordinator.ts | Source hash differs | Compare orchestration and cancellation behaviour |
| provider-registry.ts | Source hash differs | Compare complete file and configuration semantics |

Node-only test files are not present in the Deno directory. Shared deterministic conformance fixtures are not yet established.

## Proposed source-of-truth direction

Prefer a single portable source tree for runtime-neutral policy and orchestration, imported by both Node and Deno. Keep runtime-specific boundaries separate:

- Runtime-neutral: provider plan, attempt policy, coordinator, budget/deadline calculations, breaker state machine, error classification, request/response contract.
- Node boundary: Node/Next environment access, application telemetry, provider secret resolution and Node test harness.
- Deno boundary: Deno environment access, Supabase auth/RPC, Edge Function request handling and Deno test harness.
- Provider transports: shared only where the implementation is genuinely runtime-neutral; otherwise retain thin runtime-specific adapters behind a common interface.

Before choosing the import mechanism, verify the actual `tsconfig.json`, Next.js resolver behaviour, Deno import rules, Supabase CLI test workflow, and package scripts. Do not introduce a workspace/package-manager migration solely to solve this problem.

A direct relative import from the Edge Function into a canonical TypeScript source directory may be viable, but it requires explicit `.ts` import-specifier compatibility and CI verification. Do not adopt it until the existing Node build and test configuration is checked. If that is incompatible, use a generated Deno mirror with a deterministic generator and CI drift check, not manual copy-and-paste.

## Implementation order

1. Fetch and compare the full contents of each differing module; record semantic differences.
2. Inspect package scripts, TypeScript configuration, Deno/Supabase configuration and existing CI workflows.
3. Select and document the source-of-truth mechanism.
4. Move or generate the runtime-neutral core with no behavioural changes.
5. Add shared JSON/TypeScript conformance cases and run them in both runtimes.
6. Add Deno handler tests for auth, request bounds, rate limiting, provider success/failure/exhaustion and safe error responses.
7. Run existing Node tests and type checks; compare output/provenance against baseline.
8. Only after green checks, propose the compatibility-route migration. No production routing change is part of this issue.

## Guardrails

- Provider keys and Supabase service-role credentials stay server-side.
- No transcript persistence, hidden memory, or model-training collection.
- No device enrollment or participant compute/data collection in this milestone.
- Preserve the versioned v1 contract and truthful execution provenance.
- No production deployment or traffic switch without explicit approval.

## SIF-002 implementation update (2026-12-30)

A full-content comparison of the five previously differing modules on this branch found that the differences are limited to relative import specifiers: the Deno copies use explicit `.ts` suffixes, while the Node/Next copies omit them. No implementation-body difference was identified in those five files.

The repository now contains:

- `scripts/sync-cortex-ai-core.mjs`: explicit 15-module manifest. It generates the Deno mirror from `src/lib/ai-core`, adding the explicit relative-import `.ts` extensions required by Deno.
- `npm run sync:cortex-ai-core`: regenerate the Deno mirror after changing the canonical Node source.
- `npm run check:cortex-ai-core-parity`: verify that every tracked Deno mirror exactly matches generated output.
- CI step in `.github/workflows/ci.yml`: runs the generation check on the normal verification job.

The Node source is now the declared source of truth; Deno files are generated compatibility output, not independently maintained implementations. The check is intentionally strict: implementation differences, module omissions, and missing mirror files fail. This retains Deno's explicit TypeScript import extensions without changing runtime resolution or introducing a workspace migration.

**Open work:** the generator and exact-output check are committed, but this new check still needs a green CI run before the generated-source workflow can be called verified.

**Validation state:** CI has started for draft PR #783. At the time of this update, the main verification job is still running; no passing result is claimed.

## Completion evidence required

Attach the selected architecture, changed-file inventory, exact test commands and outputs, CI run, and a Node/Deno conformance report. This audit document does not mark the extraction or tests complete.
