-- Event-driven learning notifications. Every producer is tied to a durable,
-- user-owned product event and uses a stable dedupe key.
create or replace function public.emit_learning_notification(
  p_user_id uuid,
  p_type text,
  p_title text,
  p_body text,
  p_href text,
  p_dedupe_key text,
  p_metadata jsonb default '{}'::jsonb,
  p_priority text default 'normal'
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_user_id is null or nullif(trim(p_dedupe_key), '') is null then return; end if;
  insert into public.app_notifications (
    user_id, type, priority, title, body, href, metadata, dedupe_key
  ) values (
    p_user_id,
    left(coalesce(p_type, 'system'), 64),
    case when p_priority in ('low','normal','high','urgent') then p_priority else 'normal' end,
    left(coalesce(p_title, 'Shadecode Student'), 160),
    left(coalesce(p_body, ''), 500),
    nullif(left(coalesce(p_href, ''), 500), ''),
    coalesce(p_metadata, '{}'::jsonb),
    left(p_dedupe_key, 240)
  )
  on conflict (dedupe_key) do nothing;
end;
$$;

create or replace function public.notify_generated_lesson_ready()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform public.emit_learning_notification(
    new.user_id, 'lesson_ready', 'Your lesson is ready',
    coalesce(nullif(new.title, ''), 'Your new lesson') || ' is ready to study.',
    '/learn', 'lesson-ready:' || new.id,
    jsonb_build_object('lessonId', new.id, 'subjectId', new.subject_id, 'topic', new.topic)
  );
  return new;
end;
$$;
drop trigger if exists generated_lessons_notify_ready on public.generated_lessons;
create trigger generated_lessons_notify_ready after insert on public.generated_lessons
for each row execute function public.notify_generated_lesson_ready();

create or replace function public.notify_focus_session_completed()
returns trigger language plpgsql security definer set search_path = '' as $$
declare minutes integer;
begin
  minutes := greatest(0, coalesce(new.duration_minutes, 0));
  if new.completed_at is null or minutes < 10 or lower(coalesce(new.mode, 'focus')) in ('short break','long break','break') then
    return new;
  end if;
  perform public.emit_learning_notification(
    new.user_id, 'study_session', 'Focus session complete',
    'You completed ' || minutes::text || ' minutes of focused study. Your progress is saved.',
    '/focus', 'focus-session:' || new.id::text,
    jsonb_build_object('sessionId', new.id, 'durationMinutes', minutes, 'xpEarned', new.xp_earned)
  );
  return new;
end;
$$;
drop trigger if exists focus_sessions_notify_completed on public.focus_sessions;
create trigger focus_sessions_notify_completed after insert or update of completed_at on public.focus_sessions
for each row execute function public.notify_focus_session_completed();

create or replace function public.notify_achievement_unlocked()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform public.emit_learning_notification(
    new.user_id, 'achievement', 'Achievement unlocked: ' || new.title,
    coalesce(nullif(new.description, ''), 'You reached a new learning milestone.'),
    '/achievements', 'achievement:' || new.user_id::text || ':' || new.achievement_id,
    jsonb_build_object('achievementId', new.achievement_id, 'rarity', new.rarity, 'xpReward', new.xp_reward),
    case when new.rarity in ('epic','legendary') then 'high' else 'normal' end
  );
  return new;
end;
$$;
drop trigger if exists user_achievements_notify_unlocked on public.user_achievements;
create trigger user_achievements_notify_unlocked after insert on public.user_achievements
for each row execute function public.notify_achievement_unlocked();

create or replace function public.notify_cortex_insight_created()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.user_id is null or nullif(trim(new.insight), '') is null then return new; end if;
  perform public.emit_learning_notification(
    new.user_id, 'cortex_insight', 'A new learning insight is ready',
    left(new.insight, 240), '/insights', 'cortex-insight:' || new.id::text,
    jsonb_build_object('insightId', new.id)
  );
  return new;
end;
$$;
drop trigger if exists cortex_insights_notify_created on public.cortex_insights;
create trigger cortex_insights_notify_created after insert on public.cortex_insights
for each row execute function public.notify_cortex_insight_created();

create or replace function public.notify_study_plan_created()
returns trigger language plpgsql security definer set search_path = '' as $$
declare subject_count integer;
begin
  if new.is_active is not true then return new; end if;
  subject_count := coalesce(array_length(new.subjects, 1), 0);
  perform public.emit_learning_notification(
    new.user_id, 'study_plan_ready', 'Your study plan is ready',
    'Your plan for ' || subject_count::text || ' subject' || case when subject_count = 1 then '' else 's' end || ' is ready. Open it to see your next steps.',
    '/study-plan', 'study-plan:' || new.id::text,
    jsonb_build_object('studyPlanId', new.id, 'examDate', new.exam_date, 'subjects', to_jsonb(new.subjects))
  );
  return new;
end;
$$;
drop trigger if exists study_plans_notify_created on public.study_plans;
create trigger study_plans_notify_created after insert on public.study_plans
for each row execute function public.notify_study_plan_created();

create or replace function public.notify_lesson_quiz_completed()
returns trigger language plpgsql security definer set search_path = '' as $$
declare score_text text;
begin
  if new.status <> 'completed' or old.status = 'completed' then return new; end if;
  score_text := coalesce(new.result->>'score', new.result->>'percentage');
  perform public.emit_learning_notification(
    new.user_id, 'lesson_progress', 'Quiz results are ready',
    case when score_text ~ '^\\d+(\\.\\d+)?$'
      then 'You scored ' || score_text || '%. Review your answers and strengthen any gaps.'
      else 'Your quiz is complete. Review your answers and strengthen any gaps.' end,
    '/learn', 'lesson-quiz:' || new.id::text,
    jsonb_build_object('attemptId', new.id, 'lessonId', new.lesson_id, 'score', new.result->'score')
  );
  return new;
end;
$$;
drop trigger if exists lesson_quiz_attempts_notify_completed on public.lesson_quiz_attempts;
create trigger lesson_quiz_attempts_notify_completed after update of status on public.lesson_quiz_attempts
for each row execute function public.notify_lesson_quiz_completed();

revoke all on function public.emit_learning_notification(uuid,text,text,text,text,text,jsonb,text) from public, anon, authenticated;
revoke all on function public.notify_generated_lesson_ready() from public, anon, authenticated;
revoke all on function public.notify_focus_session_completed() from public, anon, authenticated;
revoke all on function public.notify_achievement_unlocked() from public, anon, authenticated;
revoke all on function public.notify_cortex_insight_created() from public, anon, authenticated;
revoke all on function public.notify_study_plan_created() from public, anon, authenticated;
revoke all on function public.notify_lesson_quiz_completed() from public, anon, authenticated;
grant execute on function public.emit_learning_notification(uuid,text,text,text,text,text,jsonb,text) to service_role;
