do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
end
$$;

create schema if not exists auth;
create table auth.users (id uuid primary key);

create table public.ai_usage_logs (
  id uuid primary key,
  user_id uuid references auth.users(id) on delete set null,
  session_id text,
  request_metadata jsonb,
  response_metadata jsonb
);

create table public.traction_events (
  id uuid primary key,
  user_id uuid references auth.users(id) on delete set null,
  anonymous_id text,
  session_id text,
  properties jsonb not null default '{}'::jsonb
);

-- Deliberately no Auth FK: production uses a plain text UUID here.
create table public.exam_logs (
  id uuid primary key,
  user_id text not null,
  prompt text not null,
  exam_text text not null
);
