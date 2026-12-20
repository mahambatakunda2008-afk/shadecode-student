\set ON_ERROR_STOP on
-- Normal atomic completion and notification/event idempotency.
insert into public.exam_completion_outbox(user_id,attempt_id,payload,status,claim_token)
values (
 '10000000-0000-0000-0000-000000000001','attempt-normal',
 jsonb_build_object(
  'eventId','20000000-0000-0000-0000-000000000001','examId','exam-1','subject','Mathematics',
  'score',8,'maxScore',10,'percentage',80,'timeTaken',900,'grade','A',
  'weakAreas',jsonb_build_array('algebra'),'strongAreas',jsonb_build_array('geometry'),
  'topicScores',jsonb_build_array(jsonb_build_object('topic','Algebra','percentage',75))
 ),'processing','30000000-0000-0000-0000-000000000001'
);
select public.process_exam_completion_outbox(
 (select id from public.exam_completion_outbox where attempt_id='attempt-normal'),
 '30000000-0000-0000-0000-000000000001'
);
do $$ begin
 if (select status from public.exam_completion_outbox where attempt_id='attempt-normal') <> 'completed' then raise exception 'normal job did not complete'; end if;
 if (select count(*) from public.cortex_events where id='20000000-0000-0000-0000-000000000001') <> 1 then raise exception 'event not written once'; end if;
 if (select count(*) from public.app_notifications where dedupe_key like 'exam-result:exam-1:%') <> 1 then raise exception 'notification not written once'; end if;
end $$;

-- Duplicate event ID with a different payload must abort every side effect and completion.
insert into public.cortex_events(id,user_id,type,source,data)
values ('20000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000099','exam.completed','exam','{"subject":"Wrong","score":1,"maxScore":1,"percentage":100}');
insert into public.exam_completion_outbox(user_id,attempt_id,payload,status,claim_token)
values (
 '10000000-0000-0000-0000-000000000001','attempt-collision',
 jsonb_build_object(
  'eventId','20000000-0000-0000-0000-000000000002','examId','exam-2','subject','Physics',
  'score',5,'maxScore',10,'percentage',50,'timeTaken',600,'grade','C',
  'weakAreas','[]'::jsonb,'strongAreas','[]'::jsonb,'topicScores','[]'::jsonb
 ),'processing','30000000-0000-0000-0000-000000000002'
);
do $$ begin
 begin
  perform public.process_exam_completion_outbox(
   (select id from public.exam_completion_outbox where attempt_id='attempt-collision'),
   '30000000-0000-0000-0000-000000000002'
  );
  raise exception 'event collision unexpectedly succeeded';
 exception when others then
  if sqlerrm not like '%identity conflicts%' then raise; end if;
 end;
 if (select status from public.exam_completion_outbox where attempt_id='attempt-collision') <> 'processing' then raise exception 'failed transaction changed outbox status'; end if;
 if (select count(*) from public.test_side_effects where kind='score') <> 1 then raise exception 'failed transaction leaked score side effect'; end if;
end $$;

-- Freeze first: pending work is cancelled, no claim or processing can pass the fence.
insert into public.exam_completion_outbox(user_id,attempt_id,payload,status,claim_token)
values ('10000000-0000-0000-0000-000000000003','attempt-frozen','{}','processing','30000000-0000-0000-0000-000000000003');
select public.freeze_account_for_deletion('10000000-0000-0000-0000-000000000003',null);
do $$ begin
 if (select status from public.exam_completion_outbox where attempt_id='attempt-frozen') <> 'cancelled' then raise exception 'freeze did not cancel job'; end if;
 if public.process_exam_completion_outbox(
   (select id from public.exam_completion_outbox where attempt_id='attempt-frozen'),
   '30000000-0000-0000-0000-000000000003'
 ) then raise exception 'frozen job processed'; end if;
end $$;

