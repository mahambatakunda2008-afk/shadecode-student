do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
end
$$;

create schema if not exists auth;
create table auth.users (id uuid primary key);

create table public.platform_institutions (id uuid primary key);
create table public.platform_groups (
  id uuid primary key,
  institution_id uuid not null references public.platform_institutions(id) on delete cascade
);
create table public.platform_institution_members (
  institution_id uuid not null references public.platform_institutions(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  membership_role text not null,
  status text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key(institution_id,user_id)
);
create table public.platform_group_members (
  group_id uuid not null references public.platform_groups(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  membership_role text not null,
  status text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key(group_id,user_id)
);
create table public.platform_user_relationships (
  id uuid primary key,
  subject_user_id uuid not null references auth.users(id) on delete cascade,
  related_user_id uuid not null references auth.users(id) on delete cascade,
  relationship_type text not null,
  status text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_by uuid references auth.users(id) on delete set null,
  approved_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(subject_user_id,related_user_id,relationship_type)
);
