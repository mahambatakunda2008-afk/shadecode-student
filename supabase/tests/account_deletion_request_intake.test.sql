\set ON_ERROR_STOP on
-- Stale auth must not create a request.
set role authenticated;
select set_config('request.jwt.claims',
  jsonb_build_object('sub','10000000-0000-0000-0000-000000000001','role','authenticated',
    'auth_time',floor(extract(epoch from now()))::bigint-601)::text,false);
do $$ begin
  begin
    perform * from public.request_account_deletion();
    raise exception 'stale authentication unexpectedly accepted';
  exception when insufficient_privilege then
    if sqlerrm not like '%Recent authentication%' then raise; end if;
  end;
end $$;

-- Recent auth creates one request; retries return the same active request.
select set_config('request.jwt.claims',
  jsonb_build_object('sub','10000000-0000-0000-0000-000000000001','role','authenticated',
    'auth_time',floor(extract(epoch from now()))::bigint)::text,false);
create temporary table first_request as
  select * from public.request_account_deletion();
create temporary table retry_request as
  select * from public.request_account_deletion();
do $$ begin
  if (select request_id from first_request) <> (select request_id from retry_request) then
    raise exception 'duplicate request created instead of idempotent return';
  end if;
  if (select count(*) from public.account_deletion_requests
      where user_id='10000000-0000-0000-0000-000000000001') <> 1 then
    raise exception 'more than one active request exists';
  end if;
end $$;

-- Cancelling a request does not bypass the one-hour request-intake cooldown.
reset role;
update public.account_deletion_requests
set status='cancelled', updated_at=clock_timestamp()
where user_id='10000000-0000-0000-0000-000000000001';
set role authenticated;
select set_config('request.jwt.claims',
  jsonb_build_object('sub','10000000-0000-0000-0000-000000000001','role','authenticated',
    'auth_time',floor(extract(epoch from now()))::bigint)::text,false);
do $ begin
  begin
    perform * from public.request_account_deletion();
    raise exception 'recent repeated request unexpectedly accepted';
  exception when sqlstate 'PZ001' then
    null;
  end;
end $;

-- The request-intake path must not freeze the account. Check as the fixture owner
-- because lifecycle state is intentionally not readable by authenticated users.
reset role;
do $$ begin
  if exists(select 1 from public.account_deletion_lifecycle
    where user_id='10000000-0000-0000-0000-000000000001') then
    raise exception 'request intake froze the account prematurely';
  end if;
end $$;

-- A different account cannot read the first account's request.
set role authenticated;
select set_config('request.jwt.claims',
  jsonb_build_object('sub','10000000-0000-0000-0000-000000000002','role','authenticated',
    'auth_time',floor(extract(epoch from now()))::bigint)::text,false);
do $$ begin
  if (select count(*) from public.account_deletion_requests) <> 0 then
    raise exception 'another account can read this deletion request';
  end if;
end $$;
reset role;

select 'account_deletion_request_intake: PASS' as result;
