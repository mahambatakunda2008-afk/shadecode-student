-- The legacy helper accepts a client-chosen XP amount. Current application
-- paths use server-calculated increment_xp (service role) or the validated,
-- idempotent complete_focus_session RPC. No current main-branch caller uses
-- increment_profile_xp; leave the function definition for controlled rollback
-- history but remove all Data API execution grants.
revoke all on function public.increment_profile_xp(uuid, integer)
  from public, anon, authenticated;
