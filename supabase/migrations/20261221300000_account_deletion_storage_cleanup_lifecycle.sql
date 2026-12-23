-- Add a guarded lifecycle for exact-key Storage cleanup records.
-- This migration never deletes Storage objects and never expires unresolved reviews.
-- Terminal rows retain only a random audit reference and bounded metadata.

alter table private.account_deletion_storage_cleanup
  alter column account_id drop not null,
  alter column bucket_id drop not null,
  alter column object_name drop not null,
  add column if not exists audit_reference uuid,
  add column if not exists finalized_at timestamptz,
  add column if not exists retention_expires_at timestamptz,
  add column if not exists review_due_at timestamptz,
  add column if not exists updated_at timestamptz not null default now();

alter table private.account_deletion_storage_cleanup
  alter column review_due_at set default (now() + interval '30 days');

alter table private.account_deletion_storage_cleanup
  drop constraint if exists account_deletion_storage_cleanup_cleanup_status_check;

alter table private.account_deletion_storage_cleanup
  add constraint account_deletion_storage_cleanup_cleanup_status_check
  check (cleanup_status in ('pending','manual_review','deleted','retained'));

alter table private.account_deletion_storage_cleanup
  add constraint account_deletion_storage_cleanup_terminal_metadata_check
  check (
    (cleanup_status in ('pending','manual_review')
      and account_id is not null and bucket_id is not null and object_name is not null
      and audit_reference is null and finalized_at is null and retention_expires_at is null)
    or
    (cleanup_status in ('deleted','retained')
      and account_id is null and tutorial_id is null and bucket_id is null and object_name is null
      and audit_reference is not null and finalized_at is not null and retention_expires_at is not null)
  );

update private.account_deletion_storage_cleanup
   set review_due_at = coalesce(review_due_at, created_at + interval '30 days'),
       updated_at = now()
 where cleanup_status = 'manual_review';

update private.account_deletion_storage_cleanup
   set review_due_at = coalesce(review_due_at, created_at + interval '30 days'),
       updated_at = now()
 where cleanup_status = 'pending';

comment on column private.account_deletion_storage_cleanup.audit_reference is
  'Random non-reversible reference retained after exact account and object identifiers are purged.';
comment on column private.account_deletion_storage_cleanup.retention_expires_at is
  'Terminal audit metadata expiry; terminal rows are eligible for purge after this timestamp.';
comment on column private.account_deletion_storage_cleanup.review_due_at is
  'Review target date only. Unresolved manual-review records are never auto-deleted.';

create or replace function public.finalize_account_deletion_storage_cleanup(
  p_cleanup_id bigint,
  p_outcome text
) returns uuid
language plpgsql
security definer
set search_path = public, private, storage, pg_temp
as $$
declare
  v_item private.account_deletion_storage_cleanup%rowtype;
  v_audit_reference uuid := gen_random_uuid();
begin
  if p_outcome is null or p_outcome not in ('deleted','retained') then
    raise exception 'Outcome must be deleted or retained';
  end if;

  select * into v_item
    from private.account_deletion_storage_cleanup
   where id = p_cleanup_id
   for update;

  if not found then
    raise exception 'Cleanup record not found';
  end if;
  if v_item.cleanup_status not in ('pending','manual_review') then
    raise exception 'Cleanup record is already terminal';
  end if;
  if p_outcome = 'retained' and v_item.cleanup_status <> 'manual_review' then
    raise exception 'Only a manually reviewed object may be retained';
  end if;

  if p_outcome = 'deleted' and exists (
    select 1 from storage.objects o
     where o.bucket_id = v_item.bucket_id
       and o.name = v_item.object_name
  ) then
    raise exception 'Exact Storage object still exists; deletion cannot be certified';
  end if;

  update private.account_deletion_storage_cleanup
     set cleanup_status = p_outcome,
         account_id = null,
         tutorial_id = null,
         bucket_id = null,
         object_name = null,
         reason = case
           when p_outcome = 'deleted' then 'exact_object_absence_verified'
           else 'reviewed_object_retained'
         end,
         audit_reference = v_audit_reference,
         finalized_at = now(),
         retention_expires_at = now() + interval '90 days',
         review_due_at = null,
         updated_at = now()
   where id = p_cleanup_id;

  return v_audit_reference;
end;
$$;

create or replace function public.purge_expired_account_deletion_storage_audit(
  p_limit integer default 500
) returns integer
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
declare
  v_deleted integer;
begin
  if p_limit is null or p_limit < 1 or p_limit > 5000 then
    raise exception 'Limit must be between 1 and 5000';
  end if;

  with expired as (
    select id
      from private.account_deletion_storage_cleanup
     where cleanup_status in ('deleted','retained')
       and retention_expires_at <= now()
     order by retention_expires_at
     limit p_limit
     for update skip locked
  )
  delete from private.account_deletion_storage_cleanup q
   using expired e
   where q.id = e.id;

  get diagnostics v_deleted = row_count;
  return v_deleted;
end;
$$;

revoke all on function public.finalize_account_deletion_storage_cleanup(bigint,text)
  from public, anon, authenticated;
revoke all on function public.purge_expired_account_deletion_storage_audit(integer)
  from public, anon, authenticated;

-- The only supported caller is the trusted service-role worker. No client role
-- receives permission to certify deletion, retain objects, or purge audit rows.
grant execute on function public.finalize_account_deletion_storage_cleanup(bigint,text)
  to service_role;
grant execute on function public.purge_expired_account_deletion_storage_audit(integer)
  to service_role;
