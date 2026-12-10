create index if not exists cortex_insights_user_created_at_idx
  on public.cortex_insights (user_id, created_at desc);

create index if not exists timetable_user_start_time_idx
  on public.timetable (user_id, start_time asc);
