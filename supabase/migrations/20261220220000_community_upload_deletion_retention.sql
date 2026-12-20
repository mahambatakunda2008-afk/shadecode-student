-- Keep approved community contributions as shared educational resources,
-- while quarantining unpublished files for exact-key Storage cleanup.
-- This migration deliberately does not delete Storage objects: the deletion
-- worker must later verify the exact bucket/key and object references first.

alter table public.community_uploads
  alter column contributor_id drop not null;

alter table public.community_uploads
  drop constraint if exists community_uploads_contributor_id_fkey;

alter table public.community_uploads
  add constraint community_uploads_contributor_id_fkey
  foreign key (contributor_id) references auth.users(id) on delete set null;

alter table public.community_uploads
  add column if not exists contributor_label text not null default 'ShadeCode community contributor',
  add column if not exists contributor_departed_at timestamptz,
  add column if not exists storage_cleanup_status text not null default 'not_required'
    check (storage_cleanup_status in ('not_required', 'pending', 'completed', 'manual_review')),
  add column if not exists storage_cleanup_bucket text,
  add column if not exists cleanup_reason text;

create or replace function public.prepare_community_uploads_for_contributor_departure()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  update public.community_uploads
     set contributor_label = 'Former community contributor',
         contributor_departed_at = coalesce(contributor_departed_at, now()),
         status = case when status = 'pending' then 'rejected' else status end,
         storage_cleanup_status = case
           when status in ('pending', 'rejected') then 'pending'
           else storage_cleanup_status
         end,
         storage_cleanup_bucket = case
           when status in ('pending', 'rejected') then 'community-uploads-pending'
           else storage_cleanup_bucket
         end,
         cleanup_reason = case
           when status in ('pending', 'rejected')
             then 'Unpublished contribution quarantined after contributor account deletion; verify exact bucket/key and references before removal.'
           else cleanup_reason
         end
   where contributor_id = old.id;
  return old;
end;
$$;

revoke all on function public.prepare_community_uploads_for_contributor_departure()
  from public, anon, authenticated;

drop trigger if exists auth_user_community_upload_departure on auth.users;
create trigger auth_user_community_upload_departure
before delete on auth.users
for each row execute function public.prepare_community_uploads_for_contributor_departure();

comment on column public.community_uploads.contributor_label is
  'Neutral attribution retained after the contributor account is deleted.';
comment on column public.community_uploads.contributor_departed_at is
  'Timestamp when the original contributor account was deleted.';
comment on column public.community_uploads.storage_cleanup_status is
  'Exact-key cleanup queue state for unpublished files; approved shared resources are retained.';
