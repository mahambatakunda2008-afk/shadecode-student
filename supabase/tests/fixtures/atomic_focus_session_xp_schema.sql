do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then
    create role anon nologin;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    create role authenticated nologin;
  end if;
end
$$;

create schema if not exists auth;
create or replace function auth.uid()
returns uuid
language sql
stable
as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
$$;

create table public.profiles (
  id uuid primary key,
  xp integer not null default 0,
  level integer not null default 1
);

create table public.focus_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  client_session_id uuid,
  duration_minutes integer not null,
  duration_seconds integer,
  started_at timestamptz,
  completed_at timestamptz,
  xp_earned integer not null default 0,
  mode text not null
);

create unique index focus_sessions_user_client_session_uidx
  on public.focus_sessions(user_id, client_session_id);
