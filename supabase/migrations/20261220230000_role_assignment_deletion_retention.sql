-- Preserve role assignment history when the assigning account departs.
-- A departing user loses only their own grants (the user_id FK handles that);
-- grants they assigned to other users remain intact with neutral attribution.

alter table public.user_roles
  add column if not exists assigned_by_label text not null default 'ShadeCode administrator',
  add column if not exists assigned_by_departed_at timestamptz;

create or replace function public.neutralize_user_role_assigner_on_departure()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  update public.user_roles
     set assigned_by = null,
         assigned_by_label = 'Former administrator',
         assigned_by_departed_at = coalesce(assigned_by_departed_at, now())
   where assigned_by = old.id;
  return old;
end;
$$;

revoke all on function public.neutralize_user_role_assigner_on_departure()
  from public, anon, authenticated;

drop trigger if exists auth_user_role_assigner_departure on auth.users;
create trigger auth_user_role_assigner_departure
before delete on auth.users
for each row execute function public.neutralize_user_role_assigner_on_departure();

comment on column public.user_roles.assigned_by_label is
  'Neutral attribution retained when the administrator who assigned this role departs.';
comment on column public.user_roles.assigned_by_departed_at is
  'Timestamp when the original role assigner account was deleted.';
