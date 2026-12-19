# Online API and capability parity register

**Baseline date:** 2026-12-19  
**Status:** Inventory baseline captured; endpoint-by-endpoint parity verification remains in progress.  
**Rule:** Every online API and connected capability must be available on Web and every supported native client.

## 1. Repository inventory baseline

A read-only GitHub tree inspection on 2026-12-19 found:

- **137** Next.js route handlers under `src/app/api/**/route.ts`.
- **43** public/internal Kotlin methods in Android's `NativeApi.kt`.
- **27** distinct Supabase REST, RPC and Edge Function endpoint roots referenced by that Android client.
- A dedicated native route family also exists in the Web repository under `src/app/api/native/**`.

These are source-code counts, not proof that all 137 routes are public learner capabilities, that all should be called by every role, or that parity is complete. Some routes are admin/internal/webhook-only and must remain restricted by role and server authorization. The inventory must classify purpose and access policy before client exposure.

## 2. Initial API surface classification

The Web route inventory spans these domains:

| Domain | Web route families observed | Parity requirement |
|---|---|---|
| Identity and learner context | account, onboarding, learner, profile/context | Same identity, session lifecycle and authorization |
| Cortex and AI | cortex, generation, intelligence, insights | Same server-owned provider chain, tools, memory and policy |
| Learning | learn, tutorials, library, curriculum, study | Equivalent lesson, practice and learning outcomes |
| Exams | exam-hub, exam-sim, challenge, results, papers | Equivalent paper access, attempt persistence, marking and results |
| Study management | study-plan, tasks, goals, achievements, sync | Consistent cross-device state and idempotent sync |
| Communications | WhatsApp, teacher, feedback, notifications | Role-safe communication and equivalent connected capability |
| Content and discovery | shadenet, careers, search, exports | Same applicable service access and privacy controls |
| Platform operations | admin, internal, webhooks, experiments | Server-only or role-restricted where appropriate; never expose merely to achieve superficial parity |
| Practical learning | comp-lab, virtual-lab, handwriting | Equivalent user outcome with platform-specific device adapters |

## 3. Android client evidence

The inspected `android/app/src/main/java/com/shadecode/student/NativeApi.kt` contains methods for:

- Authentication, session refresh, profile and subject loading.
- Lesson loading, generated lesson persistence and progress.
- Timetable and task workflows.
- Exam papers, syllabi, facets, exam generation and marking.
- Cortex AI health and Gemini connectivity probes.
- Focus completion and past-paper activity.
- Push-device registration and notification preferences/read state.
- School announcements and teacher-learner conversations.
- Online speech synthesis/transcription and pronunciation contribution/review.

It calls a mixture of Supabase Auth/REST/RPC/Edge Functions and application-specific native endpoints. This confirms meaningful native online functionality exists. It does **not** prove the Android client can invoke every applicable Web capability.

## 4. Required parity classification

Every route/function/RPC must be assigned one of these classes:

- **Shared learner capability:** must be available on Web and every supported native client.
- **Shared role-gated capability:** available on all clients that support the relevant role, with identical server authorization.
- **Platform adapter:** same product outcome through OS-specific APIs, such as notifications, speech, files, camera and background execution.
- **Server-only/internal:** must not be called directly by clients; expose a safe shared application operation if a client workflow needs it.
- **Deprecated/unused:** documented with replacement and removal owner; do not silently treat as shipped.

For each entry, record its Web integration, Android integration, iOS integration, desktop-native integration, auth/RLS policy, request/response contract, offline/sync behaviour, tests and verification date.

## 5. Work plan

- [x] Capture initial Web route count and Android API client surface.
- [ ] Enumerate every route, Edge Function and RPC with purpose and access classification.
- [ ] Map each shared learner capability to actual Web and Android call sites.
- [ ] Identify missing Android integrations and add them through the existing shared server-side contracts.
- [ ] Inventory and implement iOS-native integrations if/when iOS is a supported release target.
- [ ] Inventory and implement desktop-native integrations if/when desktop is a supported release target.
- [ ] Add cross-client contract tests for authentication, authorization, payloads, error semantics, quotas, retries, idempotency and data consistency.
- [ ] Add a CI parity gate so new APIs cannot ship without all supported clients being considered and tested.
- [ ] Reconcile this register with the product capability registry and master execution plan after each meaningful change.

## 6. Security and architecture constraints

- Never expose provider API keys or privileged service-role credentials in Web bundles or native packages.
- Do not expose admin, webhook, internal job, or reviewer operations to learners merely to increase endpoint counts.
- Reuse the existing Cortex/provider orchestration; do not create per-platform AI routers.
- Preserve Supabase RLS and server-side role checks. A hidden button is not an authorization boundary.
- Prefer stable, versioned application contracts for workflows requiring business rules, provider orchestration or privileged access.
- Native local persistence and OS integration are adapters, not permission to fork canonical learning rules.
- Network loss must enter an explicit local queue/retry/recovery path where the operation is safely replayable.

## 7. Definition of done

A capability is complete only when the same authorized user can perform the same user-facing task on Web and every supported native client, with equivalent data, safety, provider availability/fallback semantics and recovery. If a platform is not implemented or not tested, mark it incomplete.

**Standing instruction: all APIs, providers and online capabilities everywhere: Web + all supported native clients.**
