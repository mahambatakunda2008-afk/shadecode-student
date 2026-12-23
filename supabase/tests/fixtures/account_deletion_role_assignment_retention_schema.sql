do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
end
$$;

create schema if not exists auth;
create table auth.users (id uuid primary key);

create table public.user_roles (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  role_id uuid not null,
  assigned_by uuid references auth.users(id) on delete no action,
  unique(user_id, role_id)
);
