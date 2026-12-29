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

  if has_function_privilege('anon', 'public.increment_profile_xp(uuid,integer)', 'EXECUTE') then
    raise exception 'Anonymous users can execute the legacy arbitrary XP helper';
  end if;
  if has_function_privilege('authenticated', 'public.increment_profile_xp(uuid,integer)', 'EXECUTE') then
    raise exception 'Authenticated users can choose arbitrary XP amounts through the legacy helper';
  end if;
end $$;

-- Prove that a retry cannot duplicate XP and break modes award none.
do $$
declare
  v_user_id uuid := gen_random_uuid();
  v_session_id uuid := gen_random_uuid();
  v_first jsonb;
  v_retry jsonb;
  v_break jsonb;
  v_xp integer;
begin
  insert into public.profiles(id, xp, level) values (v_user_id, 0, 1);
  perform set_config('request.jwt.claim.sub', v_user_id::text, true);

  v_first := public.complete_focus_session(
    v_session_id, 1, 1, now() - interval '3 seconds', 'Custom'
  );
  v_retry := public.complete_focus_session(
    v_session_id, 1, 1, now() - interval '3 seconds', 'Custom'
  );

  select xp into v_xp from public.profiles where id = v_user_id;
  if v_first->>'xpAwarded' <> '1' or v_retry->>'duplicate' <> 'true'
     or v_retry->>'xpAwarded' <> '0' or v_xp <> 1 then
    raise exception 'Focus retry duplicated or lost its XP award';
  end if;

  v_break := public.complete_focus_session(
    gen_random_uuid(), 5, 241, now() - interval '230 seconds', '5 min'
  );
  select xp into v_xp from public.profiles where id = v_user_id;
  if v_break->>'xpAwarded' <> '0' or v_xp <> 1 then
    raise exception 'Break session incorrectly awarded XP';
  end if;
end $$;
rollback;
