-- Preserve school announcements when their author account is deleted.
-- Recipient snapshots are independent rows; deleting one recipient must only
-- remove that recipient's delivery record, never the shared announcement.

alter table public.school_announcements
  alter column author_id drop not null;

alter table public.school_announcements
  drop constraint if exists school_announcements_author_id_fkey;

alter table public.school_announcements
  add constraint school_announcements_author_id_fkey
  foreign key (author_id) references auth.users(id) on delete set null;

alter table public.school_announcements
  add column if not exists author_label text not null default 'School staff',
  add column if not exists author_departed_at timestamptz;

create or replace function public.track_school_announcement_author_departure()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  update public.school_announcements
     set author_id = null,
         author_label = 'Former school staff',
         author_departed_at = coalesce(author_departed_at, now())
   where author_id = old.id;
  return old;
end;
$$;

revoke all on function public.track_school_announcement_author_departure()
  from public, anon, authenticated;

drop trigger if exists auth_user_school_announcement_author_departure on auth.users;
create trigger auth_user_school_announcement_author_departure
after delete on auth.users
for each row execute function public.track_school_announcement_author_departure();

comment on column public.school_announcements.author_label is
  'Neutral attribution retained when the author account is deleted.';
comment on column public.school_announcements.author_departed_at is
  'Timestamp when the original author account was deleted.';
