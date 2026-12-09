-- Allow the durable learner memory event types used by lesson engagement and bounded baseline projection.
alter table public.learner_brain_events
  drop constraint if exists learner_brain_events_event_type_check;

alter table public.learner_brain_events
  add constraint learner_brain_events_event_type_check
  check (event_type = any (array[
    'request',
    'lesson_opened',
    'lesson_completed',
    'lesson_checkin',
    'lesson_section_viewed',
    'lesson_reading_time',
    'baseline_topic_snapshot',
    'generation_failed',
    'checkpoint_answered',
    'help_requested',
    'feedback'
  ]::text[]));

create index if not exists learner_brain_events_baseline_topic_idx
  on public.learner_brain_events (user_id, topic_key, created_at desc)
  where event_type = 'baseline_topic_snapshot';
