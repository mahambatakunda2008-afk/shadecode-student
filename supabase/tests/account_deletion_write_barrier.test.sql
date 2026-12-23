\set ON_ERROR_STOP on

-- Row triggers cannot intercept TRUNCATE. The migration must revoke it from
-- client and service roles on every table in the guarded tranche.
do $barrier$
declare
  v_table text;
begin
  foreach v_table in array array['tasks','subjects','learn_lessons','projects','project_evidence','project_milestones','focus_sessions','cortex_events','topic_mastery','canonical_learning_projection_ledger','learner_curriculum_objective_progress','recommendation_cache_versions','recommendation_cache_invalidation_events','learner_curriculum_assessment_attempts','lesson_activity_events','lesson_notes','lesson_quiz_attempts','generated_lessons','learner_baseline_attempts','lesson_prerequisites','learner_baseline_response_operations','cortex_verify_intervention_assessment_links','cortex_verify_intervention_receipts','native_lesson_changes','academic_contexts','daily_focus','study_plans','cortex_memory','user_cortex','learning_events','learning_signals','learner_brain_events','user_careers','user_past_paper_state','user_question_attempts','user_saved_questions','paper_learning_attempts','paper_learning_sessions','paper_learning_transfer_questions','exam_submission_ledger','exam_result_questions','native_exam_attempts','native_exam_papers','cortex_generation_jobs','native_ai_generation_limits','app_notifications','push_device_tokens','notification_preferences','user_achievements','revision_queue','revisions','learning_paths','platform_channel_identities','platform_channel_link_codes','user_profiles','insights','primary_activity_progress','lesson_votes','exam_logs','generated_course_drafts','sync_revisions','exam_mastery_projection_ledger','cortex_insights','study_topics','timetable','daily_challenges','exams','exam_results','ai_usage_logs','export_logs','feedback','survey_responses','traction_events','insights_archive','challenge_attempts','platform_channel_message_receipts','ai_anomalies','achievements','experiment_assignments','generated_course_approvals','curriculum_verification_events','content_reviews','exam_question_topic_proposals']
  loop
    if has_table_privilege('anon','public.'||v_table,'TRUNCATE')
      or has_table_privilege('authenticated','public.'||v_table,'TRUNCATE')
      or has_table_privilege('service_role','public.'||v_table,'TRUNCATE') then
      raise exception 'TRUNCATE privilege remains on %',v_table;
    end if;
  end loop;
  if exists (
    select 1
    from pg_default_acl d
    cross join lateral aclexplode(d.defaclacl) a
    join pg_roles grantee on grantee.oid=a.grantee
    where d.defaclobjtype='r'
      and d.defaclnamespace='public'::regnamespace
      and grantee.rolname in ('anon','authenticated','service_role')
      and a.privilege_type='TRUNCATE'
  ) then
    raise exception 'A public-schema default privilege still grants TRUNCATE';
  end if;
end $barrier$;

do $barrier$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname='public' and tablename='ai_anomalies'
      and policyname='Admins can manage ai_anomalies'
      and qual ilike '%has_role%'
      and with_check ilike '%has_role%'
  ) then
    raise exception 'ai_anomalies admin-only RLS policy was not repaired';
  end if;
end $barrier$;

do $barrier$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname='public' and tablename='experiment_assignments'
      and policyname='users can create own experiment assignments'
      and with_check ilike '%user_id = auth.uid()%'
      and with_check not ilike '%is null%'
  ) then raise exception 'Experiment assignment policy still permits authenticated ownerless rows'; end if;
end $barrier$;

-- Active authenticated direct writes remain available for the signed-in owner.
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
select set_config('request.jwt.claim.role','authenticated',false);
update public.profiles set xp=25,level=1,subjects=array['Mathematics'] where id='10000000-0000-0000-0000-000000000001';
insert into public.tasks values('20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','Active task',false);
insert into public.subjects values('24000000-0000-0000-0000-000000000010','10000000-0000-0000-0000-000000000001','Active subject');
insert into public.learn_lessons(id,user_id,subject_id,title) values
  ('25000000-0000-0000-0000-000000000010','10000000-0000-0000-0000-000000000001','24000000-0000-0000-0000-000000000010','Active lesson to delete'),
  ('25000000-0000-0000-0000-000000000011','10000000-0000-0000-0000-000000000001','24000000-0000-0000-0000-000000000010','Frozen cleanup lesson');
delete from public.learn_lessons where id='25000000-0000-0000-0000-000000000010';
do $barrier$ begin
  if not exists(select 1 from public.native_lesson_changes where lesson_id='25000000-0000-0000-0000-000000000010' and deleted=true) then
    raise exception 'Active lesson delete did not preserve normal native change notification';
  end if;
end $barrier$;
insert into public.projects values('21000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','Active project');
insert into public.focus_sessions values('22000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001',25);
insert into public.cortex_events values('23000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','study.started','{}');
insert into public.cortex_insights(id,user_id,insight) values('54000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','Active insight');
insert into public.study_topics(id,user_id,subject,topic) values('54000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000001','Math','Algebra');
insert into public.timetable(id,user_id,subject,start_time,end_time) values('54000000-0000-0000-0000-000000000003','10000000-0000-0000-0000-000000000001','Physics','08:00','09:00');
insert into public.daily_challenges(id,user_id,title) values('54000000-0000-0000-0000-000000000004','10000000-0000-0000-0000-000000000001','Active challenge');
insert into public.exams(id,user_id,subject) values('54000000-0000-0000-0000-000000000005','10000000-0000-0000-0000-000000000001','Computer Science');
insert into public.exam_results(id,user_id,subject,attempt_id,score) values('54000000-0000-0000-0000-000000000006','10000000-0000-0000-0000-000000000001','Math','attempt-A',80);
insert into public.export_logs(id,user_id,export_type,source_id,format,metadata) values('54000000-0000-0000-0000-000000000007','10000000-0000-0000-0000-000000000001','results','result-A','json','{"personal":true}');
insert into public.feedback(id,user_id,type,message) values('54000000-0000-0000-0000-000000000008','10000000-0000-0000-0000-000000000001','product','Private feedback A');
insert into public.survey_responses(id,survey_id,user_id,anonymous_id,answers) values('54000000-0000-0000-0000-000000000009','55000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','browser-A','{"answer":"A private answer"}');
insert into public.achievements(id,user_id,title) values('57000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000001','First lesson');
insert into public.experiment_assignments(id,experiment_id,user_id,anonymous_id,variant) values('57000000-0000-0000-0000-000000000003','57000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001',null,'A');
select set_config('request.jwt.claim.sub','',false);
select set_config('request.jwt.claim.role','anon',false);
insert into public.feedback(id,user_id,type,message) values('54000000-0000-0000-0000-000000000015',null,'product','Anonymous feedback');
insert into public.exam_results(id,user_id,subject,attempt_id,score) values('54000000-0000-0000-0000-000000000016',null,'Math','anonymous-attempt',50);
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000004',false);
select set_config('request.jwt.claim.role','authenticated',false);
set role authenticated;
insert into public.ai_anomalies(id,user_id,description) values('54000000-0000-0000-0000-000000000014','10000000-0000-0000-0000-000000000001','Per-user anomaly description');
reset role;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',false);
set role authenticated;
do $barrier$
declare v_rejected boolean:=false;
begin
  begin
    insert into public.ai_anomalies(id,user_id,description) values('54000000-0000-0000-0000-000000000024','10000000-0000-0000-0000-000000000001','Non-admin write');
  exception when others then v_rejected:=true;
  end;
  if not v_rejected then raise exception 'Non-admin was able to write ai_anomalies'; end if;
end $barrier$;
reset role;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
select set_config('request.jwt.claim.role','authenticated',false);

insert into public.topic_mastery(id,user_id) values('28000000-0000-0000-0000-000000000010','10000000-0000-0000-0000-000000000001');
insert into public.daily_focus(id,user_id) values('43000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001');
insert into public.user_profiles(id,user_id) values('43000000-0000-0000-0000-000000000003','10000000-0000-0000-0000-000000000001');
insert into public.learning_events(id,user_id) values('43000000-0000-0000-0000-000000000005','10000000-0000-0000-0000-000000000001');
insert into public.revisions(id,user_id,payload) values('43000000-0000-0000-0000-000000000006','10000000-0000-0000-0000-000000000001','{"content":"private revision A"}');
insert into public.user_careers(id,user_id,payload) values('43000000-0000-0000-0000-000000000007','10000000-0000-0000-0000-000000000001','{"career":"A"}');
insert into public.user_cortex(id,user_id,payload) values('43000000-0000-0000-0000-000000000008','10000000-0000-0000-0000-000000000001','{"xp":100}');
insert into public.lesson_votes(id,user_id,lesson_id,helpful) values('51000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','50000000-0000-0000-0000-000000000001',true);
do $barrier$ begin if (select helpful_up from public.lesson_library where id='50000000-0000-0000-0000-000000000001') <> 1 then raise exception 'Active lesson vote did not update shared aggregate'; end if; end $barrier$;

