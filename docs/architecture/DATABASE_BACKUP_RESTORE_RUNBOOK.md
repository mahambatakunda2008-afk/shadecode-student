# Database backup and restore runbook

Status: prepared, not yet executed against production.

## Scope

`scripts/backup/export-supabase-postgres-encrypted.sh` creates an encrypted **partial application-database export**, not a complete Supabase platform backup. It exports eligible user-defined roles, application schema and application data using the Supabase-aware `db dump` command. It then performs a separate, narrowly scoped raw `pg_dump --data-only --schema=auth` for Auth records, excluding `auth.schema_migrations`. The resulting archive contains `roles.sql`, `schema.sql`, `auth-schema.sql`, `data.sql`, `auth-data.sql` and `manifest.json`.

The schema and application-data dumps exclude Supabase-managed schemas. The workflow therefore exports `auth-schema.sql` and `auth-data.sql` separately using PostgreSQL 17 `pg_dump`, both restricted to the `auth` schema and excluding `auth.schema_migrations`. It verifies the DDL definitions and data COPY blocks for `auth.users` and `auth.identities`. The Auth DDL is a versioned snapshot, not a substitute for a compatible Supabase Auth service or its configuration. Restore it only in an isolated environment with a compatible Supabase Auth version. Storage object bytes and platform configuration are not included.

It is a read-only operation against the source database. It does not create, change or delete database records.

It does not export:
- Auth provider configuration, JWT/API secrets or signing keys. The archive includes a versioned Auth schema snapshot and Auth table data, but not the running Auth service or its configuration.
- Supabase Storage object bytes. Storage schema DDL is managed separately; inspect any Storage metadata rows in the data export and do not assume the complete Storage service is restored.
- Auth provider configuration, JWT/API secrets or signing keys.
- SMTP settings, OAuth console settings, webhook secrets or scheduled-job secrets.
- Edge Functions source unless separately exported.
- Vercel/GitHub configuration or other third-party provider settings.

Those surfaces have separate procedures.

## Source database baseline (2026-12-11)

Read-only inventory from the Shadecode Student Supabase project:

| Item | Source value |
|---|---:|
| Supabase region | eu-west-1 |
| PostgreSQL version | 17.6.1.104 (engine 17) |
| Auth users | 80 |
| Auth identities | 80 |
| Public tables | 121 |
| Storage buckets | 4, all private |
| Storage objects | 58 (40,462,742 bytes) |
| Storage tables | 10 |
| Applied migrations | 200 (latest: `20261210114823`) |
| Supabase Edge Functions | 0 |

Storage bucket inventory:
- `past-papers`: 58 objects, 40,462,742 bytes, private.
- `community-uploads-pending`: 0 objects, private.
- `shadecode-backups`: 0 objects, private.
- `teacher-media`: 0 objects, private.

Installed extensions at inventory time:
- `pg_stat_statements` 1.11
- `pgcrypto` 1.3
- `plpgsql` 1.0
- `supabase_vault` 0.3.1
- `uuid-ossp` 1.1
- `wrappers` 0.6.0

These are point-in-time source baselines, not permanent constants. Re-query and record fresh counts immediately before a final export and compare them with the isolated restore. The destination should use PostgreSQL 17-compatible Supabase services and enable the required extensions before restoring application objects. Vault-encrypted values need special handling because the encryption root key is platform-specific.

## Prerequisites

Install and verify:
- Supabase CLI.
- Docker (the CLI uses a Postgres container for the dump).
- `age`.
- `tar`, `gzip`, `sha256sum` and Node.js.

Create an age key pair on a trusted machine. Keep the private key offline or in a dedicated secret manager. Only the public recipient is needed to create a backup. A lost private key makes encrypted backups unrecoverable.

Do not commit connection strings, private keys, database passwords or decrypted dumps.

## Run a manual encrypted export

Set these values in the shell without pasting them into source control:

- `SUPABASE_DB_URL`: database connection string from the Supabase dashboard, preferably a session/direct connection suitable for the dump.
- `BACKUP_AGE_RECIPIENT`: age public recipient.
- `SHADECODE_PROJECT_REF`: expected project ref.

Optional:
- `SHADECODE_BACKUP_DIR`: private output directory, default `$HOME/shadecode-backups`.
- `SHADECODE_GIT_COMMIT`: application commit associated with the backup.

Run:

```sh
bash scripts/backup/export-supabase-postgres-encrypted.sh
```

The script:
1. Uses a private temporary directory and restrictive file permissions.
2. Exports roles, schema and data as separate SQL files.
3. Excludes the Supabase-managed Storage vector tables identified in the current CLI backup guide.
4. Refuses to continue if any export is empty.
5. Writes a manifest that labels the archive as a partial export.
6. Packages and encrypts the archive with age.
7. Writes a SHA-256 checksum for the encrypted archive.
8. Removes plaintext temporary files on exit.

