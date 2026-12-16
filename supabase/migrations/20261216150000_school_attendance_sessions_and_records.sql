-- School attendance: secure class sessions and per-learner records.
create table if not exists public.school_attendance_sessions (
    id uuid primary key default gen_random_uuid(),
    institution_id uuid not null references public.platform_institutions(id) on delete cascade,
    group_id uuid not null references public.platform_groups(id) on delete cascade,
    attendance_date date not null,
    subject text not null default '',
    notes text not null default '',
    status text not null default 'draft' check (status in ('draft','published')),
    created_by uuid not null references auth.users(id) on delete restrict,
    updated_by uuid not null references auth.users(id) on delete restrict,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    published_at timestamptz,
    unique (group_id, attendance_date, subject)
);
create table if not exists public.school_attendance_records (
    id uuid primary key default gen_random_uuid(),
    session_id uuid not null references public.school_attendance_sessions(id) on delete cascade,
    learner_id uuid not null references auth.users(id) on delete restrict,
    attendance_status text not null check (attendance_status in ('present','absent','late','excused')),
    note text not null default '',
    marked_by uuid not null references auth.users(id) on delete restrict,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    unique (session_id, learner_id)
);
create index if not exists school_attendance_sessions_institution_date_idx
    on public.school_attendance_sessions(institution_id, attendance_date desc);
create index if not exists school_attendance_sessions_group_date_idx
    on public.school_attendance_sessions(group_id, attendance_date desc);
create index if not exists school_attendance_records_learner_idx
    on public.school_attendance_records(learner_id, session_id);
alter table public.school_attendance_sessions enable row level security;
alter table public.school_attendance_records enable row level security;
revoke all on public.school_attendance_sessions, public.school_attendance_records from anon, authenticated;

create or replace function public.save_school_attendance(
    p_institution_id uuid, p_group_id uuid, p_attendance_date date, p_records jsonb,
    p_subject text default '', p_notes text default '', p_publish boolean default false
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
    v_subject text := btrim(coalesce(p_subject, ''));
    v_notes text := btrim(coalesce(p_notes, ''));
begin
    if v_user_id is null then raise exception 'Authentication required' using errcode = '28000'; end if;
    if p_attendance_date is null or p_attendance_date > current_date + 1 or p_attendance_date < current_date - 366 then
        raise exception 'Attendance date must be within the last 366 days and no more than one day ahead' using errcode = '22023';
    end if;
    if length(v_subject) > 100 or length(v_notes) > 1000 then
        raise exception 'Subject or notes exceed the allowed length' using errcode = '22023';
    end if;
    if p_records is null or jsonb_typeof(p_records) <> 'array' then
        raise exception 'Attendance records must be a JSON array' using errcode = '22023';
    end if;
    v_record_count := jsonb_array_length(p_records);
    if v_record_count < 1 or v_record_count > 500 then
        raise exception 'Attendance must include between 1 and 500 learners' using errcode = '22023';
    end if;
    if not exists (select 1 from public.platform_groups g where g.id = p_group_id and g.institution_id = p_institution_id) then
        raise exception 'Group does not belong to this institution' using errcode = '22023';
    end if;
    select exists (
        select 1 from public.platform_institution_members im
        where im.institution_id = p_institution_id and im.user_id = v_user_id
          and im.status = 'active' and im.membership_role in ('administrator','staff')
    ) into v_is_admin;
    if not v_is_admin and (
        not exists (select 1 from public.platform_institution_members im
                    where im.institution_id = p_institution_id and im.user_id = v_user_id
                      and im.status = 'active' and im.membership_role in ('teacher','tutor'))
        or not exists (select 1 from public.platform_group_members gm
                       where gm.group_id = p_group_id and gm.user_id = v_user_id
                         and gm.status = 'active' and gm.membership_role in ('teacher','tutor'))
    ) then raise exception 'Active teacher or administrator access to this group is required' using errcode = '42501'; end if;
    select count(*) into v_expected_count from public.platform_group_members gm
    where gm.group_id = p_group_id and gm.status = 'active' and gm.membership_role = 'student';
    select count(distinct e.value->>'user_id') into v_distinct_count from jsonb_array_elements(p_records) e;
    if v_distinct_count <> v_record_count or v_record_count <> v_expected_count then
        raise exception 'Provide exactly one attendance status for every active learner in this group' using errcode = '22023';
    end if;

    insert into public.school_attendance_sessions as existing(
        institution_id, group_id, attendance_date, subject, notes, status, created_by, updated_by, published_at
    )
    values (p_institution_id, p_group_id, p_attendance_date, v_subject, v_notes,
            case when coalesce(p_publish,false) then 'published' else 'draft' end,
            v_user_id, v_user_id, case when coalesce(p_publish,false) then now() else null end)
    on conflict (group_id, attendance_date, subject) do update
       set notes = excluded.notes,
           status = case when coalesce(p_publish,false) then 'published' else existing.status end,
           updated_by = v_user_id, updated_at = now(),
           published_at = case when coalesce(p_publish,false) then coalesce(existing.published_at,now()) else existing.published_at end
    returning id into v_session_id;

    for v_record in select value from jsonb_array_elements(p_records)
    loop
        begin v_learner_id := (v_record->>'user_id')::uuid;
        exception when others then raise exception 'Each attendance record must contain a valid user_id' using errcode = '22023'; end;
        v_status := v_record->>'status';
        if v_status is null or v_status not in ('present','absent','late','excused') then
            raise exception 'Attendance status must be present, absent, late or excused' using errcode = '22023';
        end if;
        if not exists (select 1 from public.platform_group_members gm
                       where gm.group_id = p_group_id and gm.user_id = v_learner_id
                         and gm.status = 'active' and gm.membership_role = 'student') then
            raise exception 'Attendance can only be recorded for active learners in this group' using errcode = '42501';
        end if;
        insert into public.school_attendance_records(session_id, learner_id, attendance_status, note, marked_by)
        values (v_session_id, v_learner_id, v_status, left(coalesce(v_record->>'note',''),1000), v_user_id)
        on conflict (session_id, learner_id) do update
           set attendance_status = excluded.attendance_status, note = excluded.note,
               marked_by = v_user_id, updated_at = now();
    end loop;

    if coalesce(p_publish,false) then
        insert into public.app_notifications(user_id,type,priority,title,body,href,expires_at,metadata,dedupe_key)
        select r.learner_id,'attendance','normal','Attendance recorded',
               'Your attendance for ' || to_char(p_attendance_date,'DD Mon YYYY') || ' has been recorded.',
               '/notifications',now() + interval '30 days',
               jsonb_build_object('institution_id',p_institution_id,'group_id',p_group_id,'session_id',v_session_id),
               'school-attendance:' || v_session_id::text || ':' || r.learner_id::text
        from public.school_attendance_records r where r.session_id = v_session_id
        on conflict do nothing;
    end if;
    return v_session_id;
end;
$function$;
revoke all on function public.save_school_attendance(uuid,uuid,date,jsonb,text,text,boolean) from public, anon, authenticated;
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
           coalesce(nullif(btrim(p.display_name),''),nullif(btrim(p.username),''),'Learner'),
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