-- exam_logs is service-role-only and stores UUID identities as text.
select set_config('request.jwt.claim.sub','',false);
select set_config('request.jwt.claim.role','service_role',false);
insert into public.exam_logs(id,user_id) values('52000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001');
insert into public.ai_usage_logs(id,user_id,session_id,request_metadata,response_metadata) values('54000000-0000-0000-0000-000000000010','10000000-0000-0000-0000-000000000001','session-A','{"prompt":"private prompt"}','{"response":"private response"}');
insert into public.exam_logs(id,user_id) values('52000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000001');
insert into public.traction_events(id,user_id,anonymous_id,session_id,name,path,properties,client_event_id) values('54000000-0000-0000-0000-000000000011','10000000-0000-0000-0000-000000000001','anon-A','session-A','lesson.opened','/learn','{"private":true}','event-A');
insert into public.insights_archive(id,user_id,title,content,metadata) values('54000000-0000-0000-0000-000000000012','10000000-0000-0000-0000-000000000001','Private insight','Archive content','{"secret":true}');
insert into public.challenge_attempts(id,user_id,user_name,percentage) values('54000000-0000-0000-0000-000000000013','10000000-0000-0000-0000-000000000001','Learner A',88);
insert into public.challenges(id,challenger_id,challenger_name,subject) values('54200000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','Learner A','Mathematics');
insert into public.generated_course_drafts(id,user_id,draft,approved_by) values
 ('58000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','{"topic":"private A course"}','10000000-0000-0000-0000-000000000002'),
 ('58000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000002','{"topic":"B course"}','10000000-0000-0000-0000-000000000001');
insert into public.generated_course_approvals(id,draft_id,approved_by,notes) values
 ('58100000-0000-0000-0000-000000000001','58000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000002','{"review":"A draft"}'),
 ('58100000-0000-0000-0000-000000000002','58000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000001','{"review":"A approved B draft"}'),
 ('58100000-0000-0000-0000-000000000003','58000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000002','{"review":"B own approval"}');
insert into public.teacher_invites(id,code_hash,note,created_by,expires_at,used_by,used_at) values
 ('58800000-0000-0000-0000-000000000001','invite-A','A invite','10000000-0000-0000-0000-000000000001',now()+interval '1 day','10000000-0000-0000-0000-000000000002',now()),
 ('58800000-0000-0000-0000-000000000002','invite-B','B invite','10000000-0000-0000-0000-000000000002',now()+interval '1 day','10000000-0000-0000-0000-000000000001',now());
insert into public.content_reviews(id,question_id,bank,verdict,note,reviewer_id) values
 ('58400000-0000-0000-0000-000000000001','question-A','math','approved','A review note','10000000-0000-0000-0000-000000000001'),
 ('58400000-0000-0000-0000-000000000002','question-B','math','approved','B review note','10000000-0000-0000-0000-000000000002');
insert into public.exam_question_topic_proposals(id,question_id,proposed_topic_id,evidence,source,status,reviewer_id) values
 ('58500000-0000-0000-0000-000000000001','58600000-0000-0000-0000-000000000001','topic-A','A evidence','manual','accepted','10000000-0000-0000-0000-000000000001'),
 ('58500000-0000-0000-0000-000000000002','58600000-0000-0000-0000-000000000002','topic-B','B evidence','manual','accepted','10000000-0000-0000-0000-000000000002');
insert into public.curriculum_verification_events(id,action,reviewer_id,notes,evidence) values
 ('58200000-0000-0000-0000-000000000001','verified','10000000-0000-0000-0000-000000000001','A reviewer note','{"evidence":"curriculum"}'),
 ('58200000-0000-0000-0000-000000000002','reviewed','10000000-0000-0000-0000-000000000002','B reviewer note','{"evidence":"curriculum"}');
insert into public.platform_channel_identities(id,user_id,channel,external_user_id,role,status) values
 ('56000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','whatsapp','external-A','student','active');
insert into public.platform_channel_link_codes(id,user_id,channel,role,code_digest,expires_at) values
 ('56100000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','whatsapp','student','digest-A',now()+interval '10 minutes');
insert into public.platform_channel_message_receipts(id,channel,external_message_id,external_user_id,phone_number_id,response_text,status)
 values('56200000-0000-0000-0000-000000000001','whatsapp','message-A','external-A','phone-id','A private WhatsApp response','completed');
do $barrier$ begin
 if not exists(select 1 from public.platform_channel_message_receipts where id='56200000-0000-0000-0000-000000000001' and user_id='10000000-0000-0000-0000-000000000001') then
   raise exception 'Linked WhatsApp receipt was not associated with its account';
 end if;
end $barrier$;
insert into public.platform_channel_message_receipts(id,channel,external_message_id,external_user_id,phone_number_id,response_text,status)
 values('56200000-0000-0000-0000-000000000003','whatsapp','message-unlinked','external-unlinked','phone-id','Unlinked response','completed');
-- A receipt claimed before the external identity is linked becomes attributable
-- when the webhook later updates it after a successful link-code exchange.
insert into public.platform_channel_message_receipts(id,channel,external_message_id,external_user_id,phone_number_id,status)
 values('56200000-0000-0000-0000-000000000002','whatsapp','message-B','external-B','phone-id','processing');
insert into public.platform_channel_identities(id,user_id,channel,external_user_id,role,status) values
 ('56000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000002','whatsapp','external-B','student','active');
insert into public.platform_channel_link_codes(id,user_id,channel,role,code_digest,expires_at) values
 ('56100000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000002','whatsapp','student','digest-B',now()+interval '10 minutes');
update public.platform_channel_message_receipts set status='completed',response_text='B response' where id='56200000-0000-0000-0000-000000000002';
do $barrier$ begin
 if not exists(select 1 from public.platform_channel_message_receipts where id='56200000-0000-0000-0000-000000000002' and user_id='10000000-0000-0000-0000-000000000002') then
   raise exception 'Pre-link WhatsApp receipt was not attributed after link';
 end if;
end $barrier$;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
select set_config('request.jwt.claim.role','authenticated',false);

-- Seed shared relationship rows and role history before freezing A.
select set_config('request.jwt.claim.sub','',false);
select set_config('request.jwt.claim.role','service_role',false);
-- Keep a pre-existing generation job so the frozen-account test exercises
-- asynchronous checkpoint/reconciliation UPDATE and cleanup DELETE paths too.
insert into public.cortex_generation_jobs(id,user_id) values
 ('0286f900-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000001');
-- Seed an event before freeze so service-role cleanup/update paths are tested too.
insert into public.learner_brain_events(id,user_id) values
 ('0286f900-0000-0000-0000-000000000003','10000000-0000-0000-0000-000000000001');
insert into public.roles(id,name) values
 ('59000000-0000-0000-0000-000000000001','student'),
 ('59000000-0000-0000-0000-000000000002','admin'),
 ('59000000-0000-0000-0000-000000000003','teacher');

-- The teacher-review and admin-invite routes use an authenticated Supabase
-- client. Confirm these writes remain valid through the lifecycle trigger.
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000004',false);
select set_config('request.jwt.claim.role','authenticated',false);
insert into public.content_reviews(id,question_id,bank,verdict,reviewer_id)
values('58400000-0000-0000-0000-000000000004','question-admin','math','correct','10000000-0000-0000-0000-000000000004');
insert into public.teacher_invites(id,code_hash,created_by,expires_at)
values('58800000-0000-0000-0000-000000000004','invite-admin','10000000-0000-0000-0000-000000000004',now()+interval '1 day');
select set_config('request.jwt.claim.sub','',false);
select set_config('request.jwt.claim.role','service_role',false);
insert into public.platform_institutions(id) values
 ('59100000-0000-0000-0000-000000000001'),
 ('59100000-0000-0000-0000-000000000002');
insert into public.platform_groups(id,institution_id) values
 ('59200000-0000-0000-0000-000000000001','59100000-0000-0000-0000-000000000001'),
 ('59200000-0000-0000-0000-000000000002','59100000-0000-0000-0000-000000000002');
insert into public.school_announcements(id) values
 ('59300000-0000-0000-0000-000000000001'),
 ('59300000-0000-0000-0000-000000000002');
insert into public.platform_institution_members(institution_id,user_id,membership_role,status) values
 ('59100000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','student','active'),
 ('59100000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000002','student','active');
insert into public.platform_group_members(group_id,user_id,membership_role,status) values
 ('59200000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','student','active'),
 ('59200000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000002','student','active');
insert into public.school_announcement_recipients(announcement_id,user_id) values
 ('59300000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001'),
 ('59300000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000002');
insert into public.user_roles(user_id,role_id,assigned_by) values
 ('10000000-0000-0000-0000-000000000001','59000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000002'),
 ('10000000-0000-0000-0000-000000000001','59000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000002'),
 ('10000000-0000-0000-0000-000000000002','59000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001'),
 ('10000000-0000-0000-0000-000000000004','59000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000002');
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
select set_config('request.jwt.claim.role','authenticated',false);

