-- Administration workflows for canonical institutional records.
-- All SECURITY DEFINER functions use a fixed search_path, require auth.uid(),
-- and are executable only by authenticated users after explicit role checks.

create or replace function public.list_authorized_institution_groups(p_institution_id uuid)
returns table (id uuid, parent_group_id uuid, name text, group_type text, created_at timestamptz)
language plpgsql security definer set search_path = public, pg_temp
as $function$
begin
    if auth.uid() is null then raise exception 'Authentication required' using errcode = '28000'; end if;
    if not exists (
        select 1 from public.platform_institution_members im
        where im.institution_id = p_institution_id and im.user_id = auth.uid()
          and im.status = 'active' and im.membership_role in ('administrator', 'staff')
    ) then raise exception 'Institution administrator access required' using errcode = '42501'; end if;
    return query select g.id, g.parent_group_id, g.name, g.group_type, g.created_at
    from public.platform_groups g where g.institution_id = p_institution_id order by g.name;
end;
$function$;
revoke all on function public.list_authorized_institution_groups(uuid) from public, anon, authenticated;
grant execute on function public.list_authorized_institution_groups(uuid) to authenticated;

create or replace function public.create_institution_group(
    p_institution_id uuid, p_name text, p_group_type text, p_parent_group_id uuid default null
) returns uuid
language plpgsql security definer set search_path = public, pg_temp
as $function$
declare v_group_id uuid;
begin
    if auth.uid() is null then raise exception 'Authentication required' using errcode = '28000'; end if;
    if length(btrim(coalesce(p_name, ''))) not between 2 and 100 then
        raise exception 'Group name must contain 2 to 100 characters' using errcode = '22023';
    end if;
    if p_group_type is null or p_group_type not in ('class','cohort','department','programme','course','club','study_group','other') then
        raise exception 'Unsupported group type' using errcode = '22023';
    end if;
    if not exists (
        select 1 from public.platform_institution_members im
        where im.institution_id = p_institution_id and im.user_id = auth.uid()
          and im.status = 'active' and im.membership_role = 'administrator'
    ) then raise exception 'Institution administrator access required' using errcode = '42501'; end if;
    if p_parent_group_id is not null and not exists (
        select 1 from public.platform_groups g where g.id = p_parent_group_id and g.institution_id = p_institution_id
    ) then raise exception 'Parent group must belong to the same institution' using errcode = '22023'; end if;

    insert into public.platform_groups(institution_id, parent_group_id, name, group_type)
    values (p_institution_id, p_parent_group_id, btrim(p_name), p_group_type)
    returning id into v_group_id;

    insert into public.platform_group_members(group_id, user_id, membership_role, status)
    values (v_group_id, auth.uid(), 'administrator', 'active')
    on conflict (group_id, user_id) do update
       set membership_role = 'administrator', status = 'active', updated_at = now();
    return v_group_id;
end;
$function$;
revoke all on function public.create_institution_group(uuid, text, text, uuid) from public, anon, authenticated;
grant execute on function public.create_institution_group(uuid, text, text, uuid) to authenticated;

create or replace function public.search_institution_user_directory(p_institution_id uuid, p_query text)
returns table (user_id uuid, email text, display_name text, username text)
language plpgsql security definer set search_path = public, auth, pg_temp
as $function$
declare v_query text := btrim(coalesce(p_query, ''));
begin
    if auth.uid() is null then raise exception 'Authentication required' using errcode = '28000'; end if;
    if length(v_query) < 3 then raise exception 'Search requires at least 3 characters' using errcode = '22023'; end if;
    if not exists (
        select 1 from public.platform_institution_members im
        where im.institution_id = p_institution_id and im.user_id = auth.uid()
          and im.status = 'active' and im.membership_role = 'administrator'
    ) then raise exception 'Institution administrator access required' using errcode = '42501'; end if;

    return query
    select u.id, u.email::text,
           coalesce(nullif(btrim(p.display_name), ''), nullif(btrim(p.username), ''), u.email::text),
           p.username
    from auth.users u left join public.profiles p on p.id = u.id
    where (u.email ilike '%' || v_query || '%' or p.display_name ilike '%' || v_query || '%' or p.username ilike '%' || v_query || '%')
      and not exists (select 1 from public.platform_institution_members im
                      where im.institution_id = p_institution_id and im.user_id = u.id)
    order by u.email limit 20;
