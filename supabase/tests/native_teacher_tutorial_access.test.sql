-- Contract test for native learner access to published teacher tutorials.
do $$
declare
  v_policy pg_policies%rowtype;
begin
  if not exists (
    select 1 from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relname = 'teacher_tutorials'
      and c.relrowsecurity
  ) then
    raise exception 'teacher_tutorials must keep row-level security enabled';
  end if;

  if not has_table_privilege('authenticated', 'public.teacher_tutorials', 'SELECT') then
    raise exception 'authenticated role needs table SELECT privilege for native reads';
  end if;

  select * into v_policy
  from pg_policies
  where schemaname = 'public'
    and tablename = 'teacher_tutorials'
    and policyname = 'authorized users read teacher tutorials';

  if not found then
    raise exception 'subject-scoped learner read policy is missing';
  end if;

  if v_policy.cmd <> 'SELECT'
     or not ('authenticated' = any(v_policy.roles::text[]))
     or position('published' in v_policy.qual) = 0
     or position('profiles' in v_policy.qual) = 0
     or position('subjects' in v_policy.qual) = 0 then
    raise exception 'learner read policy must be authenticated, published-only and profile-subject scoped';
  end if;

  if (
    select count(*) from pg_policies
    where schemaname = 'public'
      and tablename = 'teacher_tutorials'
      and cmd = 'SELECT'
      and 'authenticated' = any(roles::text[])
  ) <> 1 then
    raise exception 'authenticated tutorial reads should use one consolidated SELECT policy';
  end if;

  if exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'teacher_tutorials'
      and policyname like 'authorized users read teacher tutorials'
      and cmd in ('INSERT', 'UPDATE', 'DELETE', 'ALL')
  ) then
    raise exception 'learner tutorial policies must not grant writes';
  end if;
end;
$$;