-- Legacy five-argument and new six-argument submission completion both obey freeze.
insert into public.exam_submission_ledger(user_id,attempt_id,payload_hash,lease_token)
values
 ('10000000-0000-0000-0000-000000000003','legacy','hash','40000000-0000-0000-0000-000000000001'),
 ('10000000-0000-0000-0000-000000000003','modern','hash','40000000-0000-0000-0000-000000000002');
do $$ begin
 if public.complete_exam_submission('10000000-0000-0000-0000-000000000003','legacy','hash','40000000-0000-0000-0000-000000000001','{}') then raise exception 'legacy completion crossed freeze'; end if;
 if public.complete_exam_submission('10000000-0000-0000-0000-000000000003','modern','hash','40000000-0000-0000-0000-000000000002','{}','{}') then raise exception 'modern completion crossed freeze'; end if;
end $$;

-- finish() cannot mark a job completed without atomic processing.
insert into public.exam_completion_outbox(user_id,attempt_id,payload,status,claim_token)
values ('10000000-0000-0000-0000-000000000004','attempt-finish','{}','processing','30000000-0000-0000-0000-000000000004');
do $$ begin
 if public.finish_exam_completion_outbox(
  (select id from public.exam_completion_outbox where attempt_id='attempt-finish'),
  '30000000-0000-0000-0000-000000000004',null
 ) then raise exception 'finish() marked job complete'; end if;
 if (select status from public.exam_completion_outbox where attempt_id='attempt-finish') <> 'processing' then raise exception 'finish() changed job unexpectedly'; end if;
 if not public.finish_exam_completion_outbox(
  (select id from public.exam_completion_outbox where attempt_id='attempt-finish'),
  '30000000-0000-0000-0000-000000000004','temporary failure'
 ) then raise exception 'retry transition failed'; end if;
 if (select status from public.exam_completion_outbox where attempt_id='attempt-finish') <> 'pending' then raise exception 'retry did not return job to pending'; end if;
end $$;

-- Concurrent race: processor takes the account advisory lock first; freeze waits.
insert into public.exam_completion_outbox(user_id,attempt_id,payload,status,claim_token)
values (
 '10000000-0000-0000-0000-000000000005','attempt-race',
 jsonb_build_object(
  'eventId','20000000-0000-0000-0000-000000000005','examId','exam-race','subject','Chemistry',
  'score',7,'maxScore',10,'percentage',70,'timeTaken',700,'grade','B',
  'weakAreas','[]'::jsonb,'strongAreas','[]'::jsonb,'topicScores','[]'::jsonb
 ),'processing','30000000-0000-0000-0000-000000000005'
);
update public.test_controls set delay_seconds=2 where id=true;
select dblink_connect('race_processor','host=127.0.0.1 port=5432 dbname=shadecode_test user=postgres password=postgres');
select dblink_send_query('race_processor',format(
 'select public.process_exam_completion_outbox(%L::uuid,%L::uuid)',
 (select id from public.exam_completion_outbox where attempt_id='attempt-race'),
 '30000000-0000-0000-0000-000000000005'
));
select pg_sleep(0.4);
select public.freeze_account_for_deletion('10000000-0000-0000-0000-000000000005',null);
select * from dblink_get_result('race_processor') as t(processed boolean);
select dblink_disconnect('race_processor');
update public.test_controls set delay_seconds=0 where id=true;
do $$ begin
 if (select status from public.exam_completion_outbox where attempt_id='attempt-race') <> 'completed' then raise exception 'processor-first race did not commit completion'; end if;
 if not exists(select 1 from public.account_deletion_lifecycle where user_id='10000000-0000-0000-0000-000000000005') then raise exception 'freeze did not follow processor'; end if;
 if (select count(*) from public.cortex_events where id='20000000-0000-0000-0000-000000000005') <> 1 then raise exception 'processor-first event missing'; end if;
end $$;

select 'atomic_exam_outbox_deletion_fence: PASS' as result;
