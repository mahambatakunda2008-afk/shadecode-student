-- Minimal disposable PostgreSQL fixture for the exam completion outbox contract.
-- This is test-only identity/auth scaffolding, not a production schema export.

create schema if not exists auth;

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'create role anon nologin';
  end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'create role authenticated nologin';
  end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'create role service_role nologin bypassrls';
  end if;
end
$$;

create table if not exists auth.users (
  id uuid primary key
);

create or replace function auth.uid()
returns uuid
language sql
stable
as $$
  select null::uuid;
$$;

grant usage on schema auth to authenticated, service_role;
grant execute on function auth.uid() to authenticated;
grant usage on schema public to service_role;

insert into auth.users(id)
values ('12ac76a5-a686-47af-bbce-9eb69ca5dc00'::uuid)
on conflict (id) do nothing;
