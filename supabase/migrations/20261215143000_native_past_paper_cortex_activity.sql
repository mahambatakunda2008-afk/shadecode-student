alter table public.learner_brain_events
  drop constraint if exists learner_brain_events_event_type_check;

alter table public.learner_brain_events
  add constraint learner_brain_events_event_type_check
  check (event_type = any (array[
    'request','lesson_opened','lesson_completed','lesson_checkin',
    'lesson_section_viewed','lesson_reading_time','baseline_topic_snapshot',
    'generation_failed','checkpoint_answered','help_requested','feedback',
    'past_paper_completed'
  ]::text[]));

create unique index if not exists learner_brain_events_past_paper_event_unique
  on public.learner_brain_events (user_id, ((metadata ->> 'event_id')))
  where event_type = 'past_paper_completed' and metadata ? 'event_id';