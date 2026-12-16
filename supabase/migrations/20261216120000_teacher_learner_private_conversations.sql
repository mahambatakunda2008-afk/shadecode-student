-- Private teacher-to-individual-learner conversations, feedback and review.
alter table public.app_notifications drop constraint if exists app_notifications_type_check;
alter table public.app_notifications add constraint app_notifications_type_check check
(type = any (array['study_reminder','streak','achievement','cortex_insight','lesson_ready','exam_ready','exam_result','deadline','announcement','teacher_feedback','teacher_message','system']::text[]));

create table if not exists public.teacher_learner_conversations (
 id uuid primary key default gen_random_uuid(),
 institution_id uuid not null references public.platform_institutions(id) on delete cascade,
 group_id uuid not null references public.platform_groups(id) on delete cascade,
 teacher_id uuid not null references auth.users(id) on delete cascade,
 learner_id uuid not null references auth.users(id) on delete cascade,
 subject text, topic text,
 status text not null default 'open' check(status in ('open','resolved','archived')),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 last_message_at timestamptz not null default now(),
 check(teacher_id <> learner_id)
);
create index if not exists teacher_learner_conversations_teacher_idx on public.teacher_learner_conversations(teacher_id,last_message_at desc);
create index if not exists teacher_learner_conversations_learner_idx on public.teacher_learner_conversations(learner_id,last_message_at desc);

create table if not exists public.teacher_learner_messages (
 id uuid primary key default gen_random_uuid(),
 conversation_id uuid not null references public.teacher_learner_conversations(id) on delete cascade,
 sender_id uuid not null references auth.users(id) on delete cascade,
 message_kind text not null default 'message' check(message_kind in ('message','feedback','question','work_review','check_in','next_steps')),
 body text not null check(char_length(btrim(body)) between 1 and 8000),
 context_label text check(context_label is null or char_length(context_label)<=180),
 created_at timestamptz not null default now(), read_at timestamptz
);
create index if not exists teacher_learner_messages_conversation_idx on public.teacher_learner_messages(conversation_id,created_at);
create index if not exists teacher_learner_messages_unread_idx on public.teacher_learner_messages(conversation_id,read_at) where read_at is null;

alter table public.teacher_learner_conversations enable row level security;
alter table public.teacher_learner_messages enable row level security;
drop policy if exists "Participants read teacher learner conversations" on public.teacher_learner_conversations;
create policy "Participants read teacher learner conversations" on public.teacher_learner_conversations for select to authenticated
using(teacher_id=(select auth.uid()) or learner_id=(select auth.uid()));
drop policy if exists "Participants read conversation messages" on public.teacher_learner_messages;
create policy "Participants read conversation messages" on public.teacher_learner_messages for select to authenticated
using(exists(select 1 from public.teacher_learner_conversations c where c.id=conversation_id and (c.teacher_id=(select auth.uid()) or c.learner_id=(select auth.uid()))));
revoke all on public.teacher_learner_conversations,public.teacher_learner_messages from anon,authenticated;
grant select on public.teacher_learner_conversations,public.teacher_learner_messages to authenticated;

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
 if not exists(select 1 from public.platform_groups g
   join public.platform_group_members tm on tm.group_id=g.id
   join public.platform_group_members lm on lm.group_id=g.id
   where g.id=p_group_id and g.institution_id=p_institution_id
   and tm.user_id=v_teacher and tm.status='active' and tm.membership_role in ('teacher','tutor','administrator')
   and lm.user_id=p_learner_id and lm.status='active' and lm.membership_role='student')
 then raise exception 'Teacher and learner must share an active class or group'; end if;
 insert into public.teacher_learner_conversations(institution_id,group_id,teacher_id,learner_id,subject,topic)
 values(p_institution_id,p_group_id,v_teacher,p_learner_id,nullif(btrim(coalesce(p_subject,'')),''),nullif(btrim(coalesce(p_topic,'')),''))
 returning id into v_id;
 insert into public.teacher_learner_messages(conversation_id,sender_id,message_kind,body,context_label)
 values(v_id,v_teacher,coalesce(p_message_kind,'message'),btrim(p_body),nullif(btrim(coalesce(p_context_label,'')),''));
 return v_id;
end $$;