-- Freeze A, then prove all operation types are rejected across the first-tranche tables.
select public.freeze_account_for_deletion('10000000-0000-0000-0000-000000000001');
do $barrier$
declare v_failed boolean:=false;
begin
  begin
    perform public.lock_active_account_for_write();
  exception when others then
    if sqlerrm='Account is frozen' then v_failed:=true; else raise; end if;
  end;
  if not v_failed then raise exception 'Frozen account write-lock helper did not reject A'; end if;
end $barrier$;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',false);
select public.lock_active_account_for_write();
do $barrier$
declare v_failed boolean:=false;
begin
  begin
    perform public.lock_active_account_pair_for_write('10000000-0000-0000-0000-000000000001');
  exception when others then
    if sqlerrm='Account is frozen' then v_failed:=true; else raise; end if;
  end;
  if not v_failed then raise exception 'Active actor was allowed to create a shared conversation with a frozen participant'; end if;
end $barrier$;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);

-- All shared school/institution mutation RPCs must enter through the same actor lock.
do $barrier$
declare v_count integer;
begin
  select count(*) into v_count
  from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='public'
    and p.proname = any(array[
      'create_institution_group','create_school_institution','set_institution_group_member',
      'set_institution_member','publish_school_announcement','save_school_attendance',
      'mark_teacher_learner_messages_read','redeem_teacher_invite'
    ])
    and pg_get_functiondef(p.oid) like '%perform public.lock_active_account_for_write()%';
  if v_count<>8 then raise exception 'Expected eight shared write RPCs to use the single-account lifecycle lock, found %',v_count; end if;
  if pg_get_functiondef('public.start_teacher_learner_conversation(uuid,uuid,uuid,text,text,text,text,text)'::regprocedure)
       not like '%lock_active_account_pair_for_write(p_learner_id)%' then
    raise exception 'Conversation creation does not lock the learner participant';
  end if;
  if pg_get_functiondef('public.reply_teacher_learner_conversation(uuid,text,text,text)'::regprocedure)
       not like '%lock_active_account_pair_for_write(%' then
    raise exception 'Conversation reply does not lock both participants';
  end if;
end $barrier$;

-- Exercise the real conversation reply RPC, not only its source text.
-- A is frozen. Replies in an A/B conversation must fail for either participant,
-- while B must still be able to reply in a separate B/C conversation.
reset role;
insert into public.teacher_learner_conversations
  (id,teacher_id,learner_id,subject,topic,status)
values
  ('59400000-0000-0000-0000-000000000001',
   '10000000-0000-0000-0000-000000000001',
   '10000000-0000-0000-0000-000000000002','Mathematics','A/B frozen pair','open'),
  ('59400000-0000-0000-0000-000000000002',
   '10000000-0000-0000-0000-000000000002',
   '10000000-0000-0000-0000-000000000003','Physics','B/C active pair','open');

select set_config('request.jwt.claim.role','authenticated',false);
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
set role authenticated;
do $barrier$
declare v_rejected boolean:=false;
begin
  begin
    perform public.reply_teacher_learner_conversation(
      '59400000-0000-0000-0000-000000000001','A must not reply after freeze'
    );
  exception when others then
    if sqlerrm='Account is frozen' then v_rejected:=true; else raise; end if;
  end;
  if not v_rejected then raise exception 'Frozen participant A was allowed to reply'; end if;
end
$barrier$;

select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',false);
do $barrier$
declare v_rejected boolean:=false;
begin
  begin
    perform public.reply_teacher_learner_conversation(
      '59400000-0000-0000-0000-000000000001','B must not reply into frozen A history'
    );
  exception when others then
    if sqlerrm='Account is frozen' then v_rejected:=true; else raise; end if;
  end;
  if not v_rejected then raise exception 'Active participant B was allowed to write into frozen A conversation'; end if;

  perform public.reply_teacher_learner_conversation(
    '59400000-0000-0000-0000-000000000002','B can still reply in active B/C conversation'
  );
end
$barrier$;
reset role;
do $barrier$
begin
  if (select count(*) from public.teacher_learner_messages
      where conversation_id='59400000-0000-0000-0000-000000000001')<>0 then
    raise exception 'A/B frozen conversation received a new message';
  end if;
  if (select count(*) from public.teacher_learner_messages
      where conversation_id='59400000-0000-0000-0000-000000000002'
        and sender_id='10000000-0000-0000-0000-000000000002'
        and body='B can still reply in active B/C conversation')<>1 then
    raise exception 'Active B/C conversation reply was not persisted';
  end if;
end
$barrier$;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);

-- Service-role writers cannot recreate a frozen account's relationship rows.
select set_config('request.jwt.claim.sub','',false);
select set_config('request.jwt.claim.role','service_role',false);
do $barrier$
declare v_failed integer:=0;
begin
  begin
    insert into public.platform_institution_members(institution_id,user_id,membership_role,status)
    values('59100000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000001','student','active');
  exception when others then if sqlerrm='Account is frozen' then v_failed:=v_failed+1; else raise; end if; end;
  begin
    insert into public.platform_group_members(group_id,user_id,membership_role,status)
    values('59200000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000001','student','active');
  exception when others then if sqlerrm='Account is frozen' then v_failed:=v_failed+1; else raise; end if; end;
  insert into public.school_announcement_recipients(announcement_id,user_id)
  values('59300000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000001');
  if v_failed<>2 then raise exception 'Expected two frozen membership write rejections, got %',v_failed; end if;
  if exists(select 1 from public.school_announcement_recipients where announcement_id='59300000-0000-0000-0000-000000000002' and user_id='10000000-0000-0000-0000-000000000001') then
    raise exception 'Frozen account was added as an announcement recipient';
  end if;
end $barrier$;

-- Both a frozen target and a frozen admin actor are blocked from role grants.
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000004',false);
select set_config('request.jwt.claim.role','authenticated',false);
set role authenticated;
do $barrier$
declare v_failed integer:=0;
begin
  begin
    insert into public.user_roles(user_id,role_id,assigned_by)
    values('10000000-0000-0000-0000-000000000001','59000000-0000-0000-0000-000000000003','10000000-0000-0000-0000-000000000004');
  exception when others then if sqlerrm='Account is frozen' then v_failed:=v_failed+1; else raise; end if; end;
  if v_failed<>1 then raise exception 'Frozen role recipient was not blocked'; end if;
end $barrier$;
reset role;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
set role authenticated;
do $barrier$
begin
  begin
    insert into public.user_roles(user_id,role_id,assigned_by)
    values('10000000-0000-0000-0000-000000000002','59000000-0000-0000-0000-000000000003','10000000-0000-0000-0000-000000000001');
    raise exception 'Frozen role assigner unexpectedly succeeded';
  exception when others then
    if sqlerrm<>'Account is frozen' then raise; end if;
  end;
end $barrier$;
reset role;
select set_config('request.jwt.claim.sub','',false);
select set_config('request.jwt.claim.role','service_role',false);
do $barrier$
declare v_rejected boolean:=false;
begin
  begin
    update public.profiles set xp=xp+50 where id='10000000-0000-0000-0000-000000000001';
    raise exception 'Frozen authenticated profile update unexpectedly succeeded';
  exception when others then
    if sqlerrm='Account is frozen' then v_rejected:=true; else raise; end if;
  end;
  if not v_rejected then raise exception 'Frozen authenticated profile update was not rejected'; end if;
end $barrier$;
do $barrier$
declare
  v_failed integer := 0;
