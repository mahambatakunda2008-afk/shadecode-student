create extension if not exists dblink;

do $$
begin
  if not exists (select 1 from pg_roles where rolname='anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname='service_role') then create role service_role nologin; end if;
end $$;

create schema if not exists auth;
create or replace function auth.uid()
returns uuid language sql stable
as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;

create table public.account_deletion_lifecycle (
  user_id uuid primary key,
  state text not null check(state='frozen'),
  frozen_at timestamptz not null default now()
);
create table public.sync_revisions (
  user_id uuid not null,
  store text not null,
  record_id text not null,
  version bigint not null default 0,
  device_id text not null,
  client_version bigint not null default 0,
  updated_at timestamptz not null default now(),
  primary key(user_id,store,record_id)
);
create table public.tasks (
  id uuid primary key,
  user_id uuid not null,
  subject_id uuid,
  title text not null,
  completed boolean not null default false
);
create table public.subjects (
  id uuid primary key,
  user_id uuid not null,
  name text not null
);
create table public.learn_lessons (
  id uuid primary key,
  user_id uuid not null,
  subject_id uuid not null,
  topic text,
  title text not null,
  description text not null default '',
  difficulty text not null default 'medium',
  progress integer not null default 0,
  blocks jsonb,
  updated_at timestamptz not null default now()
);

create or replace function public.freeze_account_for_deletion(p_user_id uuid)
returns boolean
language plpgsql security definer set search_path=pg_catalog,public
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text,928374));
  insert into public.account_deletion_lifecycle(user_id,state)
  values(p_user_id,'frozen') on conflict(user_id) do nothing;
  return true;
end $$;

create table public.test_sync_delay(id boolean primary key default true, enabled boolean not null default false);
insert into public.test_sync_delay(id,enabled) values(true,false);
create or replace function public.test_delay_sync_insert()
returns trigger language plpgsql as $$
begin
  if current_setting('test.sync_delay',true)='on' then perform pg_sleep(1.5); end if;
  return new;
end $$;
create trigger test_delay_sync_insert before insert on public.tasks
for each row execute function public.test_delay_sync_insert();
