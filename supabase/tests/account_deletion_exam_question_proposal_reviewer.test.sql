\set ON_ERROR_STOP on
insert into auth.users(id) values
 ('30000000-0000-0000-0000-000000000001'),
 ('30000000-0000-0000-0000-000000000002');

insert into public.exam_question_topic_proposals
  (id,question_id,proposed_topic_id,evidence,source,status,reviewer_id,reviewed_at)
values
 ('40000000-0000-0000-0000-000000000001','50000000-0000-0000-0000-000000000001',
  'algebra','Evidence text retained for review audit','human-review','approved',
  '30000000-0000-0000-0000-000000000001',now()),
 ('40000000-0000-0000-0000-000000000002','50000000-0000-0000-0000-000000000002',
  'geometry','Independent evidence','human-review','approved',
  '30000000-0000-0000-0000-000000000002',now());

delete from auth.users where id='30000000-0000-0000-0000-000000000001';

do $$
begin
 if not exists (
   select 1 from public.exam_question_topic_proposals
   where id='40000000-0000-0000-0000-000000000001'
     and reviewer_id is null
     and status='approved'
     and evidence='Evidence text retained for review audit'
     and reviewed_at is not null
 ) then raise exception 'proposal or review evidence was not retained with reviewer identity cleared'; end if;
 if not exists (
   select 1 from public.exam_question_topic_proposals
   where id='40000000-0000-0000-0000-000000000002'
     and reviewer_id='30000000-0000-0000-0000-000000000002'
 ) then raise exception 'unrelated reviewer attribution was altered'; end if;
end $$;

select 'account_deletion_exam_question_proposal_reviewer_retention_contract: PASS' as result;
