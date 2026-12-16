-- Serialize institution creation per authenticated user to prevent concurrent duplicate schools.
create or replace function public.create_school_institution(
    p_name text,
    p_institution_type text default 'school',
    p_country_code text default null
)
returns uuid
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $function$
declare
    v_user_id uuid := auth.uid();
    v_institution_id uuid;
    v_name text := btrim(coalesce(p_name, ''));
    v_type text := lower(btrim(coalesce(p_institution_type, 'school')));
    v_country text := upper(btrim(coalesce(p_country_code, '')));
begin
    if v_user_id is null then raise exception 'Authentication required' using errcode = '28000'; end if;
    if length(v_name) not between 2 and 120 then
        raise exception 'Institution name must contain 2 to 120 characters' using errcode = '22023';
    end if;
    if v_type not in ('school','university','polytechnic','college','tvet','vocational','training','organization') then
        raise exception 'Unsupported institution type' using errcode = '22023';
    end if;
    if v_country <> '' and v_country !~ '^[A-Z]{2}$' then
        raise exception 'Country code must be a two-letter ISO code' using errcode = '22023';
    end if;

    perform 1 from auth.users u
    where u.id = v_user_id and u.email_confirmed_at is not null
    for update;
    if not found then
        raise exception 'Verify your email address before creating an institution' using errcode = '42501';
    end if;
    if exists (
        select 1 from public.platform_institution_members im
        where im.user_id = v_user_id and im.membership_role = 'administrator' and im.status = 'active'
    ) then raise exception 'This account already administers an institution' using errcode = '23505'; end if;

    insert into public.platform_institutions(name, institution_type, country_code, metadata)
    values (v_name, v_type, nullif(v_country, ''),
            jsonb_build_object('created_by', v_user_id, 'created_via', 'self_service'))
    returning id into v_institution_id;

    insert into public.platform_institution_members(institution_id, user_id, membership_role, status)
    values (v_institution_id, v_user_id, 'administrator', 'active');
    return v_institution_id;
end;
$function$;
revoke all on function public.create_school_institution(text, text, text) from public, anon, authenticated;
grant execute on function public.create_school_institution(text, text, text) to authenticated;
