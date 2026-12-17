-- Persist a completed focus session and award its XP in one transaction.
-- The server derives XP from the session mode and duration; clients cannot
-- choose an arbitrary reward amount or split persistence from reward delivery.
create or replace function public.complete_focus_session(
  p_client_session_id uuid,
  p_duration_minutes integer,
  p_duration_seconds integer,
  p_started_at timestamptz,
  p_mode text
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_catalog
as $function$
declare
  v_user_id uuid := auth.uid();
  v_inserted_id uuid;
  v_xp integer;
  v_new_xp integer;
  v_new_level integer;
  v_mode text := left(coalesce(nullif(trim(p_mode), ''), 'Focus'), 40);
begin
  if v_user_id is null then
    raise exception 'Unauthorized' using errcode = '42501';
  end if;
  if p_client_session_id is null
     or p_duration_minutes is null or p_duration_minutes < 1 or p_duration_minutes > 120
     or p_duration_seconds is null or p_duration_seconds < 1 or p_duration_seconds > 7200 then
    raise exception 'Invalid focus session duration or identity' using errcode = '22023';
  end if;
  if v_mode not in ('25 min', '5 min', '15 min', '45 min', 'Custom', 'Focus', 'Short Break', 'Long Break') then
    raise exception 'Invalid focus session mode' using errcode = '22023';
  end if;
  if (v_mode = '5 min' and p_duration_minutes <> 5)
     or (v_mode = '15 min' and p_duration_minutes <> 15)
     or (v_mode = '25 min' and p_duration_minutes <> 25)
     or (v_mode = '45 min' and p_duration_minutes <> 45) then
    raise exception 'Focus preset duration does not match its mode' using errcode = '22023';
  end if;
  if p_duration_seconds not between (p_duration_minutes * 60 - 59) and (p_duration_minutes * 60 + 59) then
    raise exception 'Focus duration fields do not agree' using errcode = '22023';
  end if;
  if p_started_at is null or p_started_at > now()
     or now() - p_started_at < make_interval(secs => greatest(p_duration_seconds - 15, 1)) then
    raise exception 'Focus session has not elapsed for the recorded duration' using errcode = '22023';
  end if;

  v_xp := case
    when v_mode in ('5 min', '15 min', 'Short Break', 'Long Break') then 0
    else round(p_duration_minutes * 0.5)::integer
  end;

  insert into public.focus_sessions(
    user_id, client_session_id, duration_minutes, duration_seconds,
    started_at, completed_at, xp_earned, mode
  ) values (
    v_user_id, p_client_session_id, p_duration_minutes, p_duration_seconds,
    p_started_at, now(), v_xp, v_mode
  )
  on conflict (user_id, client_session_id) do nothing
  returning id into v_inserted_id;

  if v_inserted_id is null then
    return jsonb_build_object(
      'ok', true, 'persisted', true, 'duplicate', true, 'xpAwarded', 0
    );
  end if;

  update public.profiles
  set xp = coalesce(xp, 0) + v_xp,
      level = floor((coalesce(xp, 0) + v_xp)::numeric / 100)::integer + 1
  where id = v_user_id
  returning xp, level into v_new_xp, v_new_level;

  if not found then
    raise exception 'Learner profile not found';
  end if;

  return jsonb_build_object(
    'ok', true, 'persisted', true, 'duplicate', false,
    'xpAwarded', v_xp, 'xp', v_new_xp, 'level', v_new_level
  );
end;
$function$;

revoke all on function public.complete_focus_session(uuid,integer,integer,timestamptz,text)
  from public, anon;
grant execute on function public.complete_focus_session(uuid,integer,integer,timestamptz,text)
  to authenticated;
