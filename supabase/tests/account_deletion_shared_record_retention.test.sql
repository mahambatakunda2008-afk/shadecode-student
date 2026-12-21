\set ON_ERROR_STOP on
-- These are synthetic accounts in an isolated PostgreSQL service only.
insert into auth.users(id) values
 ('10000000-0000-0000-0000-000000000001'), -- teacher A
 ('10000000-0000-0000-0000-000000000002'), -- learner B
 ('10000000-0000-0000-0000-000000000003'), -- teacher C
 ('10000000-0000-0000-0000-000000000004'), -- learner D
 ('10000000-0000-0000-0000-000000000005'), -- attendance marker E
 ('10000000-0000-0000-0000-000000000006'); -- attendance learner F

insert into public.teacher_learner_conversations
 (id,institution_id,group_id,teacher_id,learner_id,subject,topic,status)
values
 ('20000000-0000-0000-0000-000000000001','90000000-0000-0000-0000-000000000001','90000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000002','Maths','Algebra','open'),
 ('20000000-0000-0000-0000-000000000002','90000000-0000-0000-0000-000000000001','90000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000003','10000000-0000-0000-0000-000000000004','Physics','Forces','open');

insert into public.teacher_learner_messages(id,conversation_id,sender_id,message_kind,body)
values
 ('30000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','message','Teacher A message'),
 ('30000000-0000-0000-0000-000000000002','20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000002','question','Learner B reply'),
 ('30000000-0000-0000-0000-000000000003','20000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000003','message','Unrelated C message');

-- New messages still receive a stable role without depending on display-name PII.
insert into public.teacher_learner_messages(id,conversation_id,sender_id,message_kind,body)
values ('30000000-0000-0000-0000-000000000004','20000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000003','message','New teacher message');
do $$
begin
 if not exists(select 1 from public.teacher_learner_messages where id='30000000-0000-0000-0000-000000000004' and sender_role='teacher') then
   raise exception 'new message sender role was not assigned';
 end if;
end $$;

-- Deleting teacher A must SET NULL only A's references and preserve B's thread.
delete from auth.users where id='10000000-0000-0000-0000-000000000001';
do $$
begin
 if not exists(select 1 from public.teacher_learner_conversations where id='20000000-0000-0000-0000-000000000001' and teacher_id is null and learner_id='10000000-0000-0000-0000-000000000002' and status='archived' and teacher_departed_at is not null) then
   raise exception 'teacher departure did not preserve/archive the conversation';
 end if;
 if (select count(*) from public.teacher_learner_messages where conversation_id='20000000-0000-0000-0000-000000000001')<>2 then
   raise exception 'teacher departure deleted shared messages';
 end if;
 if not exists(select 1 from public.teacher_learner_messages where id='30000000-0000-0000-0000-000000000001' and sender_id is null and sender_role='teacher') then
   raise exception 'teacher sender attribution was not retained as a role';
 end if;
 if not exists(select 1 from public.teacher_learner_conversations where id='20000000-0000-0000-0000-000000000002' and teacher_id='10000000-0000-0000-0000-000000000003') then
   raise exception 'unrelated C-D conversation changed';
 end if;
end $$;

-- The remaining participant may read the archived thread but cannot reopen it.
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',false);
do $$
declare v_rejected boolean:=false;
begin
  begin
    perform public.reply_teacher_learner_conversation(
      '20000000-0000-0000-0000-000000000001','Attempted reply','message',null
    );
  exception when others then
    if sqlerrm='This conversation is archived because a participant has left' then
      v_rejected:=true;
    else
      raise;
    end if;
  end;
  if not v_rejected then raise exception 'archived conversation accepted a new reply'; end if;
end $$;
-- Deleting learner B must preserve the same thread and neutralise learner attribution.
delete from auth.users where id='10000000-0000-0000-0000-000000000002';
do $$
begin
 if not exists(select 1 from public.teacher_learner_conversations where id='20000000-0000-0000-0000-000000000001' and learner_id is null and learner_departed_at is not null and status='archived') then
   raise exception 'learner departure did not preserve/archive the conversation';
 end if;
 if (select count(*) from public.teacher_learner_messages where conversation_id='20000000-0000-0000-0000-000000000001')<>2 then
   raise exception 'learner departure deleted shared messages';
 end if;
 if not exists(select 1 from public.teacher_learner_messages where id='30000000-0000-0000-0000-000000000002' and sender_id is null and sender_role='learner') then
   raise exception 'learner sender attribution was not retained as a role';
 end if;
end $$;

-- Attendance retains institutional facts while removing departed Auth references.
insert into public.school_attendance_sessions
 (id,institution_id,group_id,attendance_date,created_by,updated_by)
values ('40000000-0000-0000-0000-000000000001','90000000-0000-0000-0000-000000000001','90000000-0000-0000-0000-000000000002',date '2026-12-20','10000000-0000-0000-0000-000000000005','10000000-0000-0000-0000-000000000005');
insert into public.school_attendance_records
 (id,session_id,learner_id,marked_by,attendance_status,note)
values
 ('50000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000004','10000000-0000-0000-0000-000000000005','present',''),
 ('50000000-0000-0000-0000-000000000002','40000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000006','10000000-0000-0000-0000-000000000005','absent','');

delete from auth.users where id='10000000-0000-0000-0000-000000000005';
delete from auth.users where id='10000000-0000-0000-0000-000000000006';
do $$
begin
 if (select count(*) from public.school_attendance_sessions where id='40000000-0000-0000-0000-000000000001')<>1 then
   raise exception 'staff departure deleted attendance session';
 end if;
 if (select count(*) from public.school_attendance_records where session_id='40000000-0000-0000-0000-000000000001')<>2 then
   raise exception 'account departure deleted attendance records';
 end if;
 if not exists(select 1 from public.school_attendance_sessions where id='40000000-0000-0000-0000-000000000001' and created_by is null and updated_by is null and created_by_label='Former school staff' and updated_by_label='Former school staff' and created_by_departed_at is not null and updated_by_departed_at is not null) then
   raise exception 'staff identity was not neutralised in attendance session';
 end if;
 if not exists(select 1 from public.school_attendance_records where id='50000000-0000-0000-0000-000000000001' and learner_id='10000000-0000-0000-0000-000000000004' and attendance_status='present') then
   raise exception 'unrelated learner attendance was altered';
 end if;
 if not exists(select 1 from public.school_attendance_records where id='50000000-0000-0000-0000-000000000002' and learner_id is null and learner_label='Former learner' and learner_departed_at is not null and marked_by is null and marked_by_label='Former school staff' and attendance_status='absent') then
   raise exception 'departed learner attendance was not retained with neutral attribution';
 end if;
end $$;

select 'account_deletion_shared_record_retention_contract: PASS' as result;