begin
  begin
    update public.cortex_generation_jobs set payload='{"checkpoint":"late"}'::jsonb
    where id='0286f900-0000-0000-0000-000000000002';
  exception when others then if sqlerrm='Account is frozen' then v_failed:=v_failed+1; else raise; end if; end;
  begin
    delete from public.cortex_generation_jobs where id='0286f900-0000-0000-0000-000000000002';
  exception when others then if sqlerrm='Account is frozen' then v_failed:=v_failed+1; else raise; end if; end;
  if v_failed<>2 then raise exception 'Frozen Cortex generation job UPDATE/DELETE paths were not both blocked, got %',v_failed; end if;
  v_failed:=0;
  begin
    update public.learner_brain_events set payload='{"checkpoint":"late"}'::jsonb
    where id='0286f900-0000-0000-0000-000000000003';
  exception when others then if sqlerrm='Account is frozen' then v_failed:=v_failed+1; else raise; end if; end;
  begin
    delete from public.learner_brain_events where id='0286f900-0000-0000-0000-000000000003';
  exception when others then if sqlerrm='Account is frozen' then v_failed:=v_failed+1; else raise; end if; end;
  if v_failed<>2 then raise exception 'Frozen learner brain event UPDATE/DELETE paths were not both blocked, got %',v_failed; end if;
  v_failed:=0;
  begin
    insert into public.tasks values('20000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000001','Late task',false);
  exception when others then if sqlerrm='Account is frozen' then v_failed:=v_failed+1; else raise; end if; end;
  begin
    update public.projects set title='Changed after freeze' where id='21000000-0000-0000-0000-000000000001';
  exception when others then if sqlerrm='Account is frozen' then v_failed:=v_failed+1; else raise; end if; end;
  begin
    delete from public.focus_sessions where id='22000000-0000-0000-0000-000000000001';
  exception when others then if sqlerrm='Account is frozen' then v_failed:=v_failed+1; else raise; end if; end;
  begin
    insert into public.cortex_events values('23000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000001','study.completed','{}');
  exception when others then if sqlerrm='Account is frozen' then v_failed:=v_failed+1; else raise; end if; end;
  begin
    insert into public.subjects values('24000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','Late subject');
  exception when others then if sqlerrm='Account is frozen' then v_failed:=v_failed+1; else raise; end if; end;
  begin
    insert into public.learn_lessons values('25000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001',null,'Late lesson',0);
  exception when others then if sqlerrm='Account is frozen' then v_failed:=v_failed+1; else raise; end if; end;
  begin
    insert into public.project_evidence values('26000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001',null,'Late evidence');
  exception when others then if sqlerrm='Account is frozen' then v_failed:=v_failed+1; else raise; end if; end;
  begin
    insert into public.project_milestones values('27000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001',null,'Late milestone');
  exception when others then if sqlerrm='Account is frozen' then v_failed:=v_failed+1; else raise; end if; end;
  begin
    insert into public.topic_mastery(id,user_id) values('28000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001');
  exception when others then if sqlerrm='Account is frozen' then v_failed:=v_failed+1; else raise; end if; end;
  begin
    insert into public.canonical_learning_projection_ledger(id,user_id) values('29000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001');
  exception when others then if sqlerrm='Account is frozen' then v_failed:=v_failed+1; else raise; end if; end;
  begin
    insert into public.learner_curriculum_objective_progress(id,user_id) values('2a000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001');
  exception when others then if sqlerrm='Account is frozen' then v_failed:=v_failed+1; else raise; end if; end;
  begin
    insert into public.recommendation_cache_versions(id,user_id) values('2b000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001');
  exception when others then if sqlerrm='Account is frozen' then v_failed:=v_failed+1; else raise; end if; end;
  begin
    insert into public.recommendation_cache_invalidation_events(id,user_id) values('2c000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001');
  exception when others then if sqlerrm='Account is frozen' then v_failed:=v_failed+1; else raise; end if; end;
  begin
    insert into public.learner_curriculum_assessment_attempts(id,user_id) values('2d000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001');
  exception when others then if sqlerrm='Account is frozen' then v_failed:=v_failed+1; else raise; end if; end;
  begin
    insert into public.lesson_activity_events(id,user_id) values('2e000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001');
  exception when others then if sqlerrm='Account is frozen' then v_failed:=v_failed+1; else raise; end if; end;
  begin
    insert into public.lesson_notes(id,user_id) values('2f000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001');
  exception when others then if sqlerrm='Account is frozen' then v_failed:=v_failed+1; else raise; end if; end;
  begin
    insert into public.lesson_quiz_attempts(id,user_id) values('30000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001');
  exception when others then if sqlerrm='Account is frozen' then v_failed:=v_failed+1; else raise; end if; end;
  begin
    insert into public.generated_lessons(id,user_id) values('generated-a','10000000-0000-0000-0000-000000000001');
  exception when others then if sqlerrm='Account is frozen' then v_failed:=v_failed+1; else raise; end if; end;
  begin
    insert into public.learner_baseline_attempts(id,user_id) values('31000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001');
  exception when others then if sqlerrm='Account is frozen' then v_failed:=v_failed+1; else raise; end if; end;
  begin
    insert into public.learner_baseline_response_operations(id,user_id) values('32000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001');
  exception when others then if sqlerrm='Account is frozen' then v_failed:=v_failed+1; else raise; end if; end;
  begin
    insert into public.cortex_verify_intervention_assessment_links(id,user_id) values('33000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001');
  exception when others then if sqlerrm='Account is frozen' then v_failed:=v_failed+1; else raise; end if; end;
  begin
    insert into public.cortex_verify_intervention_receipts(id,user_id) values('34000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001');
  exception when others then if sqlerrm='Account is frozen' then v_failed:=v_failed+1; else raise; end if; end;
  begin
    insert into public.native_lesson_changes(user_id,subject_id,lesson_id,deleted)
    values('10000000-0000-0000-0000-000000000001','24000000-0000-0000-0000-000000000010','25000000-0000-0000-0000-000000000011',true);
  exception when others then if sqlerrm='Account is frozen' then v_failed:=v_failed+1; else raise; end if; end;
  begin
    insert into public.academic_contexts(id,user_id) values('0280de80-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001');
  exception when others then if sqlerrm='Account is frozen' then v_failed:=v_failed+1; else raise; end if; end;
  begin
    insert into public.daily_focus(id,user_id) values('0280de81-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001');
  exception when others then if sqlerrm='Account is frozen' then v_failed:=v_failed+1; else raise; end if; end;
  begin
    insert into public.study_plans(id,user_id) values('0280de82-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001');
  exception when others then if sqlerrm='Account is frozen' then v_failed:=v_failed+1; else raise; end if; end;
  begin
    insert into public.cortex_memory(id,user_id) values('0280de83-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001');
  exception when others then if sqlerrm='Account is frozen' then v_failed:=v_failed+1; else raise; end if; end;
  begin
    insert into public.user_cortex(id,user_id) values('0280de84-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001');
  exception when others then if sqlerrm='Account is frozen' then v_failed:=v_failed+1; else raise; end if; end;
  begin
    insert into public.learning_events(id,user_id) values('02826520-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001');
  exception when others then if sqlerrm='Account is frozen' then v_failed:=v_failed+1; else raise; end if; end;
  begin
    insert into public.learning_signals(id,user_id) values('02826521-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001');
  exception when others then if sqlerrm='Account is frozen' then v_failed:=v_failed+1; else raise; end if; end;
  begin
    insert into public.learner_brain_events(id,user_id) values('02826522-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001');
  exception when others then if sqlerrm='Account is frozen' then v_failed:=v_failed+1; else raise; end if; end;
  begin
    insert into public.user_careers(id,user_id) values('02826523-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001');
  exception when others then if sqlerrm='Account is frozen' then v_failed:=v_failed+1; else raise; end if; end;
  begin
    insert into public.user_past_paper_state(id,user_id) values('02826524-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001');
  exception when others then if sqlerrm='Account is frozen' then v_failed:=v_failed+1; else raise; end if; end;
  begin
    insert into public.user_question_attempts(id,user_id) values('0283ebc0-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001');
  exception when others then if sqlerrm='Account is frozen' then v_failed:=v_failed+1; else raise; end if; end;
  begin
    insert into public.user_saved_questions(id,user_id) values('0283ebc1-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001');
  exception when others then if sqlerrm='Account is frozen' then v_failed:=v_failed+1; else raise; end if; end;
  begin
    insert into public.paper_learning_attempts(id,user_id) values('0283ebc2-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001');
  exception when others then if sqlerrm='Account is frozen' then v_failed:=v_failed+1; else raise; end if; end;
  begin
    insert into public.paper_learning_sessions(id,user_id) values('0283ebc3-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001');
  exception when others then if sqlerrm='Account is frozen' then v_failed:=v_failed+1; else raise; end if; end;
  begin
    insert into public.paper_learning_transfer_questions(id,user_id) values('0283ebc4-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001');
  exception when others then if sqlerrm='Account is frozen' then v_failed:=v_failed+1; else raise; end if; end;
  begin
    insert into public.exam_submission_ledger(id,user_id) values('02857260-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001');
  exception when others then if sqlerrm='Account is frozen' then v_failed:=v_failed+1; else raise; end if; end;
  begin
    insert into public.exam_result_questions(id,user_id) values('02857261-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001');
  exception when others then if sqlerrm='Account is frozen' then v_failed:=v_failed+1; else raise; end if; end;
  begin
    insert into public.native_exam_attempts(id,user_id) values('02857262-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001');
  exception when others then if sqlerrm='Account is frozen' then v_failed:=v_failed+1; else raise; end if; end;
  begin
    insert into public.native_exam_papers(id,user_id) values('02857263-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001');
  exception when others then if sqlerrm='Account is frozen' then v_failed:=v_failed+1; else raise; end if; end;
  begin
    insert into public.cortex_generation_jobs(id,user_id) values('0286f900-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001');
  exception when others then if sqlerrm='Account is frozen' then v_failed:=v_failed+1; else raise; end if; end;
  begin
    insert into public.native_ai_generation_limits(id,user_id) values('0286f901-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001');
  exception when others then if sqlerrm='Account is frozen' then v_failed:=v_failed+1; else raise; end if; end;
  begin
    insert into public.app_notifications(id,user_id) values('0286f902-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001');
  exception when others then if sqlerrm='Account is frozen' then v_failed:=v_failed+1; else raise; end if; end;
  begin
    insert into public.push_device_tokens(id,user_id) values('0286f903-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001');
  exception when others then if sqlerrm='Account is frozen' then v_failed:=v_failed+1; else raise; end if; end;
  begin
    insert into public.notification_preferences(id,user_id) values('0286f904-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001');
  exception when others then if sqlerrm='Account is frozen' then v_failed:=v_failed+1; else raise; end if; end;
  begin
    insert into public.user_achievements(id,user_id) values('42500000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001');
  exception when others then if sqlerrm='Account is frozen' then v_failed:=v_failed+1; else raise; end if; end;
  begin
    insert into public.revision_queue(id,user_id) values('42500001-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001');
  exception when others then if sqlerrm='Account is frozen' then v_failed:=v_failed+1; else raise; end if; end;
  begin
    insert into public.revisions(id,user_id) values('42500002-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001');
  exception when others then if sqlerrm='Account is frozen' then v_failed:=v_failed+1; else raise; end if; end;
  begin
    insert into public.learning_paths(id,user_id) values('42600000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001');
  exception when others then if sqlerrm='Account is frozen' then v_failed:=v_failed+1; else raise; end if; end;
  begin
    insert into public.platform_channel_identities(id,user_id) values('42600001-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001');
  exception when others then if sqlerrm='Account is frozen' then v_failed:=v_failed+1; else raise; end if; end;
  begin
    insert into public.platform_channel_link_codes(id,user_id) values('42700000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001');
  exception when others then if sqlerrm='Account is frozen' then v_failed:=v_failed+1; else raise; end if; end;
  begin
    insert into public.user_profiles(id,user_id) values('42700001-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001');
  exception when others then if sqlerrm='Account is frozen' then v_failed:=v_failed+1; else raise; end if; end;
  begin
    insert into public.insights(id,user_id) values('42800000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001');
  exception when others then if sqlerrm='Account is frozen' then v_failed:=v_failed+1; else raise; end if; end;
  begin
    insert into public.primary_activity_progress(id,user_id) values('42800001-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001');
  exception when others then if sqlerrm='Account is frozen' then v_failed:=v_failed+1; else raise; end if; end;
  begin
    insert into public.lesson_votes(id,user_id,lesson_id,helpful) values('51000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000001','50000000-0000-0000-0000-000000000001',true);
  exception when others then if sqlerrm='Account is frozen' then v_failed:=v_failed+1; else raise; end if; end;
  begin
    update public.lesson_votes set helpful=false where id='51000000-0000-0000-0000-000000000001';
  exception when others then if sqlerrm='Account is frozen' then v_failed:=v_failed+1; else raise; end if; end;
  begin
    delete from public.lesson_votes where id='51000000-0000-0000-0000-000000000001';
  exception when others then if sqlerrm='Account is frozen' then v_failed:=v_failed+1; else raise; end if; end;
  begin
    insert into public.generated_course_drafts(id,user_id) values('53000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001');
  exception when others then if sqlerrm='Account is frozen' then v_failed:=v_failed+1; else raise; end if; end;
  begin
    insert into public.sync_revisions(id,user_id) values('53000001-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001');
  exception when others then if sqlerrm='Account is frozen' then v_failed:=v_failed+1; else raise; end if; end;
  begin
    insert into public.exam_mastery_projection_ledger(id,user_id) values('53000002-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001');
  exception when others then if sqlerrm='Account is frozen' then v_failed:=v_failed+1; else raise; end if; end;
  begin
    insert into public.cortex_insights(id,user_id,insight) values('54100000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','Late insight');
  exception when others then if sqlerrm='Account is frozen' then v_failed:=v_failed+1; else raise; end if; end;
  begin
    insert into public.study_topics(id,user_id,subject,topic) values('54100000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000001','Math','Late topic');
  exception when others then if sqlerrm='Account is frozen' then v_failed:=v_failed+1; else raise; end if; end;
  begin
    insert into public.timetable(id,user_id,subject,start_time,end_time) values('54100000-0000-0000-0000-000000000003','10000000-0000-0000-0000-000000000001','Physics','10:00','11:00');
  exception when others then if sqlerrm='Account is frozen' then v_failed:=v_failed+1; else raise; end if; end;
  begin
    insert into public.daily_challenges(id,user_id,title) values('54100000-0000-0000-0000-000000000004','10000000-0000-0000-0000-000000000001','Late challenge');
  exception when others then if sqlerrm='Account is frozen' then v_failed:=v_failed+1; else raise; end if; end;
  begin
    insert into public.exams(id,user_id,subject) values('54100000-0000-0000-0000-000000000005','10000000-0000-0000-0000-000000000001','Physics');
  exception when others then if sqlerrm='Account is frozen' then v_failed:=v_failed+1; else raise; end if; end;
  begin
    insert into public.exam_results(id,user_id,subject,attempt_id,score) values('54100000-0000-0000-0000-000000000006','10000000-0000-0000-0000-000000000001','Math','late-A',20);
  exception when others then if sqlerrm='Account is frozen' then v_failed:=v_failed+1; else raise; end if; end;
  begin
    insert into public.export_logs(id,user_id,export_type,source_id,format,metadata) values('54100000-0000-0000-0000-000000000007','10000000-0000-0000-0000-000000000001','results','late-A','json','{}');
  exception when others then if sqlerrm='Account is frozen' then v_failed:=v_failed+1; else raise; end if; end;
  begin
    insert into public.feedback(id,user_id,type,message) values('54100000-0000-0000-0000-000000000008','10000000-0000-0000-0000-000000000001','product','Late feedback');
  exception when others then if sqlerrm='Account is frozen' then v_failed:=v_failed+1; else raise; end if; end;
  begin
    insert into public.survey_responses(id,survey_id,user_id,answers) values('54100000-0000-0000-0000-000000000009','55000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','{}');
  exception when others then if sqlerrm='Account is frozen' then v_failed:=v_failed+1; else raise; end if; end;
  begin
    insert into public.achievements(id,user_id,title) values('57100000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000001','Late achievement');
  exception when others then if sqlerrm='Account is frozen' then v_failed:=v_failed+1; else raise; end if; end;
  begin
    insert into public.experiment_assignments(id,experiment_id,user_id,variant) values('57100000-0000-0000-0000-000000000003','57000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','B');
  exception when others then if sqlerrm='Account is frozen' then v_failed:=v_failed+1; else raise; end if; end;
  if v_failed <> 73 then raise exception 'Expected seventy-three frozen write rejections, got %',v_failed; end if;
