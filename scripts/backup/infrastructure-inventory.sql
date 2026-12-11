-- Read-only infrastructure inventory for a Shadecode Supabase project.
-- Run in the SQL editor or with a read-only database connection.
-- Does not read application row contents or modify any database state.

with
public_tables as (
  select jsonb_agg(
    jsonb_build_object(
      'schema', n.nspname,
      'table', c.relname,
      'rls_enabled', c.relrowsecurity,
      'force_rls', c.relforcerowsecurity
    ) order by n.nspname, c.relname
  ) as value
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public'
    and c.relkind in ('r', 'p')
),
policies as (
  select jsonb_agg(
    jsonb_build_object(
      'schema', schemaname,
      'table', tablename,
      'name', policyname,
      'permissive', permissive,
      'roles', roles,
      'command', cmd,
      'using', qual,
      'with_check', with_check
    ) order by schemaname, tablename, policyname
  ) as value
  from pg_policies
  where schemaname = 'public'
),
functions as (
  select jsonb_agg(
    jsonb_build_object(
      'schema', n.nspname,
      'name', p.proname,
      'identity_arguments', pg_get_function_identity_arguments(p.oid),
      'kind', p.prokind,
      'language', l.lanname,
      'security_definer', p.prosecdef,
      'configuration', p.proconfig
    ) order by n.nspname, p.proname, pg_get_function_identity_arguments(p.oid)
  ) as value
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  join pg_language l on l.oid = p.prolang
  where n.nspname = 'public'
),
triggers as (
  select jsonb_agg(
    jsonb_build_object(
      'schema', n.nspname,
      'table', c.relname,
      'name', t.tgname,
      'enabled', t.tgenabled,
      'definition', pg_get_triggerdef(t.oid, true)
    ) order by n.nspname, c.relname, t.tgname
  ) as value
  from pg_trigger t
  join pg_class c on c.oid = t.tgrelid
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public'
    and not t.tgisinternal
),
extensions as (
  select jsonb_agg(
    jsonb_build_object(
      'name', e.extname,
      'version', e.extversion,
      'schema', n.nspname
    ) order by e.extname
  ) as value
  from pg_extension e
  join pg_namespace n on n.oid = e.extnamespace
),
storage_buckets as (
  select jsonb_agg(
    jsonb_build_object(
      'id', b.id,
      'name', b.name,
      'public', b.public,
      'file_size_limit', b.file_size_limit,
      'allowed_mime_types', b.allowed_mime_types
    ) order by b.id
  ) as value
  from storage.buckets b
),
storage_objects as (
  select jsonb_agg(
    jsonb_build_object(
      'bucket_id', o.bucket_id,
      'object_count', o.object_count,
      'total_bytes', o.total_bytes
    ) order by o.bucket_id
  ) as value
  from (
    select
      bucket_id,
      count(*) as object_count,
      coalesce(sum(
        case
          when metadata->>'size' ~ '^[0-9]+$' then (metadata->>'size')::bigint
          else 0
        end
      ), 0) as total_bytes
    from storage.objects
    group by bucket_id
  ) o
)
select jsonb_pretty(jsonb_build_object(
  'generated_at_utc', now() at time zone 'utc',
  'database_name', current_database(),
  'postgres_version', current_setting('server_version'),
  'public_tables', coalesce((select value from public_tables), '[]'::jsonb),
  'public_policies', coalesce((select value from policies), '[]'::jsonb),
  'public_functions', coalesce((select value from functions), '[]'::jsonb),
  'public_triggers', coalesce((select value from triggers), '[]'::jsonb),
  'installed_extensions', coalesce((select value from extensions), '[]'::jsonb),
  'storage_buckets', coalesce((select value from storage_buckets), '[]'::jsonb),
  'storage_object_totals', coalesce((select value from storage_objects), '[]'::jsonb)
)) as shadecode_infrastructure_manifest;
