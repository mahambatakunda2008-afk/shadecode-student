-- Preserve shared school history when an account is deleted.
-- This migration changes FK behaviour and neutralises identity references only.
-- Message bodies and sensitive content still require the reviewed retention
-- policy gate before any account deletion worker may proceed.

-- Conversation participant references must not cascade-delete the shared thread.
alter table public.teacher_learner_conversations
  alter column teacher_id drop not null,
  alter column learner_id drop not null,
  drop constraint if exists teacher_learner_conversations_teacher_id_fkey,
  drop constraint if exists teacher_learner_conversations_learner_id_fkey,
  add constraint teacher_learner_conversations_teacher_id_fkey
    foreign key (teacher_id) references auth.users(id) on delete set null,
  add constraint teacher_learner_conversations_learner_id_fkey
    foreign key (learner_id) references auth.users(id) on delete set null;

alter table public.teacher_learner_conversations
  add column if not exists teacher_departed_at timestamptz,
  add column if not exists learner_departed_at timestamptz;

alter table public.teacher_learner_messages
  alter column sender_id drop not null,
  drop constraint if exists teacher_learner_messages_sender_id_fkey,
  add constraint teacher_learner_messages_sender_id_fkey
    foreign key (sender_id) references auth.users(id) on delete set null,
  add column if not exists sender_role text not null default 'participant'
    check (sender_role in ('teacher','learner','participant'));

update public.teacher_learner_messages m
set sender_role = case
  when m.sender_id = c.teacher_id then 'teacher'
  when m.sender_id = c.learner_id then 'learner'
  else 'participant'
end
from public.teacher_learner_conversations c
where c.id=m.conversation_id and m.sender_role='participant';

create or replace function public.track_teacher_learner_departure()
returns trigger language plpgsql set search_path=public,pg_temp as $$
begin
  if old.teacher_id is not null and new.teacher_id is null then
    new.teacher_departed_at := coalesce(new.teacher_departed_at,now());
  end if;
  if old.learner_id is not null and new.learner_id is null then
    new.learner_departed_at := coalesce(new.learner_departed_at,now());
  end if;
  if new.teacher_id is null or new.learner_id is null then
    new.status := 'archived';
  end if;
  return new;
end $$;

drop trigger if exists teacher_learner_departure_archive on public.teacher_learner_conversations;
create trigger teacher_learner_departure_archive
before update of teacher_id,learner_id on public.teacher_learner_conversations
for each row execute function public.track_teacher_learner_departure();

create or replace function public.set_teacher_learner_message_sender_role()
returns trigger language plpgsql set search_path=public,pg_temp as $$
declare c public.teacher_learner_conversations%rowtype;
begin
  select * into c from public.teacher_learner_conversations where id=new.conversation_id;
  if found then
    new.sender_role := case
      when new.sender_id is not null and new.sender_id=c.teacher_id then 'teacher'
      when new.sender_id is not null and new.sender_id=c.learner_id then 'learner'
      else 'participant'
    end;
  else
    new.sender_role := 'participant';
  end if;
  return new;
end $$;

drop trigger if exists teacher_learner_message_sender_role on public.teacher_learner_messages;
create trigger teacher_learner_message_sender_role
before insert on public.teacher_learner_messages
for each row execute function public.set_teacher_learner_message_sender_role();

create or replace function public.reply_teacher_learner_conversation(
 p_conversation_id uuid,p_body text,p_message_kind text default 'message',p_context_label text default null
) returns uuid language plpgsql security definer set search_path=public,pg_temp as $$
declare v_user uuid:=auth.uid(); v_id uuid; v_conversation public.teacher_learner_conversations%rowtype;
begin
 if v_user is null then raise exception 'Authentication required'; end if;
 if char_length(btrim(coalesce(p_body,''))) not between 1 and 8000 then raise exception 'Message must be 1 to 8000 characters'; end if;
 if coalesce(p_message_kind,'message') not in ('message','feedback','question','work_review','check_in','next_steps') then raise exception 'Invalid message type'; end if;
 select * into v_conversation from public.teacher_learner_conversations
 where id=p_conversation_id and (teacher_id=v_user or learner_id=v_user) for update;
 if not found then raise exception 'Conversation not found or access denied'; end if;
 if v_conversation.teacher_id is null or v_conversation.learner_id is null then
   raise exception 'This conversation is archived because a participant has left';
 end if;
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
 update public.teacher_learner_messages set read_at=now()
 where conversation_id=p_conversation_id and sender_id is distinct from v_user and read_at is null;
 get diagnostics v_count=row_count;
 update public.app_notifications set read_at=now()
 where user_id=v_user and read_at is null and metadata->>'conversationId'=p_conversation_id::text;
 return v_count;
