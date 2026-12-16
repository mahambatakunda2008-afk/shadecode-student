-- Secure roster reads for the separate Teacher and Administration clients.
-- Teachers/tutors can see learners in their assigned groups only.
-- Institution administrators/staff can see all members in their institution groups.

create or replace function public.list_authorized_group_members(p_group_id uuid)
returns table (
    user_id uuid,
    membership_role text,
    display_name text,
    username text
)
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
    v_institution_id uuid;
    v_group_role text;
    v_is_institution_admin boolean;
begin
    if auth.uid() is null then
        raise exception 'Authentication required' using errcode = '28000';
    end if;

    select g.institution_id into v_institution_id
    from public.platform_groups g where g.id = p_group_id;

    if v_institution_id is null then
        raise exception 'Group not found' using errcode = 'P0002';
    end if;

    select gm.membership_role into v_group_role
    from public.platform_group_members gm
    where gm.group_id = p_group_id
      and gm.user_id = auth.uid()
      and gm.status = 'active'
      and gm.membership_role in ('teacher', 'tutor', 'administrator', 'staff');

    if v_group_role is null then
        raise exception 'You are not an active teaching or administration member of this group'
            using errcode = '42501';
    end if;

    select exists (
        select 1 from public.platform_institution_members im
        where im.institution_id = v_institution_id
          and im.user_id = auth.uid()
          and im.status = 'active'
          and im.membership_role in ('administrator', 'staff')
    ) into v_is_institution_admin;

    if not exists (
        select 1 from public.platform_institution_members im
        where im.institution_id = v_institution_id
          and im.user_id = auth.uid()
          and im.status = 'active'
          and im.membership_role in ('teacher', 'tutor', 'administrator', 'staff')
    ) then
        raise exception 'No active institution membership' using errcode = '42501';
    end if;

    return query
    select gm.user_id, gm.membership_role,
           coalesce(nullif(btrim(p.display_name), ''), nullif(btrim(p.username), ''), 'School member'),
           p.username
    from public.platform_group_members gm
    left join public.profiles p on p.id = gm.user_id
    where gm.group_id = p_group_id
      and gm.status = 'active'
      and (v_is_institution_admin or gm.membership_role = 'student')
    order by case when gm.membership_role = 'student' then 0 else 1 end,
             coalesce(nullif(btrim(p.display_name), ''), nullif(btrim(p.username), ''), 'School member');
end;
$function$;

revoke all on function public.list_authorized_group_members(uuid) from public, anon, authenticated;
grant execute on function public.list_authorized_group_members(uuid) to authenticated;

create or replace function public.list_authorized_institution_members(p_institution_id uuid)
returns table (
    user_id uuid,
    membership_role text,
    status text,
    display_name text,
    username text
)
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
begin
    if auth.uid() is null then
        raise exception 'Authentication required' using errcode = '28000';
    end if;

    if not exists (
        select 1 from public.platform_institution_members im
        where im.institution_id = p_institution_id
          and im.user_id = auth.uid()
          and im.status = 'active'
          and im.membership_role in ('administrator', 'staff')
    ) then
        raise exception 'Institution administrator access required' using errcode = '42501';
    end if;

    return query
    select im.user_id, im.membership_role, im.status,
           coalesce(nullif(btrim(p.display_name), ''), nullif(btrim(p.username), ''), 'School member'),
           p.username
    from public.platform_institution_members im
    left join public.profiles p on p.id = im.user_id
    where im.institution_id = p_institution_id
    order by im.membership_role,
             coalesce(nullif(btrim(p.display_name), ''), nullif(btrim(p.username), ''), 'School member');
end;
$function$;

revoke all on function public.list_authorized_institution_members(uuid) from public, anon, authenticated;
grant execute on function public.list_authorized_institution_members(uuid) to authenticated;