end $barrier$;

-- The experiment assignment endpoint cannot use user_id=NULL while signed in.
-- The preceding fixture section deliberately exercises service-role writes;
-- restore a real authenticated request context for this assertion.
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',false);
select set_config('request.jwt.claim.role','authenticated',false);
do $barrier$
begin
  begin
    insert into public.experiment_assignments(id,experiment_id,user_id,anonymous_id,variant) values('57100000-0000-0000-0000-000000000099','57000000-0000-0000-0000-000000000001',null,'anon-session-A','A');
    raise exception 'Authenticated ownerless experiment assignment unexpectedly succeeded';
  exception when others then
    if sqlerrm <> 'Anonymous record cannot be written by an authenticated user' then raise; end if;
  end;
end $barrier$;
select set_config('request.jwt.claim.role','service_role',false);

-- A signed-in user cannot evade lifecycle ownership by submitting an ownerless row.
select set_config('request.jwt.claim.role','authenticated',false);
do $barrier$
begin
  begin
    insert into public.feedback(id,user_id,type,message) values('54100000-0000-0000-0000-000000000099',null,'product','anonymous bypass');
    raise exception 'Authenticated ownerless feedback unexpectedly succeeded';
  exception when others then
    if sqlerrm <> 'Anonymous record cannot be written by an authenticated user' then raise; end if;
  end;
end $barrier$;

-- B is unaffected.
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',false);
insert into public.tasks values('20000000-0000-0000-0000-000000000003','10000000-0000-0000-0000-000000000002','B task',false);
insert into public.achievements(id,user_id,title) values('57000000-0000-0000-0000-000000000004','10000000-0000-0000-0000-000000000002','B achievement');
insert into public.daily_focus(id,user_id,payload) values('43000000-0000-0000-0000-000000000009','10000000-0000-0000-0000-000000000002','{"focus":"B"}');
insert into public.revisions(id,user_id,payload) values('43000000-0000-0000-0000-000000000010','10000000-0000-0000-0000-000000000002','{"content":"B revision"}');
insert into public.user_careers(id,user_id,payload) values('43000000-0000-0000-0000-000000000011','10000000-0000-0000-0000-000000000002','{"career":"B"}');
insert into public.user_cortex(id,user_id,payload) values('43000000-0000-0000-0000-000000000012','10000000-0000-0000-0000-000000000002','{"xp":200}');
insert into public.experiment_assignments(id,experiment_id,user_id,variant) values('57000000-0000-0000-0000-000000000005','57000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000002','B');
do $barrier$ begin
  if not exists(select 1 from public.tasks where id='20000000-0000-0000-0000-000000000003') then raise exception 'Account B was incorrectly blocked'; end if;
