-- Make Learn progress and its one-time completion XP reward atomic.
-- A failed profile write rolls the lesson progress update back, so retries
-- cannot strand a completed lesson without its reward or double-award XP.

create or replace function public.update_learn_lesson_progress(
  p_user_id uuid,
  p_lesson_id uuid,
  p_progress integer
)
returns table (
  progress integer,
  xp integer,
  level integer,
  awarded boolean
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_current_progress integer;
  v_next_progress integer;
  v_xp integer;
  v_level integer;
  v_awarded boolean := false;
begin
  if p_user_id is null or p_lesson_id is null or p_progress is null then
    raise exception 'User, lesson, and progress are required';
  end if;

  v_next_progress := greatest(0, least(100, p_progress));

  select coalesce(l.progress, 0)::integer
    into v_current_progress
  from public.learn_lessons l
  where l.id = p_lesson_id
    and l.user_id = p_user_id
  for update;

  if not found then
    return;
  end if;

  v_next_progress := greatest(v_current_progress, v_next_progress);

  if v_next_progress > v_current_progress then
    update public.learn_lessons l
      set progress = v_next_progress,
          updated_at = now()
    where l.id = p_lesson_id
      and l.user_id = p_user_id;
  end if;

  if v_current_progress < 100 and v_next_progress = 100 then
    update public.profiles p
      set xp = coalesce(p.xp, 0) + 35,
          level = floor((coalesce(p.xp, 0) + 35)::numeric / 100)::integer + 1
    where p.id = p_user_id
    returning p.xp::integer, p.level::integer
      into v_xp, v_level;

    if not found then
      raise exception 'Cannot award lesson completion XP without a learner profile';
    end if;

    v_awarded := true;
  else
    select coalesce(p.xp, 0)::integer, coalesce(p.level, 1)::integer
      into v_xp, v_level
    from public.profiles p
    where p.id = p_user_id;

    if not found then
      raise exception 'Learner profile not found';
    end if;
  end if;

  return query select v_next_progress, v_xp, v_level, v_awarded;
end;
$$;

revoke all on function public.update_learn_lesson_progress(uuid, uuid, integer)
  from public, anon, authenticated;
grant execute on function public.update_learn_lesson_progress(uuid, uuid, integer)
  to service_role;
