\set ON_ERROR_STOP on
-- Contract tests for the proposed retention shape. The UPDATE statements
-- represent a future deletion worker's reviewed anonymisation stage. No
-- production tables, Auth users, Storage objects or real account are touched.

insert into auth.users(id) values
 ('10000000-0000-0000-0000-000000000001'), -- teacher A
 ('10000000-0000-0000-0000-000000000002'), -- learner B
 ('10000000-0000-0000-0000-000000000003'), -- teacher C
 ('10000000-0000-0000-0000-000000000004'), -- learner D
 ('10000000-0000-0000-0000-000000000005'); -- attendance marker E

insert into public.teacher_learner_conversations
 (id,teacher_id,learner_id,teacher_label,learner_label,status)
values
 ('20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000002','Teacher','Learner','archived'),
 ('20000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000003','10000000-0000-0000-0000-000000000004','Teacher','Learner','archived');

insert into public.teacher_learner_messages(id,conversation_id,sender_id,sender_label,body)
values
 ('30000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','Teacher','Teacher A message'),
 ('30000000-0000-0000-0000-000000000002','20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000002','Learner','Learner B reply'),
 ('30000000-0000-0000-0000-000000000003','20000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000003','Teacher','Unrelated C message');

-- Teacher A leaves: retain B's conversation and both messages, but remove
-- A's Auth identifier and display only a role-based former-participant label.
update public.teacher_learner_conversations
set teacher_id=null,teacher_label='Former teacher'
where teacher_id='10000000-0000-0000-0000-000000000001';
update public.teacher_learner_messages
set sender_id=null,sender_label='Former teacher'
where sender_id='10000000-0000-0000-0000-000000000001';
delete from auth.users where id='10000000-0000-0000-0000-000000000001';

do $$
begin
 if (select count(*) from public.teacher_learner_conversations where id='20000000-0000-0000-0000-000000000001')<>1 then
   raise exception 'teacher departure deleted the shared conversation';
 end if;
 if (select count(*) from public.teacher_learner_messages where conversation_id='20000000-0000-0000-0000-000000000001')<>2 then
   raise exception 'teacher departure deleted shared messages';
 end if;
 if (select teacher_id from public.teacher_learner_conversations where id='20000000-0000-0000-0000-000000000001') is not null
    or (select teacher_label from public.teacher_learner_conversations where id='20000000-0000-0000-0000-000000000001')<>'Former teacher' then
   raise exception 'teacher identity was not neutralised';
 end if;
 if not exists(select 1 from public.teacher_learner_messages where id='30000000-0000-0000-0000-000000000001' and sender_id is null and sender_label='Former teacher') then
   raise exception 'departed sender attribution was not neutralised';
 end if;
 if not exists(select 1 from public.teacher_learner_conversations where id='20000000-0000-0000-0000-000000000001' and learner_id='10000000-0000-0000-0000-000000000002') then
   raise exception 'remaining learner lost participant access anchor';
 end if;
 if not exists(select 1 from public.teacher_learner_conversations where id='20000000-0000-0000-0000-000000000002' and teacher_id='10000000-0000-0000-0000-000000000003') then
   raise exception 'unrelated C-D conversation changed';
 end if;
end $$;

-- Learner B leaves: preserve the same thread for the surviving teacher.
update public.teacher_learner_conversations
set learner_id=null,learner_label='Former learner'
where learner_id='10000000-0000-0000-0000-000000000002';
update public.teacher_learner_messages
set sender_id=null,sender_label='Former learner'
where sender_id='10000000-0000-0000-0000-000000000002';
delete from auth.users where id='10000000-0000-0000-0000-000000000002';

do $$
begin
 if (select count(*) from public.teacher_learner_messages where conversation_id='20000000-0000-0000-0000-000000000001')<>2 then
   raise exception 'learner departure deleted shared messages';
 end if;
 if not exists(select 1 from public.teacher_learner_conversations where id='20000000-0000-0000-0000-000000000001' and learner_id is null and learner_label='Former learner') then
   raise exception 'learner identity was not neutralised';
 end if;
 if not exists(select 1 from public.teacher_learner_messages where id='30000000-0000-0000-0000-000000000002' and sender_id is null and sender_label='Former learner') then
   raise exception 'departed learner sender attribution was not neutralised';
 end if;
end $$;

-- Attendance is institutional history. Departure of a marker and a learner
-- must not erase the session or another learner's attendance.
insert into public.school_attendance_sessions
 (id,created_by,updated_by,attendance_date)
values ('40000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000005','10000000-0000-0000-0000-000000000005',date '2026-12-20');
insert into public.school_attendance_records
 (id,session_id,learner_id,marked_by,attendance_status,note)
values
 ('50000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000004','10000000-0000-0000-0000-000000000005','present',''),
 ('50000000-0000-0000-0000-000000000002','40000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000003','10000000-0000-0000-0000-000000000005','absent','');

update public.school_attendance_sessions
set created_by=null,updated_by=null,
    created_by_label='Former school staff',updated_by_label='Former school staff'
where created_by='10000000-0000-0000-0000-000000000005'
   or updated_by='10000000-0000-0000-0000-000000000005';
update public.school_attendance_records
set marked_by=null,marked_by_label='Former school staff'
where marked_by='10000000-0000-0000-0000-000000000005';
update public.school_attendance_records
set learner_id=null,learner_label='Former learner'
where learner_id='10000000-0000-0000-0000-000000000003';
delete from auth.users where id='10000000-0000-0000-0000-000000000005';

do $$
begin
 if (select count(*) from public.school_attendance_sessions where id='40000000-0000-0000-0000-000000000001')<>1 then
   raise exception 'staff departure deleted attendance session';
 end if;
 if (select count(*) from public.school_attendance_records where session_id='40000000-0000-0000-0000-000000000001')<>2 then
   raise exception 'staff departure deleted attendance records';
 end if;
 if not exists(select 1 from public.school_attendance_records where id='50000000-0000-0000-0000-000000000001' and learner_id='10000000-0000-0000-0000-000000000004' and attendance_status='present') then
   raise exception 'unrelated learner attendance was altered';
 end if;
 if not exists(select 1 from public.school_attendance_records where id='50000000-0000-0000-0000-000000000002' and learner_id is null and learner_label='Former learner' and marked_by is null and marked_by_label='Former school staff' and attendance_status='absent') then
   raise exception 'departed learner attendance was not retained with neutral attribution';
 end if;
end $$;

select 'account_deletion_shared_record_retention_contract: PASS' as result;
