# Antigravity Engineering Playbook

**Purpose:** Use Google Antigravity as an AI-assisted engineering environment for Shadecode Student / Cortex OS, including UI/UX, web, native clients, backend, intelligence, testing and release preparation.

This playbook supplements the master roadmap, architecture contracts and execution register. It does not override them.

## Start every task with repository truth

1. Read this playbook, `README.md`, the relevant sections of `docs/MASTER_SHADECODE_ROADMAP_2026-09-01.md`, `docs/MASTER_WORK_REGISTER_AND_GROWTH_PLAN_2026-10-24.md`, `.cortex/tasks.md`, and the relevant architecture contracts.
2. Inspect the current branch, working tree, recent commits, open issues/PRs and CI state before changing code.
3. Trace the existing implementation and tests. Search for existing components, services, data stores, migrations and patterns before adding replacements.
4. Record the exact files, runtime paths and acceptance criteria that the task touches.
5. If repository state or a required dependency cannot be inspected, state the limitation instead of guessing.

## UI/UX is first-class engineering

Antigravity must be used for visual design and implementation, not only backend coding or prototype generation.

For every UI task:

- Inspect the existing design system, tokens, icons, typography, layouts and reusable components first.
- Preserve the established Shadecode identity and working interaction patterns unless a redesign is explicitly justified.
- Design responsive states for supported screen sizes, including narrow mobile layouts and desktop.
- Include loading, empty, error, offline, success, disabled, focus and accessibility states where relevant.
- Implement real interactions and connect them to the real application state and APIs. Do not ship decorative controls or fake data as finished features.
- Run the application and inspect actual rendered screens in a browser at representative viewport sizes.
- Check keyboard navigation, focus visibility, semantic structure, contrast and reduced-motion behavior.
- Capture before/after screenshots when visual changes are material; report what was visually verified and what was not.

## Platform parity

Treat Web, Android and Windows as first-class clients. A feature's contract should identify:

- Shared business rules and data contracts.
- Platform-specific presentation and interaction.
- Local persistence and offline behavior.
- Authentication, authorization and account isolation.
- Synchronization, retries, conflicts and recovery.
- Notifications, accessibility and device integration where applicable.
- Platform-specific tests and release requirements.

Do not assume that a web implementation proves native parity. Do not force identical UI where platform conventions differ. Keep shared behavior consistent while respecting each platform.

## Architecture and data safety

- Preserve existing working architecture; prefer small, reversible changes over rewrites.
- Keep deterministic calculations, permissions, identity, scoring, mastery and other authoritative state separate from generative model output.
- Preserve learner data, source provenance, timestamps and account boundaries.
- Respect Supabase RLS and server-side authorization. Never weaken access controls to make a feature work.
- Do not introduce a second event queue, offline store, mastery system or sync mechanism without proving the existing one is unsuitable and documenting the migration.
- Do not run destructive operations against production data.
- Never expose secrets in source, logs, screenshots, commits or prompts. Do not read unrelated personal files or environment secrets.
- Do not train models on learner data or share learner data between users without explicit, reviewed consent and a documented design.

## AI and intelligence

- Treat Cortex as a measurable, domain-specialist learning-intelligence system, not a collection of chatbot calls.
- Reuse canonical learning events, mastery semantics, curriculum identity and provenance.
- Record uncertainty and evidence quality; abstain when evidence is insufficient.
- External model providers are optional capacity, not the sole source of core product intelligence.
- Benchmark local/on-device approaches on actual target devices before claiming offline AI capability.
- Measure quality, latency, memory, bandwidth, energy and cost where relevant.

## Testing and verification

Choose tests based on the change. For applicable web changes, run:

```bash
npx tsc --noEmit
npm run lint
npm test
npm run build
```

Also run relevant Playwright tests, curriculum checks, accessibility/contrast audits and native build/test commands when those areas change.

For UI changes, browser verification is mandatory where the environment supports it: open the running app, exercise the real interaction, inspect responsive layouts, and check console and failed network requests. A successful build alone is not UI verification.

For offline/sync changes, test reload and reopen, queued writes, retry/idempotency, account switching, reconnect, conflict behavior and recovery. Use a real supported device for claims that cannot be established in a browser simulation.

Report exact commands, results, failures and untested areas. Never invent test output or claim a check passed unless it ran successfully.

## Git and change management

- Work on a dedicated feature or chore branch; do not make unreviewed changes directly on `main`.
- Keep changes focused and commits understandable.
- Do not force-push, rewrite shared history, delete branches, merge PRs or change production settings without explicit approval.
- Do not commit secrets, generated build output, local databases, personal data or unrelated files.
- Before opening a PR, inspect the complete diff and confirm no unrelated changes are included.
- Update the relevant roadmap, execution register, architecture record and `.cortex/tasks.md` when the change materially affects them.
- A plan, code generation, open PR, green build or deployment attempt is not proof of end-to-end completion.

## Definition of done

A task is complete only when:

1. The implementation exists in the intended product and platform(s).
2. Acceptance criteria are met by observable behavior.
3. Relevant automated tests pass.
4. UI changes have been visually inspected where applicable.
5. Security, privacy, offline and data implications have been reviewed.
6. Documentation and milestone records reflect verified reality.
7. The exact branch/commit and remaining limitations are reported.

Use conservative statuses: **Critical/Blocked**, **In progress**, **Planned**, and **Verified complete**.
