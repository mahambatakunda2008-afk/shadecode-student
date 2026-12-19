-- Finance Desk discovery: return only institutions where the caller is an active
-- administrator or staff member. No client-side table access is required.
create or replace function public.list_my_school_finance_institutions()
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
  select i.id, i.name::text, i.institution_type::text, i.country_code::text, im.membership_role
  from public.platform_institution_members im
  join public.platform_institutions i on i.id = im.institution_id
  where im.user_id = auth.uid()
    and im.status = 'active'
    and im.membership_role in ('administrator', 'staff')
  order by i.name;
$function$;

revoke all on function public.list_my_school_finance_institutions() from public, anon, authenticated;
grant execute on function public.list_my_school_finance_institutions() to authenticated;
