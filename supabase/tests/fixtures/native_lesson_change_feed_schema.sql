-- Minimal isolated PostgreSQL schema for native_lesson_change_feed.test.sql.
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;

create schema auth;
create table auth.users (
  id uuid primary key,
  aud text,
  role text,
  email text unique,
  encrypted_password text,
  email_confirmed_at timestamptz,
  created_at timestamptz,
  updated_at timestamptz
);
create or replace function auth.uid()
returns uuid
language sql
stable
as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
$$;
grant usage on schema auth to authenticated;
grant execute on function auth.uid() to authenticated, service_role;
grant usage on schema public to service_role;

create table public.subjects (
  id uuid primary key,
  user_id uuid references auth.users(id) on delete cascade,
  name text not null
);

create table public.learn_lessons (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  subject_id uuid not null references public.subjects(id) on delete cascade,
  topic text,
  title text not null,
  description text not null default '',
  difficulty text not null default 'easy',
  progress integer not null default 0,
  blocks jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.learn_lessons enable row level security;
create policy learn_lessons_owner_select on public.learn_lessons
  for select to authenticated using (auth.uid() = user_id);
create policy learn_lessons_owner_insert on public.learn_lessons
  for insert to authenticated with check (auth.uid() = user_id);
create policy learn_lessons_owner_update on public.learn_lessons
  for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy learn_lessons_owner_delete on public.learn_lessons
  for delete to authenticated using (auth.uid() = user_id);

grant select, insert, update, delete on public.learn_lessons to authenticated;
grant select on public.subjects to authenticated, service_role;
grant select, insert, update, delete on public.learn_lessons to service_role;
