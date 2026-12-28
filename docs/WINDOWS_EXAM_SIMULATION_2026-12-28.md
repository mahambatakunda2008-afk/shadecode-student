# Windows Exam Simulation implementation checkpoint (2026-12-28)

## Scope implemented in this checkpoint

The Windows desktop client now has an initial timed Exam Simulation workflow wired to the canonical Supabase Edge Function used by the native Android client.

- `DesktopNativeExamApi` calls:
  - `POST /functions/v1/native-exam-sim/generate`
  - `POST /functions/v1/native-exam-sim/mark`
- It uses the existing signed-in learner's in-memory access token and the public Supabase anon key. It never uses a service-role key.
- It retries once after HTTP 401 through `DesktopProgressSession.refreshAfterUnauthorized`.
- It validates the secured paper ID, question count, required question fields, MCQ structure, final report and `evidenceRecorded` before returning a completed result.
- The UI generates a five-question medium-difficulty practice paper for a configured learner subject, starts a deadline-based timer, supports text and multiple-choice answers, and checkpoints the local attempt.
- The UI can recover a previously saved attempt, continue answering while time remains, submit saved answers for canonical marking, and display the final report.
- The existing `DesktopExamAttemptStore` protects Windows snapshots with current-user DPAPI and prevents a submitted attempt from being reopened as active.

## Persistence and timing behavior

- Attempt identity is a UUID generated once when the paper is started.
- The complete secured paper response, question array, answers, deadline and report are stored in the per-user application data directory.
- Answer changes are debounced before local persistence; the UI also exposes an explicit Save action.
- The deadline is authoritative. Remaining time is recomputed from the deadline after resume instead of trusting a decrement-only counter.
- A periodic local checkpoint records the current answers and remaining time while the app is open.
- A marking failure leaves the active attempt and answers saved locally so the learner can retry.

## Security boundaries

- Exam generation and marking remain server-authoritative. The Windows client does not implement its own question generator, answer key, scoring or marking model.
- The server validates learner ownership and configured subjects, stores generated papers, marks against the secured paper and records completion evidence.
- Access tokens are not passed to Compose UI.
- DPAPI protects local attempt snapshots for the current Windows account. There is no plaintext fallback when DPAPI fails.
- Cloud snapshots are owner-scoped. Authenticated clients have read-only table access; all cloud writes go through the `SECURITY DEFINER` CAS RPC with a fixed search path, preventing direct table-write bypasses.
- Request size is limited to 900 KB and response size is bounded by the transport.
- The local encrypted store remains the source of truth while an attempt is in progress. A separate, migration-gated CAS layer now supports explicit cloud discovery, restore, manual sync and keep-local conflict resolution.

## Tests added

- `DesktopNativeExamApiTest` checks authenticated generation, canonical endpoint selection, request content, 401 refresh, evidence-recorded marking, and the Windows CAS RPC request/revision contract.
- The Windows exam API now has an authenticated `sync_exam_attempt_cas` RPC adapter with strict operation UUID, learner, status, and server-revision validation.
- The encrypted Windows attempt store now persists immutable pending operation IDs, base revisions and payloads before network calls; retries reuse the same operation.
- Added authenticated `POST /rest/v1/rpc/get_my_exam_attempts` discovery to the Windows API, including one 401 refresh retry and strict JSON-array response parsing. The server contract returns at most 100 owner-scoped rows; pagination is not available yet.
- Added an atomic `restoreIfAbsent` store primitive. It encrypts through the same configured protector and refuses to replace any existing local attempt. A focused regression test verifies that a competing cloud snapshot cannot overwrite local answers.
- Added a Windows cloud-attempt catalogue that filters malformed, foreign-owner, unsupported-status and already-local rows. Selected snapshots are re-fetched, checked against the authenticated learner and attempt identity, parsed as paper/question/answer JSON, bounded to 900 KB, and validated for a final report when submitted.
- Added safe mapping from the shared Android CAS payload into the Windows attempt model, preserving the server revision. Expired active attempts restore as non-running attempts; no timer is silently restarted.
- Added a Windows coordinator test covering cloud preview, successful restore, server revision preservation and protection of a subsequent local edit.
- Added UI controls for cloud discovery, explicit restore, manual sync and keep-local conflict resolution. These controls are migration-gated and remain disabled by default (`cloudSyncReady = false`) until the separate SQL migration is approved and applied to the intended Supabase project. It acknowledges only the exact operation, retains a local/cloud conflict snapshot, and supports explicit keep-local rebase with a fresh operation ID.
- `DesktopExamAttemptCasCoordinator` now orchestrates accepted writes, immutable retries, edits made during an in-flight sync, conflict capture and keep-local rebase. Coordinator tests use a fake transport and do not require a production database.
- The encrypted local attempt file limit is 2 MB to accommodate both sides of a conflict; each outbound CAS payload remains capped at 900 KB.
- Windows now has the catalogue, validated restore path, and migration-gated UI controls. The controls must remain disabled until the separate SQL migration is reviewed, approved, and applied to the intended Supabase project. Live RPC validation against that environment remains pending.
- Existing `DesktopExamAttemptStoreTest` checks local recovery, learner isolation, terminal submission, local protection behavior and a Windows-only real DPAPI round trip.

## Verification status

The commits introducing this work have been pushed to draft PR #717. GitHub Actions runs for the current branch head are queued or pending at the time of this checkpoint. Do not treat this implementation as CI-verified until the Windows Native Foundation and general CI jobs pass on the latest PR head. The Windows Store MSIX workflow must also pass on the latest head.

No production database migration was applied, no Edge Function was deployed, and PR #717 remains unmerged.

## Remaining work and limitations

- This is the first Windows exam-taking path, not yet full parity with Android's exam experience.
- The initial UI starts five-question practice papers; paper catalogue selection, syllabus/topic selection, difficulty controls and full-screen exam presentation remain to be built.
- It currently renders the questions in one scrollable workspace rather than a paginated exam-paper desk.
- Windows CAS sync groundwork and UI integration are implemented behind `cloudSyncReady = false`. Durable pending-operation staging, exact-operation acknowledgement, conflict snapshot retention, validated cloud restore and explicit keep-local rebase are present. Live sync remains intentionally disabled until the hardened CAS migration is approved and applied to the intended Supabase project.
- There is no background timer guarantee after the app is closed. Resume recalculates remaining time from the saved deadline.
- Conflict resolution currently offers an explicit keep-this-device option only. A keep-cloud option and a side-by-side conflict review are not implemented yet; both snapshots remain stored until an explicit supported resolution succeeds.
- Real Windows-device acceptance, real learner account testing and a two-device cross-platform sync test remain release gates.
- Keep PR #717 draft and unmerged. Do not deploy the Edge Function, apply pending database migrations or merge without explicit approval.
