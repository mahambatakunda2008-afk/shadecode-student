create index if not exists learner_brain_events_user_type_recent_idx
  on public.learner_brain_events (user_id, event_type, created_at desc);