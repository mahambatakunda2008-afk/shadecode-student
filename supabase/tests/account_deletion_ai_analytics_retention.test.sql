\set ON_ERROR_STOP on
insert into auth.users(id) values
 ('60000000-0000-0000-0000-000000000001'),
 ('60000000-0000-0000-0000-000000000002');

insert into public.ai_usage_logs(id,user_id,session_id,request_metadata,response_metadata) values
 ('61000000-0000-0000-0000-000000000001','60000000-0000-0000-0000-000000000001','shared-session','{"prompt":"private A prompt"}','{"response":"private A response"}'),
 ('61000000-0000-0000-0000-000000000002','60000000-0000-0000-0000-000000000002','shared-session','{"prompt":"B prompt"}','{"response":"B response"}'),
 ('61000000-0000-0000-0000-000000000003',null,'anonymous-session','{"source":"anonymous"}','{}');

insert into public.traction_events(id,user_id,anonymous_id,session_id,properties) values
 ('62000000-0000-0000-0000-000000000001','60000000-0000-0000-0000-000000000001','shared-anon','shared-session','{"private":"A event"}'),
 ('62000000-0000-0000-0000-000000000002','60000000-0000-0000-0000-000000000002','shared-anon','shared-session','{"private":"B event"}'),
 ('62000000-0000-0000-0000-000000000003',null,'anonymous-only','anonymous-session','{"source":"anonymous"}');

insert into public.exam_logs(id,user_id,prompt,exam_text) values
 ('63000000-0000-0000-0000-000000000001','60000000-0000-0000-0000-000000000001','A prompt','A exam content'),
 ('63000000-0000-0000-0000-000000000002','60000000-0000-0000-0000-000000000002','B prompt','B exam content'),
 ('63000000-0000-0000-0000-000000000003','x60000000-0000-0000-0000-000000000001','near match','must survive');

delete from auth.users where id='60000000-0000-0000-0000-000000000001';

do $$
begin
  if exists(select 1 from public.ai_usage_logs where id='61000000-0000-0000-0000-000000000001') then
    raise exception 'A AI usage row and its private payload survived';
  end if;
  if not exists(select 1 from public.ai_usage_logs where id='61000000-0000-0000-0000-000000000002' and user_id='60000000-0000-0000-0000-000000000002' and request_metadata->>'prompt'='B prompt') then
    raise exception 'B AI usage row was changed or removed';
  end if;
  if not exists(select 1 from public.ai_usage_logs where id='61000000-0000-0000-0000-000000000003' and user_id is null) then
    raise exception 'anonymous AI usage row was changed or removed';
  end if;

  if exists(select 1 from public.traction_events where id='62000000-0000-0000-0000-000000000001') then
    raise exception 'A authenticated traction event survived';
  end if;
  if not exists(select 1 from public.traction_events where id='62000000-0000-0000-0000-000000000002' and user_id='60000000-0000-0000-0000-000000000002' and properties->>'private'='B event') then
    raise exception 'B traction event was changed or removed';
  end if;
  if not exists(select 1 from public.traction_events where id='62000000-0000-0000-0000-000000000003' and user_id is null) then
    raise exception 'anonymous traction event was changed or removed';
  end if;

  if exists(select 1 from public.exam_logs where id='63000000-0000-0000-0000-000000000001') then
    raise exception 'A exact text-UUID exam log survived';
  end if;
  if not exists(select 1 from public.exam_logs where id='63000000-0000-0000-0000-000000000002' and user_id='60000000-0000-0000-0000-000000000002') then
    raise exception 'B exam log was changed or removed';
  end if;
  if not exists(select 1 from public.exam_logs where id='63000000-0000-0000-0000-000000000003') then
    raise exception 'near-match text identifier was incorrectly deleted';
  end if;
end
$$;

select 'account_deletion_ai_analytics_retention_contract: PASS' as result;
