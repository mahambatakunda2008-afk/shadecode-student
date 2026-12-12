# ADR: File-backed local workspace for Cortex OS

Status: staged prototype implemented; browser runtime validation and production integration remain blocked on test evidence
Date: 2026-12-12
Branch: infra/netlify-staging

## Decision

Evaluate SQLite compiled to WebAssembly and stored in the browser Origin Private File System (OPFS) as the primary structured local workspace for the web/PWA edition of Shadecode Student.

The intended browser-side database is a per-origin private file, for example `cortex.db`, created automatically on first use. SQLite provides relational tables, indexes, constraints and transactions without requiring a hosted database provider for local study workflows.

Use the official `@sqlite.org/sqlite-wasm` package as the first implementation candidate. Run the SQLite engine in a dedicated Web Worker; do not block the UI thread with database operations. Prototype the `opfs-sahpool` VFS first because SQLite documents it for deployments that cannot safely add COOP/COEP headers. Do not add cross-origin isolation headers globally without auditing every third-party asset, auth flow and embedded resource. The prototype uses the `opfs-sahpool` VFS with a Web Lock to enforce one active database worker per origin. A second tab receives a clear busy error rather than waiting indefinitely or opening the same database concurrently. This is an explicit prototype limitation; production UX must coordinate tabs or fall back to the existing IndexedDB store.

## What this does and does not mean

- OPFS is browser-managed private storage. The app can create and manage the database without a file picker or cloud account.
- OPFS files are not ordinary user-visible files. Users cannot browse to the database file in File Explorer.
- Export/import must provide a user-controlled backup file. Use an explicit download or file picker flow, with an encrypted portable backup format.
- If a user wants the database in a normal folder, use a user-initiated File System Access API flow where supported; never assume silent arbitrary filesystem access.
- Browser storage remains subject to quotas, user clearing and browser/device loss. Request persistent storage where available, report storage health, and encourage backups.
- The native/desktop editions may use a normal SQLite database file in the app's data directory, with the same repository contract and portable export format.

## Existing system and migration constraints

The current app already has multiple IndexedDB stores, including `shadecode-local-first` (records, operations, metadata and conflicts), plus offline lesson, note, quiz and other stores. Some code still depends on authenticated Supabase identity, including `mutateRecord`.

Do not replace these stores in one step. First inventory every durable data domain and its current source of truth. Build a versioned, idempotent importer that copies existing local records into the new workspace, validates counts and ownership, and retains legacy data until the user has a verified backup and migration success. Never infer remote account ownership from a device ID.

## Technical spike acceptance tests

1. Build and load SQLite WASM in a dedicated worker under the current Next.js and Netlify staging configuration. The initial isolated prototype now exists in `src/lib/storage/`; this acceptance test is not yet verified.
2. Create/open `cortex.db` in OPFS automatically on HTTPS; close and reopen the app and verify records remain.
3. Test transactions, schema migrations, interrupted writes, quota exhaustion, storage unavailable, and worker restart.
4. Test the supported browsers actually used by target learners, including current Chromium/Chrome/Edge and Firefox; test Safari where it is in the support target.
5. Test two tabs and worker lifecycle/locking. The prototype enforces one active writer with Web Locks and rejects a second tab; verify lock release on normal close, tab close and worker crash.
6. Prototype `opfs-sahpool` without changing global response headers. Verify worker bundling and WASM asset loading in Next.js/Netlify. Only test other VFS modes if required; any COOP/COEP change requires a full third-party asset and auth compatibility audit.
7. Demonstrate export, import, encrypted backup/restore and integrity checks.
8. Demonstrate a full offline study workflow without Supabase credentials, login or AI-provider keys. The current SQLite adapter is intentionally not connected to production repositories, so this remains unverified.
9. Measure bundle size, startup time, memory and query/write latency on low-end devices before deciding to ship it.

## Rollout strategy

- Keep the existing IndexedDB implementation intact during the spike.
- Add a storage adapter and tests; do not let UI components depend directly on SQLite APIs.
- If the spike passes, migrate one low-risk domain first, then expand domain by domain.
- Keep a tested IndexedDB fallback for browsers where OPFS is unavailable or unreliable.
- Do not dual-write indefinitely. Establish one canonical local store per migrated domain and a safe, resumable migration path.
- Preserve optional Supabase sync as a separate transport. It is not the local persistence layer.
- Keep AI provider integration separate from all storage decisions.

## References

- MDN, Origin Private File System: https://developer.mozilla.org/en-US/docs/Web/API/File_System_API/Origin_private_file_system
- Official SQLite WASM package: https://www.npmjs.com/package/@sqlite.org/sqlite-wasm
- SQLite WASM, Persistent Storage Options: https://sqlite.org/wasm/doc/trunk/persistence.md
- MDN, Storage quotas and eviction criteria: https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria
