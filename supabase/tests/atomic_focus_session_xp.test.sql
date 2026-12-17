-- Contract check for atomic, server-calculated focus-session rewards.
-- Run with psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/atomic_focus_session_xp.test.sql
begin;
do $$
declare
  v_definition text;
  v_signature regprocedure := 'public.complete_focus_session(uuid,integer,integer,timestamptz,text)'::regprocedure;
begin
  select lower(pg_get_functiondef(v_signature)) into v_definition;

  if position('auth.uid()' in v_definition) = 0 then
    raise exception 'Focus completion does not bind the session to the authenticated learner';
  end if;
  if position('on conflict (user_id, client_session_id) do nothing' in v_definition) = 0 then
    raise exception 'Focus completion is missing its idempotency boundary';
  end if;
  if position('if v_inserted_id is null' in v_definition) = 0 then
    raise exception 'Duplicate focus completions could award XP again';
  end if;
  if position('round(p_duration_minutes * 0.5)' in v_definition) = 0 then
    raise exception 'Focus XP is not calculated by the server from duration';
  end if;
  if position('update public.profiles' in v_definition) = 0 then
    raise exception 'Focus XP is not updated in the completion transaction';
  end if;
  if position('p_started_at' in v_definition) = 0
     or position('make_interval(secs =>' in v_definition) = 0 then
    raise exception 'Focus completion does not verify elapsed session time';
  end if;
  if position('p_xp' in v_definition) > 0 then
    raise exception 'Focus completion must not accept a client-supplied XP amount';
  end if;
  if has_function_privilege('anon', v_signature, 'EXECUTE') then
    raise exception 'Anonymous users can execute focus completion';
  end if;
  if not has_function_privilege('authenticated', v_signature, 'EXECUTE') then
    raise exception 'Authenticated users cannot execute focus completion';
  end if;
end $$;
rollback;
