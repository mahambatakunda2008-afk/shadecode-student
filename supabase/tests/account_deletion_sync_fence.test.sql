\set ON_ERROR_STOP on

-- Normal account can create and update a task through the authenticated RPC.
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
select public.apply_sync_mutation('tasks','create','20000000-0000-0000-0000-000000000001',
  '{"title":"Algebra revision","completed":false}',0,1,'device-a');
do $$ begin
  if not exists(select 1 from public.tasks where id='20000000-0000-0000-0000-000000000001' and user_id='10000000-0000-0000-0000-000000000001') then
    raise exception 'task create failed';
  end if;
end $$;
select public.apply_sync_mutation('tasks','update','20000000-0000-0000-0000-000000000001',
  '{"title":"Algebra revision complete","completed":true}',1,2,'device-a');

-- Subject creation and lesson-progress update retain the existing allowlist semantics.
select public.apply_sync_mutation('subjects','create','30000000-0000-0000-0000-000000000001',
  '{"name":"Mathematics"}',0,1,'device-a');
insert into public.learn_lessons(id,user_id,subject_id,title)
values('40000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000001','Algebra');
select public.apply_sync_mutation('learn_lessons','update','40000000-0000-0000-0000-000000000001',
  '{"sync_kind":"progress","progress":60}',0,1,'device-a');

-- Frozen user is rejected before a sync revision or domain mutation is written.
select public.freeze_account_for_deletion('10000000-0000-0000-0000-000000000001');
do $$
declare before_title text; before_revision bigint;
begin
  select title into before_title from public.tasks where id='20000000-0000-0000-0000-000000000001';
  select version into before_revision from public.sync_revisions where user_id='10000000-0000-0000-0000-000000000001' and store='tasks' and record_id='20000000-0000-0000-0000-000000000001';
  begin
    perform public.apply_sync_mutation('tasks','update','20000000-0000-0000-0000-000000000001',
      '{"title":"Should be rejected","completed":false}',2,3,'device-a');
    raise exception 'frozen sync unexpectedly succeeded';
  exception when others then
    if sqlerrm <> 'Account is frozen' then raise; end if;
  end;
  if (select title from public.tasks where id='20000000-0000-0000-0000-000000000001') <> before_title then raise exception 'frozen sync changed task'; end if;
  if (select version from public.sync_revisions where user_id='10000000-0000-0000-0000-000000000001' and store='tasks' and record_id='20000000-0000-0000-0000-000000000001') <> before_revision then raise exception 'frozen sync changed revision'; end if;
end $$;

-- A different account remains able to sync after account A is frozen.
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',false);
select public.apply_sync_mutation('tasks','create','20000000-0000-0000-0000-000000000002',
  '{"title":"B private task","completed":false}',0,1,'device-b');
do $$ begin
  if not exists(select 1 from public.tasks where id='20000000-0000-0000-0000-000000000002' and user_id='10000000-0000-0000-0000-000000000002') then raise exception 'account B was incorrectly blocked'; end if;
end $$;

-- The write-first race serializes: an in-flight sync commits before freeze obtains
-- the same advisory lock; freeze then commits after it. Subsequent writes are rejected.
select dblink_connect('sync_writer','host=127.0.0.1 port=5432 dbname=shadecode_test user=postgres password=postgres');
select dblink_send_query('sync_writer',
  $$with claim as materialized (
      select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000003',false),
             set_config('test.sync_delay','on',false)
    )
    select public.apply_sync_mutation('tasks','create','20000000-0000-0000-0000-000000000003',
      '{"title":"In-flight task","completed":false}',0,1,'device-c') from claim$$
);
select pg_sleep(0.25);
select public.freeze_account_for_deletion('10000000-0000-0000-0000-000000000003');
select * from dblink_get_result('sync_writer') as t(result jsonb);
select dblink_disconnect('sync_writer');
do $$ begin
  if not exists(select 1 from public.tasks where id='20000000-0000-0000-0000-000000000003') then raise exception 'write-first sync did not commit'; end if;
  if not exists(select 1 from public.account_deletion_lifecycle where user_id='10000000-0000-0000-0000-000000000003') then raise exception 'freeze did not follow sync'; end if;
end $$;

select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000003',false);
do $$ begin
  begin
    perform public.apply_sync_mutation('tasks','create','20000000-0000-0000-0000-000000000004',
      '{"title":"Late offline replay","completed":false}',0,1,'device-c');
    raise exception 'late offline replay crossed freeze';
  exception when others then
    if sqlerrm <> 'Account is frozen' then raise; end if;
  end;
end $$;

select 'sync_mutation_account_deletion_fence: PASS' as result;
