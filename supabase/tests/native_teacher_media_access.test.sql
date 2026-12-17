-- Contract test for subject-scoped learner access to private teacher media.
do $$
declare
  v_policy pg_policies%rowtype;
  v_bucket_public boolean;
  v_rls boolean;
begin
  select public into v_bucket_public
  from storage.buckets
  where id = 'teacher-media';

  if not found or v_bucket_public is distinct from false then
    raise exception 'teacher-media must exist and remain private';
  end if;

  select c.relrowsecurity into v_rls
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'storage' and c.relname = 'objects';

  if v_rls is distinct from true then
    raise exception 'storage.objects must keep RLS enabled';
  end if;

  select * into v_policy
  from pg_policies
  where schemaname = 'storage'
    and tablename = 'objects'
    and policyname = 'authorized users read teacher media';

  if not found then
    raise exception 'subject-scoped teacher media read policy is missing';
  end if;

  if v_policy.cmd <> 'SELECT'
     or not ('authenticated' = any(v_policy.roles::text[]))
     or position('published' in v_policy.qual) = 0
     or position('profiles' in v_policy.qual) = 0
     or position('subjects' in v_policy.qual) = 0
     or position('author_id' in v_policy.qual) = 0
     or position('teacher_tutorials' in v_policy.qual) = 0 then
    raise exception 'media learner reads must be authenticated, published-only, author-path and subject scoped';
  end if;

  if exists (
    select 1 from pg_policies
    where schemaname = 'storage'
      and tablename = 'objects'
      and policyname = 'authorized users read teacher media'
      and cmd in ('INSERT', 'UPDATE', 'DELETE', 'ALL')
  ) then
    raise exception 'teacher media learner read policy must not grant writes';
  end if;

  if (
    select count(*) from pg_policies
    where schemaname = 'storage'
      and tablename = 'objects'
      and policyname = 'authorized users read teacher media'
  ) <> 1 then
    raise exception 'expected exactly one consolidated teacher media read policy';
  end if;
end;
$$;
