create extension if not exists pgcrypto;
do $$ begin
  if not exists(select 1 from pg_roles where rolname='anon') then create role anon nologin; end if;
  if not exists(select 1 from pg_roles where rolname='authenticated') then create role authenticated nologin; end if;
  if not exists(select 1 from pg_roles where rolname='service_role') then create role service_role nologin; end if;
end $$;
create schema if not exists auth;
create or replace function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'sub' is not null
    and (current_setting('request.jwt.claims',true)::jsonb->>'sub')::uuid
$$;
create or replace function auth.role() returns text language sql stable as $$
  select current_setting('request.jwt.claims',true)::jsonb->>'role'
$$;
create or replace function auth.jwt() returns jsonb language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb
$$;
create table public.account_deletion_lifecycle(
  user_id uuid primary key,
  state text not null check(state='frozen'),
  frozen_at timestamptz not null default now(),
  request_id uuid,
  reason text not null default 'account_deletion'
);
