# Native Windows Feature Parity Register

Status is based on source inspection of the Windows foundation branch. "Not integrated" means the Windows desktop shell does not currently expose the corresponding Android destination or workflow; it does not mean the capability is absent from the web product.

## Current Windows baseline

| Capability | Windows status | Evidence / boundary |
|---|---|---|
| Learner sign-in and session restore | Implemented | Supabase auth provider; Windows DPAPI protects refresh credentials. |
| Learner profile and selected subjects | Implemented | Authenticated learner-scoped workspace reads. |
| Lesson catalogue and text reader | Partial | Reads and caches lesson blocks; renders explanations, worked examples, formulas and steps; interactive multiple-choice checks support text or option-letter answer keys, feedback and answer reveal. Markdown HTTPS links to images, audio, video, PDFs and other resources are classified and can be opened with the device's default handler. Resources are not downloaded or rendered inline; a full assessment workflow is not implemented. |
| Offline lesson access | Implemented for cached text lessons | Learner-scoped local files; offline discovery and resume. |
| Lesson progress synchronization | Implemented | Durable queue, monotonic progress, exact-revision acknowledgement, authenticated retry. |
| Cross-device progress conflict resolution | Not implemented | No explicit conflict model or learner-facing recovery flow. |
| Cortex chat | Not integrated | Android has local-first chat with per-turn cloud consent; desktop has no corresponding destination/runtime. |
| Study planner | Partial | Authenticated plan, offline quick sessions, week navigation, ICS import/export, local reminders. |
| OS notifications/background reminder delivery | Partial | Packaged Windows bridge schedules/cancels native toast notifications; unpackaged builds use the experimental Task Scheduler notification-area helper. Local reminders remain authoritative and are checked while the app runs/on next open. CI validates package-identity schedule registration and cancellation, but visible toast delivery, permissions/quiet hours, sleep/wake behavior and physical Windows acceptance remain unverified. |
| Past papers and exam simulation | Local exam simulation implemented; cross-device sync gated | Generates secured practice papers, runs timed answering with autosaved local snapshots, supports recovery/history, submits for marking and displays per-question feedback. The learner-scoped local attempt store protects submitted-state integrity and archives conflict copies. Cloud attempt listing/restore/CAS code is present but deliberately gated until the exam-attempt database migration is approved and applied. The full past-paper catalogue/download workflow remains separate. |
| Virtual Lab and practical learning tools | Not integrated | No Windows destination. |
| Tasks and assignments | Not integrated | No Windows destination. |
| Timetable | Partial | Planner and calendar groundwork exist; full timetable workflow is not migrated. |
| School messages and announcements | Not integrated | No Windows destination. |
| Notification centre | Not integrated | No Windows destination. |
| School finance | Not integrated | No Windows destination. |
| Speech and accessibility workflows | Not integrated | No Windows speech destination/runtime. A provider-neutral request/capability/bounded-PCM stream contract and unit tests now exist, but no provider, voice-pack lifecycle, synthesis, playback or lesson UI is connected. A separate architecture plan defines the app-managed offline TTS path. A pinned Sherpa-ONNX Windows x64 runtime-load/export smoke workflow is now in place; native synthesis, playback, clean-machine packaging, binary licence inventory and voice-pack verification remain incomplete. |
| File integration | Not implemented | No complete learner-facing file workflow. |

## Migration order

Each slice must be usable end-to-end, have tests, and preserve the Android app's existing storage and authentication behavior.

1. **Shared-contract bridge**
   - Keep Android's existing Room and DataStore stores authoritative.
   - Add adapters over existing account-scoped tables and session state; do not create a second Android database or copy credentials into shared models.
   - Validate learner ownership at every adapter boundary.
   - Keep access/refresh tokens and platform credential handling outside shared domain contracts.

2. **Windows learning completion**
   - Add inline media rendering, controlled downloads and offline resource caching; current support only opens safe HTTPS Markdown links with the system handler.
   - Add explicit cross-device progress conflict detection and a recoverable learner-facing resolution path.
   - Verify offline-first behavior through restart, account switch, and network interruption tests.
   - Investigate app-managed Windows offline narration using the gates in [the Windows Shadecode Audio runtime plan](../docs/architecture/WINDOWS_SHADECODE_AUDIO_RUNTIME_PLAN_2026-12-26.md); do not substitute OS-installed speech or claim language support without evaluation.

3. **Cortex desktop vertical slice**
   - Reuse the versioned Cortex request/response contract and canonical backend route.
   - Attempt supported local inference first where a desktop runtime is available.
   - Cloud inference must be opt-in for each turn; show execution provenance and never silently upload conversation context.
   - Keep the desktop feature disabled or clearly unavailable when the canonical backend is not deployed/configured.

4. **Learning and assessment**
   - Complete acceptance of the local Exam Simulation workflow: generated paper integrity, timer expiry, answer autosave/recovery, submission, marking feedback and accessibility.
   - Approve and apply the exam-attempt database migration before enabling cloud attempt listing/restore/CAS sync; then test conflicts and recovery across two devices.
   - Migrate the shared past-paper catalogue/download workflow, tasks, practice and Virtual Lab in complete vertical slices.
   - Reuse existing server contracts and offline stores where appropriate; do not fork business rules between platforms.

5. **Communication and student services**
   - Migrate notifications, announcements, school messages, finance and timetable.
   - Complete Windows OS-notification acceptance: permission/quiet-hours behavior, visible toast delivery, cancellation, sleep/wake and overdue reconciliation on physical Windows devices.

6. **Release acceptance**
   - Physical Windows install/upgrade/uninstall and learner acceptance.
   - MSIX package identity and publisher must match the verified Microsoft Partner Center account; CI test identity is not publishable identity.
   - Signed Store submission package, certification, listing, and update validation.
   - Android physical-device acceptance and a fresh signed release build.
   - Web remains a full first-class experience, not a prerequisite or reduced companion.

## Non-negotiable verification gates

- No production Supabase or Cloudflare deployment without separate approval.
- No PR merge without explicit authorization.
- No secrets or service-role keys in native clients.
- No silent cloud AI fallback, device enrollment, or model-training participation.
- Every platform-specific implementation must have automated tests plus physical-device acceptance before release claims.
- A successful package build is not equivalent to a signed Store submission or published release.