The output directory is local to the machine. It is not yet an off-provider backup until the encrypted archive is copied to a separate storage provider or offline medium and verified there.

## One-time encrypted export through GitHub Actions

The repository includes a manual workflow named **Encrypted database export (manual)**. It creates an encrypted archive and a checksum, then uploads only those encrypted files as a short-lived GitHub Actions artifact for verification and transfer. Artifact retention is seven days. This is a temporary transfer mechanism, not an independent long-term backup destination.

Before running it, add these repository Actions secrets:
- `SUPABASE_DB_URL`: the Student project's database connection string from Supabase Dashboard > Connect. Do not reset the database password just for this workflow.
- `BACKUP_AGE_RECIPIENT`: the public age recipient generated from a key pair. The private age key must stay offline or in a dedicated secret manager and must never be added to GitHub.

Generate an age key pair on a trusted machine with `age-keygen`, keep the private key safe, and obtain the public recipient with `age-keygen -y <private-key-file>`. Add only the public recipient to GitHub Actions secrets.

Then open GitHub Actions, select **Encrypted database export (manual)**, and run it on the migration branch. The script fails closed if the exported data lacks the `auth.users` or `auth.identities` COPY blocks.

After the workflow succeeds:
1. Download the GitHub Actions artifact ZIP. The ZIP is only a wrapper containing the encrypted `.tar.gz.age` file and its `.sha256` checksum.
2. Extract the ZIP on a trusted machine. Verify the encrypted archive before decrypting:
   ```sh
   sha256sum --check shadecode-student-YYYYMMDDTHHMMSSZ.tar.gz.age.sha256
   ```
3. Decrypt only on that trusted machine with the private age key:
   ```sh
   umask 077
   age --decrypt --identity /secure/path/age-private-key.txt \
     --output /secure/restore-test/backup.tar.gz \
     shadecode-student-YYYYMMDDTHHMMSSZ.tar.gz.age
   tar -tzf /secure/restore-test/backup.tar.gz
   ```
4. Confirm the Auth table row counts against the source baseline and inspect the SQL for required tables. Keep decrypted SQL and the private key off GitHub and shared folders.
5. Complete an isolated restore test before treating the export as migration-ready.
6. Copy the encrypted archive to a separate private backup destination and keep an offline copy. The Actions artifact expires after seven days and is not durable storage.

Do not leave the only copy in GitHub Actions artifacts. Do not upload decrypted SQL or the private age key to GitHub.

## Verify the encrypted archive

Verify the checksum:

```sh
cd "$HOME/shadecode-backups"
sha256sum --check shadecode-student-YYYYMMDDTHHMMSSZ.tar.gz.age.sha256
```

Decrypt only into a protected temporary directory on a trusted machine:

```sh
umask 077
mkdir -p /secure/restore-test
age --decrypt --identity /secure/path/age-private-key.txt \
  --output /secure/restore-test/backup.tar.gz \
  shadecode-student-YYYYMMDDTHHMMSSZ.tar.gz.age
tar -tzf /secure/restore-test/backup.tar.gz
```

Do not extract production data onto a shared or public machine. Delete temporary plaintext after verification.

## Restore test policy

Never restore over the live production database during a routine test.

The successful 2026-12-11 application-data dump emitted circular foreign-key warnings for `curriculum_knowledge` and `platform_groups`. Treat these as explicit restore-test checks: confirm the chosen restore method handles the dependency cycles (for example, by using the compatible documented trigger/constraint strategy), then verify row counts and relationships. Do not assume a plain data-only import will succeed unchanged.

Restore into a separate, isolated PostgreSQL/Supabase instance using the official platform-to-self-host guide:
https://supabase.com/docs/guides/self-hosting/restore-from-platform

The archive contains six files: `roles.sql`, `schema.sql`, `auth-schema.sql`, `data.sql`, `auth-data.sql` and `manifest.json`. Restore application objects using the official platform-to-self-host procedure, then restore `auth-data.sql` only after confirming the destination Auth schema is version-compatible. `auth-schema.sql` contains the Auth schema DDL snapshot and `auth-data.sql` contains its data. Both must be restored only against a compatible isolated Supabase Auth version. Storage object bytes and platform configuration require separate procedures. Check Storage metadata coverage and managed-schema compatibility in the isolated restore.