end $barrier$;

-- Service-role writes remain available for active account B.
select set_config('request.jwt.claim.sub','',false);
select set_config('request.jwt.claim.role','service_role',false);
insert into public.tasks values('20000000-0000-0000-0000-000000000006','10000000-0000-0000-0000-000000000002','Service-managed B task',false);
insert into public.topic_mastery(id,user_id) values('28000000-0000-0000-0000-000000000011','10000000-0000-0000-0000-000000000002');
insert into public.learning_events(id,user_id) values('43000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000002');
insert into public.app_notifications(id,user_id) values('43000000-0000-0000-0000-000000000004','10000000-0000-0000-0000-000000000002');

insert into public.ai_usage_logs(id,user_id,session_id,request_metadata,response_metadata) values('54000000-0000-0000-0000-000000000020','10000000-0000-0000-0000-000000000002','session-B','{"prompt":"B prompt"}','{"response":"B response"}');
insert into public.traction_events(id,user_id,anonymous_id,session_id,name,path,properties,client_event_id) values('54000000-0000-0000-0000-000000000021','10000000-0000-0000-0000-000000000002','anon-B','session-B','lesson.opened','/learn','{"other":true}','event-B');
insert into public.insights_archive(id,user_id,title,content,metadata) values('54000000-0000-0000-0000-000000000022','10000000-0000-0000-0000-000000000002','B insight','B archive','{}');
insert into public.challenge_attempts(id,user_id,user_name,percentage) values('54000000-0000-0000-0000-000000000023','10000000-0000-0000-0000-000000000002','Learner B',90);


-- An admin may write an anomaly for another active account, but not after that
-- target account has been frozen for deletion.
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000004',false);
select set_config('request.jwt.claim.role','authenticated',false);
set role authenticated;
do $barrier$
begin
  begin
    insert into public.ai_anomalies(id,user_id,description) values('54100000-0000-0000-0000-000000000024','10000000-0000-0000-0000-000000000001','Frozen target');
    raise exception 'Admin anomaly write for frozen account unexpectedly succeeded';
  exception when others then
    if sqlerrm<>'Account is frozen' then raise; end if;
  end;
end $barrier$;
reset role;
select set_config('request.jwt.claim.sub','',false);
select set_config('request.jwt.claim.role','service_role',false);

-- Profile XP awards from service-role application paths must also respect freeze.
do $barrier$
begin
  begin
    update public.profiles set xp=xp+50 where id='10000000-0000-0000-0000-000000000001';
    raise exception 'Frozen service-role profile update unexpectedly succeeded';
  exception when others then
    if sqlerrm<>'Account is frozen' then raise; end if;
  end;
end $barrier$;

-- Authenticated reviewer and invite writers must also be blocked after freeze.
do $barrier$
declare v_failed integer := 0;
begin
  insert into public.account_deletion_lifecycle(user_id,state)
  values('10000000-0000-0000-0000-000000000004','frozen');
  perform set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000004',false);
  perform set_config('request.jwt.claim.role','authenticated',false);
  begin
    insert into public.content_reviews(id,question_id,bank,verdict,reviewer_id)
    values('58400000-0000-0000-0000-000000000005','late-admin-question','math','correct','10000000-0000-0000-0000-000000000004');
  exception when others then if sqlerrm='Account is frozen' then v_failed:=v_failed+1; else raise; end if; end;
  begin
    insert into public.teacher_invites(id,code_hash,created_by,expires_at)
    values('58800000-0000-0000-0000-000000000005','invite-frozen','10000000-0000-0000-0000-000000000004',now()+interval '1 day');
  exception when others then if sqlerrm='Account is frozen' then v_failed:=v_failed+1; else raise; end if; end;
  if v_failed<>2 then raise exception 'Expected two frozen authenticated reviewer/invite rejections, got %',v_failed; end if;
  perform set_config('request.jwt.claim.sub','',false);
  perform set_config('request.jwt.claim.role','service_role',false);
  delete from public.account_deletion_lifecycle where user_id='10000000-0000-0000-0000-000000000004';
end $barrier$;

-- Service-role nullable-owner writers must also be blocked for frozen accounts.
do $barrier$
declare v_failed integer := 0;
begin
  begin
    insert into public.ai_usage_logs(id,user_id) values('54100000-0000-0000-0000-000000000010','10000000-0000-0000-0000-000000000001');
  exception when others then if sqlerrm='Account is frozen' then v_failed:=v_failed+1; else raise; end if; end;
  begin
    insert into public.traction_events(id,user_id,name,properties,client_event_id) values('54100000-0000-0000-0000-000000000011','10000000-0000-0000-0000-000000000001','late.event','{}','late-A');
  exception when others then if sqlerrm='Account is frozen' then v_failed:=v_failed+1; else raise; end if; end;
  begin
    insert into public.insights_archive(id,user_id,title) values('54100000-0000-0000-0000-000000000012','10000000-0000-0000-0000-000000000001','Late archive');
  exception when others then if sqlerrm='Account is frozen' then v_failed:=v_failed+1; else raise; end if; end;
  begin
    insert into public.challenge_attempts(id,user_id,user_name,percentage) values('54100000-0000-0000-0000-000000000013','10000000-0000-0000-0000-000000000001','Late A',50);
  exception when others then if sqlerrm='Account is frozen' then v_failed:=v_failed+1; else raise; end if; end;
  begin
    insert into public.platform_channel_message_receipts(id,channel,external_message_id,external_user_id,phone_number_id) values('56300000-0000-0000-0000-000000000001','whatsapp','late-A','external-A','phone-id');
  exception when others then if sqlerrm='Account is frozen' then v_failed:=v_failed+1; else raise; end if; end;
  begin
    insert into public.ai_anomalies(id,user_id,description) values('54100000-0000-0000-0000-000000000025','10000000-0000-0000-0000-000000000001','Frozen anomaly');
  exception when others then if sqlerrm='Account is frozen' then v_failed:=v_failed+1; else raise; end if; end;
  begin
    insert into public.generated_course_approvals(id,draft_id,approved_by) values('58300000-0000-0000-0000-000000000001','58000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000001');
  exception when others then if sqlerrm='Account is frozen' then v_failed:=v_failed+1; else raise; end if; end;
  begin
    insert into public.curriculum_verification_events(id,action,reviewer_id) values('58300000-0000-0000-0000-000000000002','verified','10000000-0000-0000-0000-000000000001');
  exception when others then if sqlerrm='Account is frozen' then v_failed:=v_failed+1; else raise; end if; end;
  begin
    insert into public.content_reviews(id,question_id,bank,verdict,reviewer_id) values('58700000-0000-0000-0000-000000000001','late-question','math','approved','10000000-0000-0000-0000-000000000001');
  exception when others then if sqlerrm='Account is frozen' then v_failed:=v_failed+1; else raise; end if; end;
  begin
    insert into public.exam_question_topic_proposals(id,question_id,proposed_topic_id,evidence,source,status,reviewer_id) values('58700000-0000-0000-0000-000000000002','58600000-0000-0000-0000-000000000003','topic-late','late evidence','manual','pending','10000000-0000-0000-0000-000000000001');
  exception when others then if sqlerrm='Account is frozen' then v_failed:=v_failed+1; else raise; end if; end;
  begin
    update public.generated_course_drafts set approved_by='10000000-0000-0000-0000-000000000001' where id='58000000-0000-0000-0000-000000000002';
  exception when others then if sqlerrm='Account is frozen' then v_failed:=v_failed+1; else raise; end if; end;
  begin
    update public.platform_channel_message_receipts set response_text='late update' where id='56200000-0000-0000-0000-000000000001';
  exception when others then if sqlerrm='Account is frozen' then v_failed:=v_failed+1; else raise; end if; end;
  if v_failed<>12 then raise exception 'Expected twelve service-role identity-writer rejections, got %',v_failed; end if;
end $barrier$;

-- The text-keyed exam log path must reject frozen inserts, updates and deletes,
-- and reject non-UUID identities rather than silently skipping the lifecycle check.
do $barrier$
declare v_failed integer := 0;
begin
  begin
    insert into public.exam_logs(id,user_id) values('52000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000001');
  exception when others then if sqlerrm='Account is frozen' then v_failed:=v_failed+1; else raise; end if; end;
  begin
    update public.exam_logs set payload='{"blocked":true}'::jsonb where id='52000000-0000-0000-0000-000000000001';
  exception when others then if sqlerrm='Account is frozen' then v_failed:=v_failed+1; else raise; end if; end;
  begin
    delete from public.exam_logs where id='52000000-0000-0000-0000-000000000001';
  exception when others then if sqlerrm='Account is frozen' then v_failed:=v_failed+1; else raise; end if; end;
  if v_failed <> 3 then raise exception 'Expected three frozen exam-log rejections, got %',v_failed; end if;
  begin
    insert into public.exam_logs(id,user_id) values('52000000-0000-0000-0000-000000000003','not-a-uuid');
    raise exception 'Invalid text identity unexpectedly accepted';
  exception when others then
    if sqlerrm <> 'Invalid account identity in exam_logs' then raise; end if;
  end;
