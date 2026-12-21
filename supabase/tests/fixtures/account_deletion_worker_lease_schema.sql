create extension if not exists pgcrypto;
do $$ begin
  if not exists(select 1 from pg_roles where rolname='anon') then create role anon nologin; end if;
  if not exists(select 1 from pg_roles where rolname='authenticated') then create role authenticated nologin; end if;
  if not exists(select 1 from pg_roles where rolname='service_role') then create role service_role nologin; end if;
end $$;
create schema if not exists auth;
create or replace function auth.uid() returns uuid language sql stable as $$
  select nullif(nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'sub','')::uuid
$$;
create or replace function auth.role() returns text language sql stable as $$
  select current_setting('request.jwt.claims',true)::jsonb->>'role'
$$;
create or replace function auth.jwt() returns jsonb language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb
$$;
create table public.account_deletion_requests (
  request_id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  status text not null default 'requested'
    check(status in ('requested','processing','manual_review','completed','cancelled')),
  requested_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz,
  claim_token uuid,
  lease_expires_at timestamptz,
  attempts integer not null default 0,
  review_reason text
);
create unique index account_deletion_requests_one_active_per_user
  on public.account_deletion_requests(user_id)
  where status in ('requested','processing','manual_review');

create table public.account_deletion_lifecycle (
  user_id uuid primary key,
  state text not null check(state='frozen'),
  frozen_at timestamptz not null default now(),
  request_id uuid,
  reason text not null default 'account_deletion'
);
