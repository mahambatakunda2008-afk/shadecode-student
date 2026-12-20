-- Keep the public leaderboard projection separate from private learner profiles.
-- The public view runs with invoker permissions and reads only this allow-listed projection.

CREATE TABLE IF NOT EXISTS public.leaderboard_profile_projection (
  id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  username text,
  xp integer,
  season_xp integer,
  level integer,
  streak integer
);

ALTER TABLE public.leaderboard_profile_projection ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Public leaderboard projection is readable" ON public.leaderboard_profile_projection;
CREATE POLICY "Public leaderboard projection is readable"
  ON public.leaderboard_profile_projection
  FOR SELECT
  TO anon, authenticated
  USING (true);

REVOKE ALL ON TABLE public.leaderboard_profile_projection FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.leaderboard_profile_projection TO anon, authenticated;

CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION private.sync_leaderboard_profile_projection()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $function$
BEGIN
  IF TG_OP = 'DELETE' THEN
    DELETE FROM public.leaderboard_profile_projection WHERE id = OLD.id;
    RETURN OLD;
  END IF;

  INSERT INTO public.leaderboard_profile_projection (id, username, xp, season_xp, level, streak)
  VALUES (NEW.id, NEW.username, NEW.xp, NEW.season_xp, NEW.level, NEW.streak)
  ON CONFLICT (id) DO UPDATE
  SET username = EXCLUDED.username,
      xp = EXCLUDED.xp,
      season_xp = EXCLUDED.season_xp,
      level = EXCLUDED.level,
      streak = EXCLUDED.streak;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION private.sync_leaderboard_profile_projection() FROM PUBLIC, anon, authenticated;

INSERT INTO public.leaderboard_profile_projection (id, username, xp, season_xp, level, streak)
SELECT id, username, xp, season_xp, level, streak
FROM public.profiles
ON CONFLICT (id) DO UPDATE
SET username = EXCLUDED.username,
    xp = EXCLUDED.xp,
    season_xp = EXCLUDED.season_xp,
    level = EXCLUDED.level,
    streak = EXCLUDED.streak;

DROP TRIGGER IF EXISTS sync_leaderboard_profile_projection ON public.profiles;
CREATE TRIGGER sync_leaderboard_profile_projection
AFTER INSERT OR UPDATE OR DELETE ON public.profiles
FOR EACH ROW
EXECUTE FUNCTION private.sync_leaderboard_profile_projection();

ALTER VIEW public.leaderboard_profiles
  SET (security_barrier = true, security_invoker = true);
