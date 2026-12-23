do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
end
$$;

create schema if not exists auth;
create table auth.users (id uuid primary key);

create table public.exam_question_topic_proposals (
  id uuid primary key,
  question_id uuid not null,
  proposed_topic_id text not null,
  evidence text not null,
  source text not null,
  status text not null default 'pending',
  reviewer_id uuid references auth.users(id) on delete no action,
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);
