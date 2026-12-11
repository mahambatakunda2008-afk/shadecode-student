#!/usr/bin/env bash
set -Eeuo pipefail
umask 077

# Export a managed Supabase Postgres database into one encrypted archive.
# This script does not modify the source database and never stores plaintext
# dumps outside a private temporary directory.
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

for command in supabase age tar gzip sha256sum node; do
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

printf 'Exporting Supabase data...\n'
supabase db dump --remote="$SUPABASE_DB_URL" --use-copy --data-only \
  -x "storage.buckets_vectors" -x "storage.vector_indexes" \
  -f "$work_dir/data.sql"

# Auth identity continuity is mandatory for this application migration. The
# platform-to-self-host guide says Auth rows are included in the data dump, but
# fail closed if either required COPY block is absent from this actual export.
for table in auth.users auth.identities; do
  if ! grep -Eq "^COPY ${table//./\\.} \\(" "$work_dir/data.sql"; then
    printf 'Required Auth data is missing from export: %s\\n' "$table" >&2
    exit 1
  fi
done

for file in schema.sql data.sql; do
  test -s "$work_dir/$file" || {
    printf 'Backup export is empty: %s\n' "$file" >&2
    exit 1
  }
done

# Supabase filters reserved platform roles from role-only dumps. If no custom
# Postgres roles exist, an empty roles export is expected and must remain valid.
if [ ! -s "$work_dir/roles.sql" ]; then
  printf '%s\n' '-- No user-defined Postgres roles were present in this export.' > "$work_dir/roles.sql"
fi

export BACKUP_TIMESTAMP="$timestamp"
export BACKUP_PROJECT_REF="$SHADECODE_PROJECT_REF"
export BACKUP_GIT_COMMIT="${SHADECODE_GIT_COMMIT:-unknown}"
node --input-type=module - "$work_dir/manifest.json" <<'NODE'
import { writeFileSync } from "node:fs";
const manifest = {
  format: "shadecode-postgres-export-v1",
  created_at_utc: process.env.BACKUP_TIMESTAMP,
  project_ref: process.env.BACKUP_PROJECT_REF,
  application_commit: process.env.BACKUP_GIT_COMMIT,
  components: ["roles.sql", "schema.sql", "data.sql"],
  encryption: "age",
  note: "Partial application-database export only, not a complete Supabase platform backup. The schema dump excludes Supabase-managed schemas; the data-only dump may include Auth records such as auth.users and auth.identities, which must be verified in the actual export and isolated restore. Storage object bytes, platform Auth provider settings, API/JWT secrets, signing keys, SMTP configuration, webhooks and scheduled jobs require separate transfer or configuration."
};
writeFileSync(process.argv[2], JSON.stringify(manifest, null, 2) + "\n", { mode: 0o600 });
NODE

tar -czf "$archive" -C "$work_dir" roles.sql schema.sql data.sql manifest.json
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
printf 'Checksum created: %s.sha256\n' "$output"
printf 'Plaintext temporary export removed on exit.\n'
