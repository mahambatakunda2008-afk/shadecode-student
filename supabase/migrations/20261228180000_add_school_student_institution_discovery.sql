-- Restore the student institution discovery RPC used by the application.
-- Keep the function read-only and scoped to the authenticated caller's active
-- student memberships. Do not accept a user_id argument from the client.
create or replace function public.list_my_school_student_institutions()
returns table (
  institution_id uuid,
  institution_name text,
  institution_type text,
  country_code text,
  membership_role text
)
language sql
stable
security definer
set search_path = public, pg_temp
as $function$
  select
    i.id,
    i.name::text,
    i.institution_type::text,
    i.country_code::text,
    im.membership_role
  from public.platform_institution_members im
  join public.platform_institutions i
    on i.id = im.institution_id
  where im.user_id = auth.uid()
    and im.status = 'active'
    and im.membership_role = 'student'
  order by i.name;
$function$;

revoke all on function public.list_my_school_student_institutions()
  from public, anon, authenticated;
grant execute on function public.list_my_school_student_institutions()
  to authenticated;

comment on function public.list_my_school_student_institutions() is
  'Returns only institutions where the authenticated caller has an active student membership.';
