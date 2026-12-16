-- Institution administrators/staff may inspect any group in their institution.
-- Teachers and tutors remain restricted to learner rows in groups they teach.
create or replace function public.list_authorized_group_members(p_group_id uuid)
returns table (user_id uuid, membership_role text, display_name text, username text)
language plpgsql security definer set search_path = public, pg_temp
as $function$
declare
    v_institution_id uuid;
    v_is_institution_admin boolean;
    v_group_role text;
begin
    if auth.uid() is null then raise exception 'Authentication required' using errcode = '28000'; end if;
    select g.institution_id into v_institution_id
    from public.platform_groups g where g.id = p_group_id;
    if v_institution_id is null then raise exception 'Group not found' using errcode = 'P0002'; end if;

    select exists (
        select 1 from public.platform_institution_members im
        where im.institution_id = v_institution_id and im.user_id = auth.uid()
          and im.status = 'active' and im.membership_role in ('administrator','staff')
    ) into v_is_institution_admin;

    if not v_is_institution_admin then
        select gm.membership_role into v_group_role
        from public.platform_group_members gm
        where gm.group_id = p_group_id and gm.user_id = auth.uid()
          and gm.status = 'active' and gm.membership_role in ('teacher','tutor');
        if v_group_role is null then
            raise exception 'Active teacher or tutor membership in this group is required' using errcode = '42501';
        end if;
        if not exists (
            select 1 from public.platform_institution_members im
            where im.institution_id = v_institution_id and im.user_id = auth.uid()
              and im.status = 'active' and im.membership_role in ('teacher','tutor')
        ) then raise exception 'No active teaching membership in this institution' using errcode = '42501'; end if;
    end if;

    return query
    select gm.user_id, gm.membership_role,
           coalesce(nullif(btrim(p.display_name), ''), nullif(btrim(p.username), ''), 'School member'),
           p.username
    from public.platform_group_members gm
    left join public.profiles p on p.id = gm.user_id
    where gm.group_id = p_group_id and gm.status = 'active'
      and (v_is_institution_admin or gm.membership_role = 'student')
    order by case when gm.membership_role = 'student' then 0 else 1 end,
             coalesce(nullif(btrim(p.display_name), ''), nullif(btrim(p.username), ''), 'School member');
end;
$function$;
revoke all on function public.list_authorized_group_members(uuid) from public, anon, authenticated;
grant execute on function public.list_authorized_group_members(uuid) to authenticated;

create or replace function public.set_institution_member(
    p_institution_id uuid, p_user_id uuid, p_membership_role text, p_status text default 'active'
) returns void
language plpgsql security definer set search_path = public, pg_temp
as $function$
begin
    if auth.uid() is null then raise exception 'Authentication required' using errcode = '28000'; end if;
    if not exists (
        select 1 from public.platform_institution_members im
        where im.institution_id = p_institution_id and im.user_id = auth.uid()
          and im.status = 'active' and im.membership_role = 'administrator'
    ) then raise exception 'Institution administrator access required' using errcode = '42501'; end if;
    if p_membership_role is null or p_membership_role not in ('student','teacher','parent','guardian','tutor','administrator','staff','content_author') then
        raise exception 'Unsupported institution role' using errcode = '22023';
    end if;
    if p_status is null or p_status not in ('pending','active','suspended','revoked') then
        raise exception 'Unsupported membership status' using errcode = '22023';
    end if;
    if not exists (select 1 from auth.users u where u.id = p_user_id) then
        raise exception 'User account not found' using errcode = 'P0002';
    end if;
    if p_user_id = auth.uid() and (p_membership_role <> 'administrator' or p_status <> 'active') then
        raise exception 'You cannot remove or downgrade your own active administrator access' using errcode = '42501';
    end if;

    insert into public.platform_institution_members(institution_id, user_id, membership_role, status)
    values (p_institution_id, p_user_id, p_membership_role, p_status)
    on conflict (institution_id, user_id) do update
       set membership_role = excluded.membership_role, status = excluded.status, updated_at = now();
end;
$function$;
revoke all on function public.set_institution_member(uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function public.set_institution_member(uuid, uuid, text, text) to authenticated;