end $$;

create or replace function public.notify_teacher_learner_message()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare c public.teacher_learner_conversations%rowtype; v_recipient uuid; v_name text; v_title text; v_type text;
begin
 select * into c from public.teacher_learner_conversations where id=new.conversation_id;
 if not found then return new; end if;
 v_recipient:=case new.sender_role
   when 'teacher' then c.learner_id
   when 'learner' then c.teacher_id
   else null
 end;
 if v_recipient is null then return new; end if;
 if new.sender_id is null then
   v_name:=case new.sender_role when 'teacher' then 'Former teacher' when 'learner' then 'Former learner' else 'A former participant' end;
 else
   select coalesce(nullif(display_name,''),nullif(username,''),'A school contact')
   into v_name from public.profiles where id=new.sender_id;
 end if;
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

revoke all on function public.track_teacher_learner_departure() from public,anon,authenticated;
revoke all on function public.set_teacher_learner_message_sender_role() from public,anon,authenticated;
revoke all on function public.notify_teacher_learner_message() from public,anon,authenticated;

-- Attendance is institutional history. Auth deletion nulls only the identity
-- references; session and attendance rows remain intact.
alter table public.school_attendance_sessions
  alter column created_by drop not null,
  alter column updated_by drop not null,
  drop constraint if exists school_attendance_sessions_created_by_fkey,
  drop constraint if exists school_attendance_sessions_updated_by_fkey,
  add constraint school_attendance_sessions_created_by_fkey
    foreign key (created_by) references auth.users(id) on delete set null,
  add constraint school_attendance_sessions_updated_by_fkey
    foreign key (updated_by) references auth.users(id) on delete set null;

alter table public.school_attendance_records
  alter column learner_id drop not null,
  alter column marked_by drop not null,
  drop constraint if exists school_attendance_records_learner_id_fkey,
  drop constraint if exists school_attendance_records_marked_by_fkey,
  add constraint school_attendance_records_learner_id_fkey
    foreign key (learner_id) references auth.users(id) on delete set null,
  add constraint school_attendance_records_marked_by_fkey
    foreign key (marked_by) references auth.users(id) on delete set null;

alter table public.school_attendance_sessions
  add column if not exists created_by_label text not null default 'School staff',
  add column if not exists updated_by_label text not null default 'School staff',
  add column if not exists created_by_departed_at timestamptz,
  add column if not exists updated_by_departed_at timestamptz;
alter table public.school_attendance_records
  add column if not exists learner_label text not null default 'Learner',
  add column if not exists marked_by_label text not null default 'School staff',
  add column if not exists learner_departed_at timestamptz,
  add column if not exists marked_by_departed_at timestamptz;

create or replace function public.track_school_attendance_departure()
returns trigger language plpgsql set search_path=public,pg_temp as $function$
begin
  if tg_table_name='school_attendance_sessions' then
    if old.created_by is not null and new.created_by is null then
      new.created_by_departed_at:=coalesce(new.created_by_departed_at,now());
      new.created_by_label:='Former school staff';
    end if;
    if old.updated_by is not null and new.updated_by is null then
      new.updated_by_departed_at:=coalesce(new.updated_by_departed_at,now());
      new.updated_by_label:='Former school staff';
    end if;
  else
    if old.learner_id is not null and new.learner_id is null then
      new.learner_departed_at:=coalesce(new.learner_departed_at,now());
      new.learner_label:='Former learner';
    end if;
    if old.marked_by is not null and new.marked_by is null then
      new.marked_by_departed_at:=coalesce(new.marked_by_departed_at,now());
      new.marked_by_label:='Former school staff';
    end if;
  end if;
  return new;
end $function$;

