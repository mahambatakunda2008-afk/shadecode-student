do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
end
$$;

create schema if not exists auth;
create table auth.users (id uuid primary key);

create table public.exam_results (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete no action,
  subject text,
  topic text,
  difficulty text,
  score integer,
  total_questions integer,
  correct_answers integer,
  weak_areas text[],
  time_taken integer,
  created_at timestamptz default now(),
  attempt_id text
);

create table public.feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete no action,
  type text,
  message text,
  created_at timestamptz default now()
);
