create extension if not exists pgcrypto;
create extension if not exists dblink;

do $$
begin
  if not exists (select 1 from pg_roles where rolname='anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname='service_role') then create role service_role nologin; end if;
end $$;

create table public.exam_submission_ledger (
  user_id uuid not null,
  attempt_id text not null,
  payload_hash text not null,
  lease_token uuid not null,
  status text not null default 'processing',
  result jsonb,
  completed_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key(user_id,attempt_id)
);

create table public.exam_completion_outbox (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  attempt_id text not null,
  payload jsonb not null,
  status text not null default 'pending',
  next_attempt_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  attempts integer not null default 0,
  claim_token uuid,
  last_error text,
  completed_at timestamptz,
  constraint exam_completion_outbox_status_check check(status in ('pending','processing','completed'))
);
create unique index exam_completion_outbox_user_attempt_key on public.exam_completion_outbox(user_id,attempt_id);
create index exam_completion_outbox_pending_idx on public.exam_completion_outbox(next_attempt_at,created_at) where status in ('pending','processing');

create table public.cortex_events (
  id uuid primary key,
  user_id uuid not null,
  type text not null,
  source text not null,
  data jsonb not null,
  created_at timestamptz not null default now()
);
create table public.app_notifications (
  id bigint generated always as identity primary key,
  user_id uuid not null,
  type text not null,
  priority text not null,
  title text not null,
  body text not null,
  href text not null,
  dedupe_key text unique,
  metadata jsonb not null default '{}'::jsonb
);
create table public.test_side_effects (
  kind text primary key,
  calls integer not null default 0
);
create table public.test_controls (
  id boolean primary key default true,
  delay_seconds numeric not null default 0
);
insert into public.test_controls(id,delay_seconds) values(true,0);

create or replace function public.record_exam_score(uuid,jsonb)
returns jsonb language plpgsql as $$
begin
  update public.test_controls set delay_seconds=delay_seconds where id=true;
  if (select delay_seconds from public.test_controls where id=true)>0 then
    perform pg_sleep((select delay_seconds::double precision from public.test_controls where id=true));
  end if;
  insert into public.test_side_effects(kind,calls) values('score',1)
  on conflict(kind) do update set calls=public.test_side_effects.calls+1;
  return '{}'::jsonb;
end $$;

create or replace function public.project_exam_topic_mastery(uuid,text,text,text,numeric,timestamptz,text,text)
returns void language plpgsql as $$
begin
  insert into public.test_side_effects(kind,calls) values('mastery',1)
  on conflict(kind) do update set calls=public.test_side_effects.calls+1;
end $$;
create or replace function public.record_exam_completion_analytics(uuid,uuid,text,text,numeric,integer,jsonb)
returns void language plpgsql as $$
begin
  insert into public.test_side_effects(kind,calls) values('analytics',1)
  on conflict(kind) do update set calls=public.test_side_effects.calls+1;
end $$;
create or replace function public.invalidate_recommendation_cache(uuid,uuid)
returns void language plpgsql as $$
begin
  insert into public.test_side_effects(kind,calls) values('recommendations',1)
  on conflict(kind) do update set calls=public.test_side_effects.calls+1;
end $$;
