\set ON_ERROR_STOP on
insert into public.account_deletion_requests(user_id)
values ('10000000-0000-0000-0000-000000000001'),
       ('10000000-0000-0000-0000-000000000002');

-- Authenticated users cannot claim service work.
set role authenticated;
select set_config('request.jwt.claims','{"role":"authenticated","sub":"10000000-0000-0000-0000-000000000099"}',false);
do $$ begin
  begin
    perform * from public.claim_account_deletion_requests(10);
    raise exception 'authenticated user claimed worker queue';
  exception when insufficient_privilege then
    -- Either the function ACL blocks execution or its internal service-role guard rejects it.
    null;
  end;
end $$;
reset role;

-- Worker claims two rows with distinct tokens and five-minute leases.
set role service_role;
select set_config('request.jwt.claims','{"role":"service_role"}',false);
create temporary table claimed as
  select * from public.claim_account_deletion_requests(10);
reset role;
-- Inspect table state as the fixture owner, not as service_role (which intentionally
-- has no direct table-read privilege in production).
do $$ begin
  if (select count(*) from claimed) <> 2 then raise exception 'worker did not claim both requests'; end if;
  if (select count(distinct claim_token) from claimed) <> 2 then raise exception 'claim tokens are not unique'; end if;
  if exists(select 1 from public.account_deletion_requests
    where status='processing' and lease_expires_at <= now()) then
    raise exception 'lease is not in the future';
  end if;
end $$;

-- A stale or wrong token cannot move a request to review.
set role service_role;
do $$ declare v_id uuid; begin
  select request_id into v_id from claimed limit 1;
  if public.hold_account_deletion_for_review(v_id,gen_random_uuid(),'wrong token') then
    raise exception 'wrong token moved request to review';
  end if;
end $$;

-- Valid claim moves request to manual review without freezing/deleting account.
do $$ declare v_id uuid; v_token uuid; begin
  select request_id,claim_token into v_id,v_token from claimed limit 1;
  if not public.hold_account_deletion_for_review(
    v_id,v_token,'Deletion execution is not enabled; ownership manifest review required.'
  ) then raise exception 'valid claim failed review transition'; end if;
end $$;
reset role;
do $$ declare v_id uuid; begin
  select request_id into v_id from claimed limit 1;
  if (select status from public.account_deletion_requests where request_id=v_id) <> 'manual_review' then
    raise exception 'request did not enter manual review';
  end if;
  if exists(select 1 from public.account_deletion_lifecycle where user_id=
    (select user_id from public.account_deletion_requests where request_id=v_id)) then
    raise exception 'triage froze account unexpectedly';
  end if;
end $$;

-- A manual-review request is not automatically re-queued.
set role service_role;
do $$ begin
  if (select count(*) from public.claim_account_deletion_requests(10)) <> 0 then
    raise exception 'manual-review request was reclaimed';
  end if;
end $$;
reset role;

-- The other claimed request remains processing until its lease expires.
-- Select by current status, not UUID ordering: claim order is intentionally unspecified.
update public.account_deletion_requests r
set lease_expires_at=clock_timestamp()-interval '1 second'
where r.request_id in (select request_id from claimed)
  and r.status='processing';
set role service_role;
create temporary table reclaimed as select * from public.claim_account_deletion_requests(10);
reset role;
do $$ begin
  if (select count(*) from reclaimed) <> 1 then raise exception 'expired lease was not reclaimed'; end if;
  if (select attempts from reclaimed) <> 2 then raise exception 'retry attempt counter did not increment'; end if;
  if (select claim_token from reclaimed) = (
    select claim_token from claimed
    where request_id=(select request_id from reclaimed)
  ) then raise exception 'reclaimed lease reused its previous token'; end if;
end $$;
set role service_role;
do $$ begin
  if public.hold_account_deletion_for_review(
    (select request_id from reclaimed),
    (select claim_token from claimed where request_id=(select request_id from reclaimed)),
    'stale worker token'
  ) then raise exception 'expired worker token changed request status'; end if;
end $$;
reset role;

select 'account_deletion_worker_lease_contract: PASS' as result;