end;
$function$;
revoke all on function public.search_institution_user_directory(uuid, text) from public, anon, authenticated;
grant execute on function public.search_institution_user_directory(uuid, text) to authenticated;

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
    insert into public.platform_institution_members(institution_id, user_id, membership_role, status)
    values (p_institution_id, p_user_id, p_membership_role, p_status)
    on conflict (institution_id, user_id) do update
       set membership_role = excluded.membership_role, status = excluded.status, updated_at = now();
end;
$function$;
revoke all on function public.set_institution_member(uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function public.set_institution_member(uuid, uuid, text, text) to authenticated;

create or replace function public.set_institution_group_member(
    p_institution_id uuid, p_group_id uuid, p_user_id uuid, p_membership_role text, p_status text default 'active'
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
    if not exists (select 1 from public.platform_groups g where g.id = p_group_id and g.institution_id = p_institution_id) then
        raise exception 'Group does not belong to this institution' using errcode = '22023';
    end if;
    if p_membership_role is null or p_membership_role not in ('student','teacher','parent','guardian','tutor','administrator','staff') then
        raise exception 'Unsupported group role' using errcode = '22023';
    end if;
    if p_status is null or p_status not in ('pending','active','suspended','revoked') then
        raise exception 'Unsupported membership status' using errcode = '22023';
    end if;
    if not exists (
        select 1 from public.platform_institution_members im
        where im.institution_id = p_institution_id and im.user_id = p_user_id
          and im.status = 'active' and im.membership_role = p_membership_role
    ) then raise exception 'User must have a matching active institution membership first' using errcode = '22023'; end if;

    insert into public.platform_group_members(group_id, user_id, membership_role, status)
    values (p_group_id, p_user_id, p_membership_role, p_status)
    on conflict (group_id, user_id) do update
       set membership_role = excluded.membership_role, status = excluded.status, updated_at = now();
end;
$function$;
revoke all on function public.set_institution_group_member(uuid, uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function public.set_institution_group_member(uuid, uuid, uuid, text, text) to authenticated;

create or replace function public.list_authorized_school_announcements(p_institution_id uuid, p_group_id uuid default null)
returns table (id uuid, group_id uuid, title text, body text, priority text, published_at timestamptz, author_id uuid)
language plpgsql security definer set search_path = public, pg_temp
as $function$
declare v_is_admin boolean;
begin
    if auth.uid() is null then raise exception 'Authentication required' using errcode = '28000'; end if;
    select exists (
        select 1 from public.platform_institution_members im
        where im.institution_id = p_institution_id and im.user_id = auth.uid()
          and im.status = 'active' and im.membership_role in ('administrator','staff')
    ) into v_is_admin;

    if not v_is_admin then
        if p_group_id is null or not exists (
            select 1
            from public.platform_institution_members im
            join public.platform_group_members gm on gm.user_id = im.user_id
            join public.platform_groups g on g.id = gm.group_id
            where im.institution_id = p_institution_id and im.user_id = auth.uid()
              and im.status = 'active' and im.membership_role in ('teacher','tutor')
              and gm.group_id = p_group_id and gm.status = 'active'
              and gm.membership_role in ('teacher','tutor') and g.institution_id = p_institution_id
        ) then raise exception 'Teacher access to this group is required' using errcode = '42501'; end if;
    elsif p_group_id is not null and not exists (
        select 1 from public.platform_groups g where g.id = p_group_id and g.institution_id = p_institution_id
    ) then raise exception 'Group does not belong to this institution' using errcode = '22023'; end if;

    return query
    select a.id, a.group_id, a.title, a.body, a.priority, a.published_at, a.author_id
    from public.school_announcements a
    where a.institution_id = p_institution_id
      and (p_group_id is null or a.group_id is null or a.group_id = p_group_id)
    order by a.published_at desc limit 100;
end;
$function$;
revoke all on function public.list_authorized_school_announcements(uuid, uuid) from public, anon, authenticated;
grant execute on function public.list_authorized_school_announcements(uuid, uuid) to authenticated;
