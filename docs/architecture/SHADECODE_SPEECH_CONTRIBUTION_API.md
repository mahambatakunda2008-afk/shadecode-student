# Shadecode Speech contribution API

Status: authenticated Edge Function and draft database schema are committed. They are not deployed. The SQL file under `supabase/sql/` is a schema draft, not a migration.

## Endpoint

Function: `native-speech-pronunciation`

- Requires a signed-in Supabase user JWT in `Authorization: Bearer ...`.
- Uses Supabase's `@supabase/server` wrapper in `auth: 'user'` mode to verify the caller and build request-scoped clients.
- Uses `ctx.supabaseAdmin` only inside the Edge Function for the private tables. No secret key is manually exposed or forwarded.
- The platform JWT gate remains enabled as the first check, and `@supabase/server` verifies the caller again and creates the privileged server context.
- Rejects anonymous sessions.
- Accepts JSON POST requests up to 12 KB. No audio uploads are accepted.
- Returns `Cache-Control: no-store`.

Actions:

- `submit`: create a text-only contribution, or revise one of the contributor's `NEEDS_CHANGES` submissions by passing its ID.
- `list_mine`: list only the signed-in contributor's submissions.
- `reviewer_queue`: return pending submissions only to accounts assigned in the server-controlled reviewer registry. Excludes the reviewer's own submissions and revisions they have already reviewed.
- `review`: accept one decision for the current revision. The server checks reviewer assignment, self-review, decision values and explicit rights clearance for approvals.

Language and register identifiers match the native app enums, including `ENGLISH_ZIMBABWE` and `YOUTH_SLANG`. Source references are opaque identifiers, not email addresses or arbitrary URLs.

## Database enforcement

The draft SQL defines five tables:

- a server-managed reviewer registry keyed by Auth user ID;
- contribution rows with owner, revision, status and rights attestation;
- review rows unique per contribution revision and reviewer identity;
- an append-only audit ledger;
- per-user rolling-window usage counters and a server-only quota RPC (8 submissions and 30 reviews per hour);
- RLS enabled on every table, with no direct `anon` or `authenticated` table grants;
- service-role-only table grants for the Edge Function;
- a row-locking trigger that serializes review decisions and changes status only after independent approvals;
- trigger-generated audit events in the same transaction as submissions, resubmissions and reviews.

The status trigger blocks stale revisions and refuses reviews after a contribution leaves `SUBMITTED`. A rejection is terminal for that submission revision. Two distinct approved reviewer identities are required for `APPROVED`, and the database check requires every approval to have `rights_decision = CLEARED`.

Audit rows retain a non-identifying contribution UUID reference while allowing contribution and Auth account rows to be deleted. Reviewer codes remain pseudonymous and are not legal names or contact details.

## Reviewer provisioning

There is deliberately no client-facing reviewer enrollment endpoint. An administrator must provision a reviewer row through a trusted administrative process after verifying the person's identity, language competence and independence. The API never trusts client-supplied reviewer IDs or reviewer codes.

## Required deployment sequence

1. Create a timestamped migration using the installed Supabase CLI: `supabase migration new speech_pronunciation_contributions`.
2. Review and copy the SQL draft into that generated migration. Review the schema, grants, RLS, triggers and account-deletion behavior.
3. Apply to a disposable/local Supabase database and test with at least two real Auth test users plus one contributor account.
4. Run database advisors and test that anon/authenticated cannot query or mutate any of the five tables directly.
5. Provision reviewer identities through the trusted admin path.
6. Deploy the Edge Function only after the database migration and secrets are verified.

The Android `NativeApi` now has typed payload builders and methods for submit, list-my-contributions, reviewer queue and review actions. Payload tests mirror the server's language/register identifiers and rights gates. No Compose contribution/reviewer screen has been connected yet.

No production migration or Edge Function deployment was performed by this repository change. The API client methods will return a server error until the schema and function are deployed.
