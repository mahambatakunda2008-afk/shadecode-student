begin;

drop policy if exists "Users can manage own tasks" on public.tasks;
create policy "Users can manage own tasks"
  on public.tasks for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists "Users can manage own exams" on public.exams;
create policy "Users can manage own exams"
  on public.exams for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists "Users can manage own subjects" on public.subjects;
create policy "Users can manage own subjects"
  on public.subjects for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists cortex_events_insert_own on public.cortex_events;
create policy cortex_events_insert_own
  on public.cortex_events for insert to authenticated
  with check (user_id = (select auth.uid()));

drop policy if exists cortex_events_select_own on public.cortex_events;
create policy cortex_events_select_own
  on public.cortex_events for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists "admins can read traction events" on public.traction_events;
create policy "admins can read traction events"
  on public.traction_events for select to authenticated
  using (public.has_role((select auth.uid()), 'admin'::text));

drop policy if exists "users can insert own traction events" on public.traction_events;
create policy "users can insert own traction events"
  on public.traction_events for insert to authenticated
  with check ((user_id = (select auth.uid())) or user_id is null);

commit;
