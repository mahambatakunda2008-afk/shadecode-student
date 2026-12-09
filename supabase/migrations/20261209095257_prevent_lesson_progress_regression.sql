-- Lesson progress is monotonic: stale offline devices must never roll back
-- a learner's newer cloud progress or completed state.
create or replace function public.prevent_lesson_progress_regression()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if old.progress is not null and new.progress is not null then
    new.progress := greatest(old.progress, new.progress);
  elsif old.progress is not null then
    new.progress := old.progress;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_prevent_lesson_progress_regression on public.learn_lessons;
create trigger trg_prevent_lesson_progress_regression
before update of progress on public.learn_lessons
for each row
execute function public.prevent_lesson_progress_regression();
