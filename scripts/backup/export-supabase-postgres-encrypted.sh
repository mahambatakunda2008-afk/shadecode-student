#!/usr/bin/env bash
set -Eeuo pipefail
umask 077

# Export a managed Supabase Postgres database into one encrypted archive.
# This script is read-only against the source database and keeps plaintext
# exports in a private temporary directory that is removed on exit.
#
# Required:
#   SUPABASE_DB_URL          Session/direct database connection string
#   BACKUP_AGE_RECIPIENT     age public recipient (not the private key)
#   SHADECODE_PROJECT_REF    Supabase project ref, used only in the manifest
#
# Optional:
#   SHADECODE_BACKUP_DIR     Output directory (default: $HOME/shadecode-backups)
#   SHADECODE_GIT_COMMIT     Source application commit, if known

: "${SUPABASE_DB_URL:?SUPABASE_DB_URL is required}"
: "${BACKUP_AGE_RECIPIENT:?BACKUP_AGE_RECIPIENT is required}"
: "${SHADECODE_PROJECT_REF:?SHADECODE_PROJECT_REF is required}"

for command in supabase age tar gzip sha256sum node docker; do
  command -v "$command" >/dev/null 2>&1 || {
    printf 'Required command not found: %s\n' "$command" >&2
    exit 1
  }
done

backup_dir="${SHADECODE_BACKUP_DIR:-$HOME/shadecode-backups}"
mkdir -p "$backup_dir"
chmod 700 "$backup_dir"

timestamp="$(date -u +%Y%m%dT%H%M%SZ)"
work_dir="$(mktemp -d "${TMPDIR:-/tmp}/shadecode-db-backup.XXXXXX")"
archive="$work_dir/shadecode-student-$timestamp.tar.gz"
output="$backup_dir/shadecode-student-$timestamp.tar.gz.age"
encrypted_tmp="$backup_dir/.shadecode-student-$timestamp.tar.gz.age.tmp"

