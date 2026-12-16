-- Harden JSON validation and preserve published state when an attendance draft is saved.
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
        from public.school_attendance_records r where r.session_id=v_session_id
        on conflict do nothing;
    end if;
    return v_session_id;
end;
$function$;
revoke all on function public.save_school_attendance(uuid,uuid,date,jsonb,text,text,boolean) from public,anon,authenticated;
grant execute on function public.save_school_attendance(uuid,uuid,date,jsonb,text,text,boolean) to authenticated;
