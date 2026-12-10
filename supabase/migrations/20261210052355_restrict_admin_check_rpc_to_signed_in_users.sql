begin;

-- This helper only answers whether the current signed-in user is an admin.
-- Anonymous callers have no legitimate use for the SECURITY DEFINER RPC.
revoke all on function public.is_current_user_admin() from public, anon;
grant execute on function public.is_current_user_admin() to authenticated, service_role;

commit;