cleanup() {
  rm -rf "$work_dir"
  rm -f "$encrypted_tmp"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

printf 'Exporting Supabase roles...\n'
supabase db dump --remote="$SUPABASE_DB_URL" --role-only -f "$work_dir/roles.sql"

printf 'Exporting Supabase schema...\n'
supabase db dump --remote="$SUPABASE_DB_URL" -f "$work_dir/schema.sql"

printf 'Exporting application data...\n'
supabase db dump --remote="$SUPABASE_DB_URL" --use-copy --data-only \
  -x "storage.buckets_vectors" -x "storage.vector_indexes" \
  -f "$work_dir/data.sql"

# The Supabase CLI deliberately filters managed schemas, including auth.
# Export only the Auth schema DDL and Auth data separately with a version-
# matched PostgreSQL 17 client. Both commands are narrowly scoped to auth and
# exclude schema_migrations so the destination Auth service retains its own
# migration history. Never run a whole-database raw pg_dump against the
# managed project. The DDL is a versioned snapshot and must only be restored
# into a compatible isolated Supabase Auth schema.
printf 'Exporting Supabase Auth schema...\n'
docker run --rm --network host \
  --env SUPABASE_DB_URL \
  postgres:17-bookworm \
  sh -ceu 'exec pg_dump --dbname="$SUPABASE_DB_URL" --schema-only --schema=auth --exclude-table=auth.schema_migrations --no-owner --no-privileges --no-comments' \
  > "$work_dir/auth-schema.sql"

printf 'Exporting Supabase Auth data separately...\n'
docker run --rm --network host \
  --env SUPABASE_DB_URL \
  postgres:17-bookworm \
  sh -ceu 'exec pg_dump --dbname="$SUPABASE_DB_URL" --data-only --schema=auth --exclude-table=auth.schema_migrations --no-owner --no-privileges --no-comments' \
  > "$work_dir/auth-data.sql"

# Fail closed unless the Auth schema export contains the identity-critical
# table definitions. The separate data export is checked below for COPY rows.
for table in users identities; do
  if ! grep -Eiq "CREATE TABLE( IF NOT EXISTS)? \"?auth\"?\.\"?$table\"?[[:space:]]*\(" "$work_dir/auth-schema.sql"; then
    printf 'Required Auth table definition is missing: auth.%s\n' "$table" >&2
    exit 1
  fi
done

# Fail closed unless the actual Auth export contains both identity-critical
# tables. Count the COPY rows so the manifest records what was exported.
copy_row_count() {
  local table="$1"
  awk -v prefix="COPY $table (" '
    index($0, prefix) == 1 { copying = 1; next }
    copying && $0 == "\\." { copying = 0; next }
    copying { count++ }
    END { print count + 0 }
  ' "$work_dir/auth-data.sql"
}

for table in auth.users auth.identities; do
  if ! grep -Eq "^COPY ${table//./\\.} \(" "$work_dir/auth-data.sql"; then
    printf 'Required Auth data is missing from separate export: %s\n' "$table" >&2
    exit 1
  fi
done

auth_users_count="$(copy_row_count auth.users)"
auth_identities_count="$(copy_row_count auth.identities)"
if [ "$auth_users_count" -lt 1 ] || [ "$auth_identities_count" -lt 1 ]; then
  printf 'Auth export contains no user or identity rows (users=%s, identities=%s).\n' \
    "$auth_users_count" "$auth_identities_count" >&2
  exit 1
fi

for file in schema.sql auth-schema.sql data.sql auth-data.sql; do
  test -s "$work_dir/$file" || {
    printf 'Backup export is empty: %s\n' "$file" >&2
    exit 1
  }
done

# Supabase filters reserved platform roles from role-only dumps. If no custom
# Postgres roles exist, an empty roles export is expected and remains valid.
if [ ! -s "$work_dir/roles.sql" ]; then
  printf '%s\n' '-- No user-defined Postgres roles were present in this export.' > "$work_dir/roles.sql"
fi

export BACKUP_TIMESTAMP="$timestamp"
export BACKUP_PROJECT_REF="$SHADECODE_PROJECT_REF"
export BACKUP_GIT_COMMIT="${SHADECODE_GIT_COMMIT:-unknown}"
export BACKUP_AUTH_USERS_COUNT="$auth_users_count"
export BACKUP_AUTH_IDENTITIES_COUNT="$auth_identities_count"
node --input-type=module - "$work_dir/manifest.json" <<'NODE'
import { writeFileSync } from "node:fs";
const manifest = {
  format: "shadecode-postgres-export-v3",
  created_at_utc: process.env.BACKUP_TIMESTAMP,
  project_ref: process.env.BACKUP_PROJECT_REF,
  application_commit: process.env.BACKUP_GIT_COMMIT,
  auth_rows_exported: {
    users: Number(process.env.BACKUP_AUTH_USERS_COUNT),
    identities: Number(process.env.BACKUP_AUTH_IDENTITIES_COUNT)
  },
  components: ["roles.sql", "schema.sql", "auth-schema.sql", "data.sql", "auth-data.sql"],
  encryption: "age",
  note: "Database export, not a complete Supabase platform backup. Supabase-managed Auth schema DDL and data are exported separately with PostgreSQL 17 pg_dump; auth.schema_migrations is excluded so the target Auth service retains its own migration history. The Auth schema snapshot must be restored only into a compatible isolated Supabase Auth version. Storage object bytes, Auth provider settings, API/JWT secrets, signing keys, SMTP configuration, Edge Functions, webhooks and scheduled jobs require separate transfer or configuration. An isolated restore test is still required before treating this archive as a proven recovery point."
};
writeFileSync(process.argv[2], JSON.stringify(manifest, null, 2) + "\n", { mode: 0o600 });
NODE

tar -czf "$archive" -C "$work_dir" roles.sql schema.sql auth-schema.sql data.sql auth-data.sql manifest.json
age -r "$BACKUP_AGE_RECIPIENT" -o "$encrypted_tmp" "$archive"
chmod 600 "$encrypted_tmp"
mv -- "$encrypted_tmp" "$output"
chmod 600 "$output"
(
  cd "$backup_dir"
  sha256sum "$(basename "$output")" > "$(basename "$output").sha256"
)
chmod 600 "$output.sha256"

printf 'Encrypted database export created: %s\n' "$output"
printf 'Auth rows included: users=%s, identities=%s\n' "$auth_users_count" "$auth_identities_count"
printf 'Checksum created: %s.sha256\n' "$output"
printf 'Plaintext temporary export removed on exit.\n'
