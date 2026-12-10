drop policy if exists "Users can manage own insights" on public.cortex_insights;
create policy "Users can manage own insights" on public.cortex_insights
  for all
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can manage their own lessons" on public.learn_lessons;
create policy "Users can manage their own lessons" on public.learn_lessons
  for all
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
