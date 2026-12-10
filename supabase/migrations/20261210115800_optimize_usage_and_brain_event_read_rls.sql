drop policy if exists "Users can read own ai_usage_logs" on public.ai_usage_logs;
create policy "Users can read own ai_usage_logs" on public.ai_usage_logs
  for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Learners can read their own brain memory" on public.learner_brain_events;
create policy "Learners can read their own brain memory" on public.learner_brain_events
  for select to authenticated
  using ((select auth.uid()) = user_id);
