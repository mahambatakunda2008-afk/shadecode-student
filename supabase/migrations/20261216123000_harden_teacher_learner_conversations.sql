-- Tighten membership null handling and synchronize notification read state.
create or replace function public.start_teacher_learner_conversation(
 p_institution_id uuid,p_group_id uuid,p_learner_id uuid,p_body text,
 p_message_kind text default 'message',p_subject text default null,p_topic text default null,p_context_label text default null
) returns uuid language plpgsql security definer set search_path=public,pg_temp as $$
declare v_teacher uuid:=auth.uid(); v_id uuid; v_tr text; v_lr text;
begin
 if v_teacher is null then raise exception 'Authentication required'; end if;
 if p_learner_id=v_teacher then raise exception 'A conversation must have two participants'; end if;
 if char_length(btrim(coalesce(p_body,''))) not between 1 and 8000 then raise exception 'Message must be 1 to 8000 characters'; end if;
 if coalesce(p_message_kind,'message') not in ('message','feedback','question','work_review','check_in','next_steps') then raise exception 'Invalid message type'; end if;
 select membership_role into v_tr from public.platform_institution_members where institution_id=p_institution_id and user_id=v_teacher and status='active';
 select membership_role into v_lr from public.platform_institution_members where institution_id=p_institution_id and user_id=p_learner_id and status='active';
 if v_tr is null or v_tr not in ('teacher','tutor','administrator','staff') then raise exception 'An active teacher membership is required'; end if;
 if v_lr is distinct from 'student' then raise exception 'The recipient must be an active learner in this institution'; end if;
 if not exists(select 1 from public.platform_groups g join public.platform_group_members tm on tm.group_id=g.id join public.platform_group_members lm on lm.group_id=g.id where g.id=p_group_id and g.institution_id=p_institution_id and tm.user_id=v_teacher and tm.status='active' and tm.membership_role in ('teacher','tutor','administrator') and lm.user_id=p_learner_id and lm.status='active' and lm.membership_role='student') then raise exception 'Teacher and learner must share an active class or group'; end if;
 insert into public.teacher_learner_conversations(institution_id,group_id,teacher_id,learner_id,subject,topic) values(p_institution_id,p_group_id,v_teacher,p_learner_id,nullif(btrim(coalesce(p_subject,'')),''),nullif(btrim(coalesce(p_topic,'')),'')) returning id into v_id;
 insert into public.teacher_learner_messages(conversation_id,sender_id,message_kind,body,context_label) values(v_id,v_teacher,coalesce(p_message_kind,'message'),btrim(p_body),nullif(btrim(coalesce(p_context_label,'')),''));
 return v_id;
end $$;
create or replace function public.mark_teacher_learner_messages_read(p_conversation_id uuid)
returns integer language plpgsql security definer set search_path=public,pg_temp as $$
declare v_user uuid:=auth.uid(); v_count integer;
begin
 if v_user is null then raise exception 'Authentication required'; end if;
 if not exists(select 1 from public.teacher_learner_conversations where id=p_conversation_id and (teacher_id=v_user or learner_id=v_user)) then raise exception 'Conversation not found or access denied'; end if;
 update public.teacher_learner_messages set read_at=now() where conversation_id=p_conversation_id and sender_id<>v_user and read_at is null;
 get diagnostics v_count=row_count;
 update public.app_notifications set read_at=now() where user_id=v_user and read_at is null and metadata->>'conversationId'=p_conversation_id::text;
 return v_count;
end $$;