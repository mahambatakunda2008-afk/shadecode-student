\set ON_ERROR_STOP on

-- Privileged lifecycle functions must never be callable by client roles.
do $privilege_check$
begin
  if has_function_privilege('anon', 'public.finalize_account_deletion_storage_cleanup(bigint,text)', 'EXECUTE')
     or has_function_privilege('authenticated', 'public.finalize_account_deletion_storage_cleanup(bigint,text)', 'EXECUTE')
     or has_function_privilege('anon', 'public.purge_expired_account_deletion_storage_audit(integer)', 'EXECUTE')
     or has_function_privilege('authenticated', 'public.purge_expired_account_deletion_storage_audit(integer)', 'EXECUTE') then
    raise exception 'A client role can execute a privileged Storage cleanup function';
  end if;

  if not has_function_privilege('service_role', 'public.finalize_account_deletion_storage_cleanup(bigint,text)', 'EXECUTE')
     or not has_function_privilege('service_role', 'public.purge_expired_account_deletion_storage_audit(integer)', 'EXECUTE') then
    raise exception 'The trusted service role is missing required lifecycle function access';
  end if;
end
$privilege_check$;

insert into auth.users(id) values
 ('70000000-0000-0000-0000-000000000001'),
 ('70000000-0000-0000-0000-000000000002');

insert into storage.objects(bucket_id,name) values
 ('teacher-media','70000000-0000-0000-0000-000000000001/tutorial-a/media.png'),
 ('teacher-media','70000000-0000-0000-0000-000000000002/tutorial-b/shared.pdf');

insert into private.account_deletion_storage_cleanup
 (account_id,tutorial_id,bucket_id,object_name,cleanup_status,reason)
values
 ('70000000-0000-0000-0000-000000000001',null,'teacher-media','70000000-0000-0000-0000-000000000001/tutorial-a/media.png','pending','unpublished_draft_removed'),
 ('70000000-0000-0000-0000-000000000002',null,'teacher-media','70000000-0000-0000-0000-000000000002/tutorial-b/shared.pdf','manual_review','shared_asset_requires_review');

-- A pending item cannot be certified deleted while the exact object still exists.
do $$
begin
  begin
    perform public.finalize_account_deletion_storage_cleanup(1,'deleted');
    raise exception 'Existing Storage object was incorrectly certified as deleted';
  exception when others then
    if sqlerrm = 'Existing Storage object was incorrectly certified as deleted' then raise; end if;
  end;
end
$$;

-- Fixture-only simulation: this isolated PostgreSQL test cannot call the Storage API.
-- Remove the fixture metadata row to model the state after a separately authorised
-- Storage API deletion. Never use SQL against storage.objects to delete production files.
delete from storage.objects
 where bucket_id='teacher-media'
   and name='70000000-0000-0000-0000-000000000001/tutorial-a/media.png';

select public.finalize_account_deletion_storage_cleanup(1,'deleted');

-- A shared/manual-review object can be retained only through explicit review.
select public.finalize_account_deletion_storage_cleanup(2,'retained');

do $$
begin
  if exists (
    select 1 from private.account_deletion_storage_cleanup
    where id in (1,2)
      and (account_id is not null or tutorial_id is not null or bucket_id is not null or object_name is not null)
  ) then
    raise exception 'Terminal records still contain raw account or object identifiers';
  end if;

  if (select count(*) from private.account_deletion_storage_cleanup
      where id in (1,2)
        and cleanup_status in ('deleted','retained')
        and audit_reference is not null
        and finalized_at is not null
        and retention_expires_at > finalized_at) <> 2 then
    raise exception 'Terminal audit metadata is incomplete or lacks bounded retention';
  end if;

  if exists (
    select 1 from storage.objects
    where name='70000000-0000-0000-0000-000000000002/tutorial-b/shared.pdf'
  ) then
    -- Retained means the shared object remains untouched.
    null;
  else
    raise exception 'Explicitly retained shared object was deleted';
  end if;
end
$$;

-- Terminal audit records are purged after 90 days; unresolved review holds are not.
update private.account_deletion_storage_cleanup
   set retention_expires_at = now() - interval '1 second'
 where cleanup_status in ('deleted','retained');

select public.purge_expired_account_deletion_storage_audit(100);

do $$
begin
  if exists (select 1 from private.account_deletion_storage_cleanup where id in (1,2)) then
    raise exception 'Expired terminal audit rows were not purged';
  end if;
  if (select count(*) from storage.objects) <> 1 then
    raise exception 'Audit purge altered Storage objects';
  end if;
end
$$;

-- Unresolved manual-review records must never be eligible for terminal purge.
insert into private.account_deletion_storage_cleanup
 (account_id,bucket_id,object_name,cleanup_status,reason)
values
 ('70000000-0000-0000-0000-000000000002','teacher-media','70000000000000000000000000000002/unresolved.bin','manual_review','unresolved_review');

do $$
declare v_purged integer;
begin
  v_purged := public.purge_expired_account_deletion_storage_audit(100);
  if v_purged <> 0 then
    raise exception 'Unresolved manual-review record was incorrectly purged';
  end if;
  if not exists (
    select 1 from private.account_deletion_storage_cleanup
    where cleanup_status='manual_review' and account_id='70000000-0000-0000-0000-000000000002'
  ) then
    raise exception 'Manual-review evidence was lost';
  end if;
end
$$;

select 'account_deletion_storage_cleanup_lifecycle_contract: PASS' as result;