drop trigger if exists school_attendance_session_departure on public.school_attendance_sessions;
create trigger school_attendance_session_departure
before update of created_by,updated_by on public.school_attendance_sessions
for each row execute function public.track_school_attendance_departure();
drop trigger if exists school_attendance_record_departure on public.school_attendance_records;
create trigger school_attendance_record_departure
before update of learner_id,marked_by on public.school_attendance_records
for each row execute function public.track_school_attendance_departure();
revoke all on function public.track_school_attendance_departure() from public,anon,authenticated;

create or replace function public.save_school_attendance(
    p_institution_id uuid,p_group_id uuid,p_attendance_date date,p_records jsonb,
    p_subject text default '',p_notes text default '',p_publish boolean default false
)
returns uuid language plpgsql security definer set search_path = public, pg_temp
as $function$
declare
    v_user_id uuid := auth.uid();
    v_session_id uuid;
    v_is_admin boolean;
    v_expected_count integer;
    v_record_count integer;
    v_distinct_count integer;
    v_record jsonb;
    v_learner_id uuid;
    v_status text;
    v_subject text := btrim(coalesce(p_subject,''));
    v_notes text := btrim(coalesce(p_notes,''));
    v_publish boolean := coalesce(p_publish,false);
begin
    if v_user_id is null then raise exception 'Authentication required' using errcode = '28000'; end if;
    if p_attendance_date is null or p_attendance_date > current_date + 1 or p_attendance_date < current_date - 366 then
        raise exception 'Attendance date must be within the last 366 days and no more than one day ahead' using errcode = '22023';
    end if;
    if length(v_subject) > 100 or length(v_notes) > 1000 then raise exception 'Subject or notes exceed the allowed length' using errcode = '22023'; end if;
    if p_records is null or jsonb_typeof(p_records) <> 'array' then raise exception 'Attendance records must be a JSON array' using errcode = '22023'; end if;
    v_record_count := jsonb_array_length(p_records);
    if v_record_count < 1 or v_record_count > 500 then raise exception 'Attendance must include between 1 and 500 learners' using errcode = '22023'; end if;
    if not exists (select 1 from public.platform_groups g where g.id=p_group_id and g.institution_id=p_institution_id) then
        raise exception 'Group does not belong to this institution' using errcode = '22023';
    end if;
    select exists (
        select 1 from public.platform_institution_members im
        where im.institution_id=p_institution_id and im.user_id=v_user_id
          and im.status='active' and im.membership_role in ('administrator','staff')
    ) into v_is_admin;
    if not v_is_admin and (
        not exists (select 1 from public.platform_institution_members im where im.institution_id=p_institution_id and im.user_id=v_user_id and im.status='active' and im.membership_role in ('teacher','tutor'))
        or not exists (select 1 from public.platform_group_members gm where gm.group_id=p_group_id and gm.user_id=v_user_id and gm.status='active' and gm.membership_role in ('teacher','tutor'))
    ) then raise exception 'Active teacher or administrator access to this group is required' using errcode = '42501'; end if;
    select count(*) into v_expected_count from public.platform_group_members gm where gm.group_id=p_group_id and gm.status='active' and gm.membership_role='student';
    select count(distinct e.value->>'user_id') into v_distinct_count from jsonb_array_elements(p_records) e;
    if v_distinct_count <> v_record_count or v_record_count <> v_expected_count then
        raise exception 'Provide exactly one attendance status for every active learner in this group' using errcode = '22023';
    end if;

    insert into public.school_attendance_sessions as existing(
        institution_id,group_id,attendance_date,subject,notes,status,created_by,updated_by,published_at
    )
    values (p_institution_id,p_group_id,p_attendance_date,v_subject,v_notes,
            case when v_publish then 'published' else 'draft' end,
            v_user_id,v_user_id,case when v_publish then now() else null end)
    on conflict (group_id,attendance_date,subject) do update
       set notes=excluded.notes,
           status=case when v_publish then 'published' else existing.status end,
           updated_by=v_user_id,updated_at=now(),
           published_at=case when v_publish then coalesce(existing.published_at,now()) else existing.published_at end
    returning id into v_session_id;

    for v_record in select value from jsonb_array_elements(p_records)
    loop
        begin v_learner_id := (v_record->>'user_id')::uuid;
        exception when others then raise exception 'Each attendance record must contain a valid user_id' using errcode = '22023'; end;
        v_status := v_record->>'status';
        if v_status is null or v_status not in ('present','absent','late','excused') then
            raise exception 'Attendance status must be present, absent, late or excused' using errcode = '22023';
        end if;
        if not exists (select 1 from public.platform_group_members gm where gm.group_id=p_group_id and gm.user_id=v_learner_id and gm.status='active' and gm.membership_role='student') then
            raise exception 'Attendance can only be recorded for active learners in this group' using errcode = '42501';
        end if;
        insert into public.school_attendance_records(session_id,learner_id,attendance_status,note,marked_by)
        values (v_session_id,v_learner_id,v_status,left(coalesce(v_record->>'note',''),1000),v_user_id)
        on conflict (session_id,learner_id) do update
           set attendance_status=excluded.attendance_status,note=excluded.note,marked_by=v_user_id,updated_at=now();
    end loop;

    if v_publish then
        insert into public.app_notifications(user_id,type,priority,title,body,href,expires_at,metadata,dedupe_key)
        select r.learner_id,'attendance','normal','Attendance recorded',
               'Your attendance for '||to_char(p_attendance_date,'DD Mon YYYY')||' has been recorded.',
               '/notifications',now()+interval '30 days',
               jsonb_build_object('institution_id',p_institution_id,'group_id',p_group_id,'session_id',v_session_id),
               'school-attendance:'||v_session_id::text||':'||r.learner_id::text
        from public.school_attendance_records r where r.session_id=v_session_id and r.learner_id is not null
        on conflict do nothing;
    end if;
    return v_session_id;
