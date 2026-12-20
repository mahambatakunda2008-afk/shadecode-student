-- Point the invoker-secured public leaderboard view at the allow-listed projection,
-- not at profiles (whose RLS policy correctly restricts reads to the profile owner).
CREATE OR REPLACE VIEW public.leaderboard_profiles
WITH (security_barrier = true, security_invoker = true)
AS
SELECT id, username, xp, season_xp, level, streak
FROM public.leaderboard_profile_projection;

GRANT SELECT ON public.leaderboard_profiles TO anon, authenticated;
