create index if not exists lesson_quiz_attempts_lesson_user_status_created_idx
  on public.lesson_quiz_attempts (lesson_id, user_id, status, created_at desc);
