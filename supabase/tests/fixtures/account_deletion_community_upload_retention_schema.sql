do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
end
$$;

create schema if not exists auth;
create table auth.users (id uuid primary key);

create table public.syllabi (id text primary key);
create table public.past_papers (id uuid primary key);

create table public.community_uploads (
  id uuid primary key,
  contributor_id uuid not null references auth.users(id) on delete cascade,
  upload_type text not null,
  syllabus_id text not null references public.syllabi(id) on delete cascade,
  level text not null,
  session text not null,
  year int not null,
  paper_number int not null,
  variant int not null,
  kind text not null,
  file_path text not null,
  file_size_bytes int,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  moderator_id uuid references auth.users(id) on delete set null,
  moderator_notes text,
  xp_awarded boolean not null default false,
  resulting_paper_id uuid references public.past_papers(id) on delete set null,
  created_at timestamptz not null default now(),
  reviewed_at timestamptz
);