end;
$function$;
revoke all on function public.save_school_attendance(uuid,uuid,date,jsonb,text,text,boolean) from public,anon,authenticated;
grant execute on function public.save_school_attendance(uuid,uuid,date,jsonb,text,text,boolean) to authenticated;

create or replace function public.list_school_attendance(
    p_institution_id uuid,p_group_id uuid,p_from_date date,p_to_date date
)
returns table (
    session_id uuid,attendance_date date,subject text,session_status text,notes text,
    learner_id uuid,learner_name text,attendance_status text,record_note text,published_at timestamptz
)
language plpgsql security definer set search_path = public, pg_temp
as $function$
declare v_is_admin boolean;
begin
    if auth.uid() is null then raise exception 'Authentication required' using errcode = '28000'; end if;
    if p_from_date is null or p_to_date is null or p_to_date < p_from_date or p_to_date > p_from_date + 366 then
        raise exception 'Attendance query range must be between 1 and 367 days' using errcode = '22023';
    end if;
    if not exists (select 1 from public.platform_groups g where g.id = p_group_id and g.institution_id = p_institution_id) then
        raise exception 'Group does not belong to this institution' using errcode = '22023';
    end if;
    select exists (
        select 1 from public.platform_institution_members im
        where im.institution_id = p_institution_id and im.user_id = auth.uid()
          and im.status = 'active' and im.membership_role in ('administrator','staff')
    ) into v_is_admin;
    if not v_is_admin and (
        not exists (select 1 from public.platform_institution_members im
                    where im.institution_id = p_institution_id and im.user_id = auth.uid()
                      and im.status = 'active' and im.membership_role in ('teacher','tutor'))
        or not exists (select 1 from public.platform_group_members gm
                       where gm.group_id = p_group_id and gm.user_id = auth.uid()
                         and gm.status = 'active' and gm.membership_role in ('teacher','tutor'))
    ) then raise exception 'Active teacher or administrator access to this group is required' using errcode = '42501'; end if;

    return query
    select s.id,s.attendance_date,s.subject,s.status,s.notes,r.learner_id,
           case when r.learner_id is null then 'Former learner' else coalesce(nullif(btrim(p.display_name),''),nullif(btrim(p.username),''),'Learner') end,
           r.attendance_status,r.note,s.published_at
    from public.school_attendance_sessions s
    join public.school_attendance_records r on r.session_id = s.id
    left join public.profiles p on p.id = r.learner_id
    where s.institution_id = p_institution_id and s.group_id = p_group_id
      and s.attendance_date between p_from_date and p_to_date
    order by s.attendance_date desc,learner_name;
end;
$function$;
revoke all on function public.list_school_attendance(uuid,uuid,date,date) from public, anon, authenticated;
grant execute on function public.list_school_attendance(uuid,uuid,date,date) to authenticated;

