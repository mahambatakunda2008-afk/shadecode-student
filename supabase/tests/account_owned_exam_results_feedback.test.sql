\\set ON_ERROR_STOP on
insert into auth.users(id) values
 ('70000000-0000-0000-0000-000000000001'),
 ('70000000-0000-0000-0000-000000000002');

insert into public.exam_results
 (id,user_id,subject,topic,difficulty,score,total_questions,correct_answers,weak_areas,time_taken,attempt_id)
values
 ('71000000-0000-0000-0000-000000000001','70000000-0000-0000-0000-000000000001','Mathematics','Algebra','medium',8,10,8,array['quadratics'],420,'attempt-a'),
 ('71000000-0000-0000-0000-000000000002','70000000-0000-0000-0000-000000000002','Physics','Forces','hard',9,10,9,array['vectors'],510,'attempt-b');

insert into public.feedback(id,user_id,type,message)
values
 ('72000000-0000-0000-0000-000000000001','70000000-0000-0000-0000-000000000001','support','Synthetic private feedback for account A'),
 ('72000000-0000-0000-0000-000000000002','70000000-0000-0000-0000-000000000002','suggestion','Independent feedback from account B');

delete from auth.users where id='70000000-0000-0000-0000-000000000001';

do $$
begin
 if exists (select 1 from public.exam_results where user_id='70000000-0000-0000-0000-000000000001') then
   raise exception 'Departing account exam history was not erased';
 end if;
 if exists (select 1 from public.feedback where user_id='70000000-0000-0000-0000-000000000001') then
   raise exception 'Departing account raw feedback was not erased';
 end if;
 if not exists (
   select 1 from public.exam_results
   where id='71000000-0000-0000-0000-000000000002'
     and user_id='70000000-0000-0000-0000-000000000002'
     and score=9 and attempt_id='attempt-b'
 ) then raise exception 'Unrelated account exam history was altered'; end if;
 if not exists (
   select 1 from public.feedback
   where id='72000000-0000-0000-0000-000000000002'
     and user_id='70000000-0000-0000-0000-000000000002'
     and message='Independent feedback from account B'
 ) then raise exception 'Unrelated account feedback was altered'; end if;
end $$;

select 'account_owned_exam_results_feedback_cascade_contract: PASS' as result;