end $barrier$;

-- Service-role writers are also fenced unless a private permit is issued in the same transaction.
do $barrier$
begin
  begin
    insert into public.tasks values('20000000-0000-0000-0000-000000000004','10000000-0000-0000-0000-000000000001','Service bypass attempt',false);
    raise exception 'Frozen service-role write unexpectedly succeeded';
  exception when others then
    if sqlerrm <> 'Account is frozen' then raise; end if;
  end;
end $barrier$;
do $barrier$
begin
  begin
    insert into public.topic_mastery(id,user_id) values('28000000-0000-0000-0000-000000000012','10000000-0000-0000-0000-000000000001');
    raise exception 'Frozen service-role mastery write unexpectedly succeeded';
  exception when others then
    if sqlerrm <> 'Account is frozen' then raise; end if;
  end;
  begin
    insert into public.native_lesson_changes(user_id,subject_id,lesson_id,deleted)
    values('10000000-0000-0000-0000-000000000001','24000000-0000-0000-0000-000000000010','25000000-0000-0000-0000-000000000011',true);
    raise exception 'Frozen service-role native change write unexpectedly succeeded';
  exception when others then
    if sqlerrm <> 'Account is frozen' then raise; end if;
  end;
end $barrier$;

-- The cleanup permit is bound to this transaction and frozen account. It permits
-- the trusted cleanup delete, but cannot be used for another account or later txn.
begin;
select public.grant_account_deletion_cleanup_permit('10000000-0000-0000-0000-000000000001');
do $barrier$
begin
  begin
    update public.projects set title='Cleanup permit must not update' where id='21000000-0000-0000-0000-000000000001';
    raise exception 'Delete-only cleanup permit unexpectedly allowed UPDATE';
  exception when others then
    if sqlerrm <> 'Account is frozen' then raise; end if;
  end;
end $barrier$;
delete from public.tasks where id='20000000-0000-0000-0000-000000000001';
delete from public.topic_mastery where id='28000000-0000-0000-0000-000000000010';
delete from public.learn_lessons where id='25000000-0000-0000-0000-000000000011';
delete from public.native_lesson_changes where user_id='10000000-0000-0000-0000-000000000001';
delete from public.lesson_votes where user_id='10000000-0000-0000-0000-000000000001';
do $barrier$ begin
  if exists(select 1 from public.tasks where id='20000000-0000-0000-0000-000000000001') then raise exception 'Permitted cleanup delete failed'; end if;
  if exists(select 1 from public.native_lesson_changes where user_id='10000000-0000-0000-0000-000000000001') then
    raise exception 'Permitted cleanup did not remove native lesson change rows';
  end if;
  if (select helpful_up from public.lesson_library where id='50000000-0000-0000-0000-000000000001') <> 0 then
    raise exception 'Lesson vote cleanup did not reverse the shared aggregate';
  end if;
end $barrier$;
commit;

-- A permit for A does not authorize writes for frozen account C.
select public.freeze_account_for_deletion('10000000-0000-0000-0000-000000000003');
do $barrier$
begin
  begin
    insert into public.tasks values('20000000-0000-0000-0000-000000000005','10000000-0000-0000-0000-000000000003','Wrong account',false);
    raise exception 'Cross-account cleanup permit unexpectedly succeeded';
  exception when others then
    if sqlerrm <> 'Account is frozen' then raise; end if;
  end;
end $barrier$;

-- Direct REST-style write and freeze serialize on the same account lock.
select dblink_connect('direct_writer','host=127.0.0.1 port=5432 dbname=shadecode_test user=postgres password=postgres');
select dblink_send_query('direct_writer',
  $remote$with claim as materialized (
      select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000004',false),
             set_config('request.jwt.claim.role','authenticated',false),
             set_config('test.direct_write_delay','on',false)
    )
    insert into public.tasks(id,user_id,title)
    select '20000000-0000-0000-0000-000000000007','10000000-0000-0000-0000-000000000004','Direct in-flight task'
    from claim returning id$remote$
);
select pg_sleep(0.25);
select public.freeze_account_for_deletion('10000000-0000-0000-0000-000000000004');
select * from dblink_get_result('direct_writer') as t(id uuid);
select dblink_disconnect('direct_writer');
do $barrier$ begin
  if not exists(select 1 from public.tasks where id='20000000-0000-0000-0000-000000000007') then raise exception 'In-flight direct write did not commit before freeze'; end if;
  if not exists(select 1 from public.account_deletion_lifecycle where user_id='10000000-0000-0000-0000-000000000004') then raise exception 'Freeze did not serialize after direct write'; end if;
end $barrier$;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000004',false);
select set_config('request.jwt.claim.role','authenticated',false);
do $barrier$ begin
  begin
    insert into public.tasks values('20000000-0000-0000-0000-000000000008','10000000-0000-0000-0000-000000000004','Late direct replay',false);
    raise exception 'Late direct write crossed freeze';
  exception when others then
    if sqlerrm <> 'Account is frozen' then raise; end if;
  end;
end $barrier$;