The current Supabase CLI reference says `--db-url` is deprecated in CLI v3 and removed in v4; the script therefore uses `--remote=<connection-string>`, which accepts a database URL. See [Supabase CLI db dump reference](https://supabase.com/docs/reference/cli/global-flags).

**Auth export verification is a hard gate.** The updated workflow creates `auth-schema.sql` and `auth-data.sql` separately, checks the `auth.users` and `auth.identities` definitions, then verifies COPY blocks and row counts. The successful 2026-12-11 archive predates this change and does not contain Auth DDL. A fresh v3 archive is required. Restore both Auth files only into an isolated compatible Supabase stack, not the live source, and verify user IDs, identities, sessions, refresh tokens, MFA records, constraints and Auth service compatibility. Never improvise by dumping all managed schemas with raw `pg_dump`.

The destination must have compatible Postgres and Supabase service versions and all required installed extensions. The restore guide documents version-mismatch cases, especially when the managed platform and self-hosted stack run different Postgres/Auth/Storage versions.

A restore is successful only after:
- Auth schema and identity records from `auth-data.sql` are verified in the exported files and restored test instance.
- Schema and migration versions are reconciled.
- Expected table, function, trigger, policy and extension inventories match.
- Auth identities and stable user IDs are verified.
- RLS and grants are verified.
- Critical domain invariants and aggregate counts pass.
- Storage objects are copied and verified separately.
- Login, paper retrieval, Learn, Cortex, Verify, Exam Sim and background jobs pass integration tests.

## Storage backup is separate

The Student project has a private `past-papers` bucket containing 58 objects (approximately 40.46 MB at the 2026-12-11 audit). Supabase's database dump does not contain those object bytes.

Supabase documents S3-protocol transfer with `rclone`:
https://supabase.com/docs/guides/self-hosting/copy-from-platform-s3

Before copying:
- Select and approve a destination provider and understand its recurring cost/egress. No destination bucket or account is currently configured.
- Use Supabase **Storage > S3 Configuration** to enable the S3 protocol and generate a dedicated source access-key pair. The secret is shown once; store it in a local secret manager or protected environment, never in GitHub source files.
- Configure the destination Supabase Storage S3 endpoint and credentials. Create all four buckets first, preserving their exact names and private status. The populated source bucket is `past-papers`; the other three currently have zero objects.
- Use `rclone` S3-to-S3 copy. Do not copy files directly into a self-hosted Storage volume: Supabase warns that bypasses Storage's metadata handling.
- Do not use `sync`, `purge`, `delete` or other destructive flags for the initial transfer.
- Compare per-bucket object counts and total bytes, then perform per-object checksum verification where supported. S3 ETags are not always content MD5 hashes, especially for multipart uploads, so do not treat ETag equality alone as proof.
- Test authenticated downloads through the destination Storage API and the application, including several past-paper files and access-denial checks for unauthenticated users.
- Revoke the temporary source S3 access key after verification if it is no longer needed.

Example rclone remotes (store credentials in a protected rclone config file, not in this document):

```ini
[source]
type = s3
provider = Other
access_key_id = <source-access-key>
secret_access_key = <source-secret-key>
endpoint = https://zczdtffwzkctkxwmvalb.supabase.co/storage/v1/s3
region = eu-west-1

[destination]
type = s3
provider = Other
access_key_id = <destination-access-key>
secret_access_key = <destination-secret-key>
endpoint = <destination-s3-endpoint>
region = <destination-region>
```

After the destination bucket exists, copy without deletion:

```sh
rclone copy source:past-papers destination:past-papers --progress
rclone size source:past-papers
rclone size destination:past-papers
rclone check source:past-papers destination:past-papers --one-way
```

The example is a transfer recipe, not an executed backup. Do not create credentials or run a copy until a destination is selected and approved.

The existing `shadecode-backups` bucket is a per-user encrypted local-first sync relay. It is not the platform database backup destination and must not be confused with this export.

## Scheduling

Do not enable automated backups until:
- A second storage destination is selected.
- Its credentials and encryption key are safely configured.
- Retention and rotation rules are approved.
- A restore test has passed.
- Monitoring alerts on missed backups are configured.

A backup job that only writes to the same server or provider as the primary database is not an independent disaster-recovery copy.


## Candidate off-provider destination

Cloudflare R2 Standard is the current first candidate for the encrypted archive and object-copy destination. Its published monthly free allowance is 10 GB-month storage, 1 million Class A operations and 10 million Class B operations; R2 egress is free. Storage and operation usage above the included amounts is billed. The free allowance does not apply to Infrequent Access.

Official pricing: https://developers.cloudflare.com/r2/pricing/

Before enabling uploads, measure the encrypted database archive size, object-store total and planned retention. Keep the bucket private and encrypt database exports with age before upload. Use scoped credentials and usage alerts. R2 is a separate backup destination, not a second database and not a guarantee against Cloudflare account/provider outage. Keep another offline copy of critical archives.

No R2 account, bucket, credentials or scheduled upload has been configured.