create or replace function public.reply_teacher_learner_conversation(
 p_conversation_id uuid,p_body text,p_message_kind text default 'message',p_context_label text default null
) returns uuid language plpgsql security definer set search_path=public,pg_temp as $$
declare v_user uuid:=auth.uid(); v_id uuid; v_conversation public.teacher_learner_conversations%rowtype;
begin
 if v_user is null then raise exception 'Authentication required'; end if;
 if char_length(btrim(coalesce(p_body,''))) not between 1 and 8000 then raise exception 'Message must be 1 to 8000 characters'; end if;
 if coalesce(p_message_kind,'message') not in ('message','feedback','question','work_review','check_in','next_steps') then raise exception 'Invalid message type'; end if;
 select * into v_conversation from public.teacher_learner_conversations where id=p_conversation_id and (teacher_id=v_user or learner_id=v_user) for update;
 if not found then raise exception 'Conversation not found or access denied'; end if;
 if v_conversation.status<>'open' then raise exception 'This conversation is not open for replies'; end if;
 insert into public.teacher_learner_messages(conversation_id,sender_id,message_kind,body,context_label)
 values(p_conversation_id,v_user,coalesce(p_message_kind,'message'),btrim(p_body),nullif(btrim(coalesce(p_context_label,'')),''))
 returning id into v_id;
 update public.teacher_learner_conversations set last_message_at=now(),updated_at=now() where id=p_conversation_id;
 return v_id;
end $$;

create or replace function public.mark_teacher_learner_messages_read(p_conversation_id uuid)
returns integer language plpgsql security definer set search_path=public,pg_temp as $$
declare v_user uuid:=auth.uid(); v_count integer;
begin
 if v_user is null then raise exception 'Authentication required'; end if;
 if not exists(select 1 from public.teacher_learner_conversations where id=p_conversation_id and (teacher_id=v_user or learner_id=v_user))
 then raise exception 'Conversation not found or access denied'; end if;
 update public.teacher_learner_messages set read_at=now() where conversation_id=p_conversation_id and sender_id<>v_user and read_at is null;
 get diagnostics v_count=row_count;
 update public.app_notifications set read_at=now()
 where user_id=v_user and read_at is null and metadata->>'conversationId'=p_conversation_id::text;
 return v_count;
end $$;

revoke all on function public.start_teacher_learner_conversation(uuid,uuid,uuid,text,text,text,text,text) from public,anon;
revoke all on function public.reply_teacher_learner_conversation(uuid,text,text,text) from public,anon;
revoke all on function public.mark_teacher_learner_messages_read(uuid) from public,anon;
grant execute on function public.start_teacher_learner_conversation(uuid,uuid,uuid,text,text,text,text,text) to authenticated;
grant execute on function public.reply_teacher_learner_conversation(uuid,text,text,text) to authenticated;
grant execute on function public.mark_teacher_learner_messages_read(uuid) to authenticated;

create or replace function public.notify_teacher_learner_message()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare c public.teacher_learner_conversations%rowtype; v_recipient uuid; v_name text; v_title text; v_type text;
begin
 select * into c from public.teacher_learner_conversations where id=new.conversation_id;
 if not found then return new; end if;
 v_recipient:=case when new.sender_id=c.teacher_id then c.learner_id else c.teacher_id end;
 select coalesce(nullif(display_name,''),nullif(username,''),'A school contact') into v_name from public.profiles where id=new.sender_id;
 v_type:=case when new.message_kind in ('feedback','work_review','next_steps','check_in') then 'teacher_feedback' else 'teacher_message' end;
 v_title:=case new.message_kind when 'feedback' then 'New teacher feedback' when 'work_review' then 'Your work was reviewed'
 when 'next_steps' then 'Your next learning steps' when 'check_in' then 'Your teacher checked in'
 when 'question' then 'New question in your school conversation' else 'New school message' end;
 insert into public.app_notifications(user_id,type,priority,title,body,href,expires_at,metadata,dedupe_key)
 values(v_recipient,v_type,'normal',v_title,left(coalesce(v_name,'A school contact')||': '||new.body,1100),
 '/school-messages/'||c.id::text,now()+interval '30 days',
 jsonb_build_object('conversationId',c.id,'messageId',new.id,'messageKind',new.message_kind),'school-message:'||new.id::text)
 on conflict(dedupe_key) do nothing;
 return new;
end $$;
revoke all on function public.notify_teacher_learner_message() from public,anon,authenticated;
drop trigger if exists teacher_learner_message_notify on public.teacher_learner_messages;
create trigger teacher_learner_message_notify after insert on public.teacher_learner_messages
for each row execute function public.notify_teacher_learner_message();