-- Auth deletion uses a private in-transaction permit to remove direct payloads,
-- cascade profile-owned rows, and neutralize shared challenge history. This
-- models the Auth admin context, not a service-role request JWT.
select set_config('request.jwt.claim.sub','',false);
select set_config('request.jwt.claim.role','supabase_auth_admin',false);
delete from auth.users where id='10000000-0000-0000-0000-000000000001';
do $barrier$
begin
  if exists(select 1 from public.achievements where user_id='10000000-0000-0000-0000-000000000001') then raise exception 'A achievements survived profile cascade'; end if;
  if exists(select 1 from public.experiment_assignments where user_id='10000000-0000-0000-0000-000000000001') then raise exception 'A experiment assignments survived Auth cascade'; end if;
  if not exists(select 1 from public.achievements where user_id='10000000-0000-0000-0000-000000000002' and title='B achievement') then raise exception 'B achievement was changed'; end if;
  if not exists(select 1 from public.experiment_assignments where user_id='10000000-0000-0000-0000-000000000002' and variant='B') then raise exception 'B experiment assignment was changed'; end if;
  if exists(select 1 from public.platform_channel_message_receipts where user_id='10000000-0000-0000-0000-000000000001') then raise exception 'A linked WhatsApp receipts survived Auth deletion'; end if;
  if exists(select 1 from public.platform_institution_members where user_id='10000000-0000-0000-0000-000000000001') then raise exception 'A institution memberships survived Auth deletion'; end if;
  if exists(select 1 from public.platform_group_members where user_id='10000000-0000-0000-0000-000000000001') then raise exception 'A group memberships survived Auth deletion'; end if;
  if exists(select 1 from public.school_announcement_recipients where user_id='10000000-0000-0000-0000-000000000001') then raise exception 'A announcement recipient rows survived Auth deletion'; end if;
  if exists(select 1 from public.user_roles where user_id='10000000-0000-0000-0000-000000000001') then raise exception 'A role grants survived Auth deletion'; end if;
  if not exists(select 1 from public.platform_institution_members where user_id='10000000-0000-0000-0000-000000000002') then raise exception 'B institution membership was changed'; end if;
  if not exists(select 1 from public.platform_group_members where user_id='10000000-0000-0000-0000-000000000002') then raise exception 'B group membership was changed'; end if;
  if not exists(select 1 from public.school_announcement_recipients where user_id='10000000-0000-0000-0000-000000000002') then raise exception 'B announcement recipient was changed'; end if;
  if not exists(select 1 from public.user_roles where user_id='10000000-0000-0000-0000-000000000002' and assigned_by is null and assigned_by_label='Former administrator' and assigned_by_departed_at is not null) then raise exception 'B role assigner attribution was not neutralized'; end if;
  if exists(select 1 from public.platform_channel_identities where user_id='10000000-0000-0000-0000-000000000001') then raise exception 'A WhatsApp identity survived Auth deletion'; end if;
  if exists(select 1 from public.platform_channel_link_codes where user_id='10000000-0000-0000-0000-000000000001') then raise exception 'A WhatsApp link code survived Auth deletion'; end if;
  if not exists(select 1 from public.platform_channel_message_receipts where id='56200000-0000-0000-0000-000000000002' and user_id='10000000-0000-0000-0000-000000000002') then raise exception 'B linked WhatsApp receipt was changed'; end if;
  if not exists(select 1 from public.platform_channel_identities where user_id='10000000-0000-0000-0000-000000000002' and external_user_id='external-B') then raise exception 'B WhatsApp identity was changed'; end if;
  if not exists(select 1 from public.platform_channel_link_codes where user_id='10000000-0000-0000-0000-000000000002' and code_digest='digest-B') then raise exception 'B WhatsApp link code was changed'; end if;
  if not exists(select 1 from public.platform_channel_message_receipts where id='56200000-0000-0000-0000-000000000003' and user_id is null) then raise exception 'Unlinked WhatsApp receipt was incorrectly removed'; end if;
  if exists(select 1 from public.teacher_invites where id='58800000-0000-0000-0000-000000000001') then raise exception 'A creator-owned teacher invite survived Auth deletion'; end if;
  if not exists(select 1 from public.teacher_invites where id='58800000-0000-0000-0000-000000000002' and created_by='10000000-0000-0000-0000-000000000002' and used_by is null) then raise exception 'B invite was removed or A redeemer attribution was not neutralized'; end if;
  if exists(select 1 from public.daily_focus where user_id='10000000-0000-0000-0000-000000000001') then raise exception 'A daily focus survived Auth deletion'; end if;
  if exists(select 1 from public.learning_events where user_id='10000000-0000-0000-0000-000000000001') then raise exception 'A learning events survived Auth deletion'; end if;
  if exists(select 1 from public.revisions where user_id='10000000-0000-0000-0000-000000000001') then raise exception 'A revisions survived Auth deletion'; end if;
  if exists(select 1 from public.topic_mastery where user_id='10000000-0000-0000-0000-000000000001') then raise exception 'A topic mastery survived Auth deletion'; end if;
  if exists(select 1 from public.user_careers where user_id='10000000-0000-0000-0000-000000000001') then raise exception 'A career selections survived Auth deletion'; end if;
  if exists(select 1 from public.user_cortex where user_id='10000000-0000-0000-0000-000000000001') then raise exception 'A Cortex profile survived Auth deletion'; end if;
  if not exists(select 1 from public.daily_focus where user_id='10000000-0000-0000-0000-000000000002') then raise exception 'B daily focus was changed'; end if;
  if not exists(select 1 from public.learning_events where user_id='10000000-0000-0000-0000-000000000002') then raise exception 'B learning events were changed'; end if;
  if not exists(select 1 from public.revisions where user_id='10000000-0000-0000-0000-000000000002') then raise exception 'B revisions were changed'; end if;
  if not exists(select 1 from public.topic_mastery where user_id='10000000-0000-0000-0000-000000000002') then raise exception 'B topic mastery was changed'; end if;
  if not exists(select 1 from public.user_careers where user_id='10000000-0000-0000-0000-000000000002') then raise exception 'B career selection was changed'; end if;
  if not exists(select 1 from public.user_cortex where user_id='10000000-0000-0000-0000-000000000002') then raise exception 'B Cortex profile was changed'; end if;
  if exists(select 1 from public.generated_course_drafts where user_id='10000000-0000-0000-0000-000000000001') then raise exception 'A generated course drafts survived Auth deletion'; end if;
  if exists(select 1 from public.generated_course_approvals where draft_id='58000000-0000-0000-0000-000000000001') then raise exception 'A draft approval survived its private draft deletion'; end if;
  if not exists(select 1 from public.generated_course_drafts where id='58000000-0000-0000-0000-000000000002' and user_id='10000000-0000-0000-0000-000000000002') then raise exception 'B generated course draft was changed'; end if;
  if not exists(select 1 from public.generated_course_drafts where id='58000000-0000-0000-0000-000000000002' and approved_by is null and approved_by_label='Former reviewer') then raise exception 'A draft approver attribution on B draft was not neutralized'; end if;
  if not exists(select 1 from public.generated_course_approvals where id='58100000-0000-0000-0000-000000000002' and approved_by is null and approved_by_label='Former reviewer') then raise exception 'A approval attribution on B draft was not neutralized'; end if;
  if not exists(select 1 from public.generated_course_approvals where id='58100000-0000-0000-0000-000000000003' and approved_by='10000000-0000-0000-0000-000000000002') then raise exception 'B approval attribution was changed'; end if;
  if not exists(select 1 from public.curriculum_verification_events where id='58200000-0000-0000-0000-000000000001' and reviewer_id is null and reviewer_label='Former reviewer' and action='verified') then raise exception 'A curriculum verification event was not retained with neutral attribution'; end if;
  if not exists(select 1 from public.curriculum_verification_events where id='58200000-0000-0000-0000-000000000002' and reviewer_id='10000000-0000-0000-0000-000000000002') then raise exception 'B curriculum reviewer attribution was changed'; end if;
  if not exists(select 1 from public.content_reviews where id='58400000-0000-0000-0000-000000000001' and reviewer_id is null and reviewer_label='Former reviewer' and note is null and verdict='approved') then raise exception 'A content review was not retained with neutral attribution and note redaction'; end if;
  if not exists(select 1 from public.content_reviews where id='58400000-0000-0000-0000-000000000002' and reviewer_id='10000000-0000-0000-0000-000000000002') then raise exception 'B content review attribution was changed'; end if;
  if not exists(select 1 from public.exam_question_topic_proposals where id='58500000-0000-0000-0000-000000000001' and reviewer_id is null and reviewer_label='Former reviewer' and status='accepted') then raise exception 'A exam-topic proposal was not retained with neutral attribution'; end if;
  if not exists(select 1 from public.exam_question_topic_proposals where id='58500000-0000-0000-0000-000000000002' and reviewer_id='10000000-0000-0000-0000-000000000002') then raise exception 'B exam-topic proposal attribution was changed'; end if;

  if exists(select 1 from public.ai_usage_logs where user_id='10000000-0000-0000-0000-000000000001') then raise exception 'A AI usage logs survived Auth deletion'; end if;
  if exists(select 1 from public.traction_events where user_id='10000000-0000-0000-0000-000000000001') then raise exception 'A attributed traction events survived Auth deletion'; end if;
  if exists(select 1 from public.exam_logs where user_id='10000000-0000-0000-0000-000000000001') then raise exception 'A exam logs survived Auth deletion'; end if;
  if exists(select 1 from public.exam_results where user_id='10000000-0000-0000-0000-000000000001') then raise exception 'A exam results survived Auth deletion'; end if;
  if exists(select 1 from public.feedback where user_id='10000000-0000-0000-0000-000000000001') then raise exception 'A private feedback survived Auth deletion'; end if;
  if exists(select 1 from public.survey_responses where user_id='10000000-0000-0000-0000-000000000001') then raise exception 'A survey answers survived Auth deletion'; end if;
  if exists(select 1 from public.export_logs where user_id='10000000-0000-0000-0000-000000000001') then raise exception 'A export logs survived Auth deletion'; end if;
  if exists(select 1 from public.insights_archive where user_id='10000000-0000-0000-0000-000000000001') then raise exception 'A archived insights survived Auth deletion'; end if;
  if exists(select 1 from public.cortex_insights where user_id='10000000-0000-0000-0000-000000000001') then raise exception 'A Cortex insights survived profile cascade'; end if;
  if exists(select 1 from public.study_topics where user_id='10000000-0000-0000-0000-000000000001') then raise exception 'A study topics survived profile cascade'; end if;
  if exists(select 1 from public.timetable where user_id='10000000-0000-0000-0000-000000000001') then raise exception 'A timetable rows survived profile cascade'; end if;
  if exists(select 1 from public.daily_challenges where user_id='10000000-0000-0000-0000-000000000001') then raise exception 'A daily challenges survived Auth cascade'; end if;
  if exists(select 1 from public.exams where user_id='10000000-0000-0000-0000-000000000001') then raise exception 'A exams survived profile cascade'; end if;
  if not exists(select 1 from public.challenge_attempts where id='54000000-0000-0000-0000-000000000013' and user_id is null and user_name='Former learner') then raise exception 'A challenge attempt was not neutralized'; end if;
  if not exists(select 1 from public.challenges where id='54200000-0000-0000-0000-000000000001' and challenger_id is null and challenger_name='Former learner') then raise exception 'A challenge display attribution was not neutralized'; end if;
  if not exists(select 1 from public.ai_anomalies where id='54000000-0000-0000-0000-000000000014' and user_id is null and description='Anomaly record retained without account attribution') then raise exception 'A anomaly attribution was not neutralized'; end if;
  if not exists(select 1 from public.ai_usage_logs where id='54000000-0000-0000-0000-000000000020' and user_id='10000000-0000-0000-0000-000000000002') then raise exception 'B AI usage logs were changed'; end if;
  if not exists(select 1 from public.traction_events where id='54000000-0000-0000-0000-000000000021' and user_id='10000000-0000-0000-0000-000000000002') then raise exception 'B traction event was changed'; end if;
  if not exists(select 1 from public.challenge_attempts where id='54000000-0000-0000-0000-000000000023' and user_id='10000000-0000-0000-0000-000000000002' and user_name='Learner B') then raise exception 'B challenge history was changed'; end if;
  if not exists(select 1 from public.feedback where id='54000000-0000-0000-0000-000000000015' and user_id is null) then raise exception 'Anonymous feedback was incorrectly removed'; end if;
  if not exists(select 1 from public.exam_results where id='54000000-0000-0000-0000-000000000016' and user_id is null) then raise exception 'Anonymous exam result was incorrectly removed'; end if;
end $barrier$;

select 'account_deletion_database_write_barrier: PASS' as result;
