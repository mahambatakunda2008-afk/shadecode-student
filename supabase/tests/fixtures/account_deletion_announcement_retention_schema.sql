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
create table auth.users (id uuid primary key);

create table public.school_announcements (
  id uuid primary key,
  institution_id uuid not null,
  group_id uuid,
  author_id uuid not null references auth.users(id) on delete restrict,
  title text not null,
  body text not null,
  priority text not null default 'normal',
  published_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create table public.school_announcement_recipients (
  announcement_id uuid not null references public.school_announcements(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  delivered_at timestamptz not null default now(),
  read_at timestamptz,
  primary key (announcement_id,user_id)
);
