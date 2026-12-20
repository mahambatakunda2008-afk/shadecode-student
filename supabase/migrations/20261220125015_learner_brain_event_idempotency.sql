-- Make native lesson activity event IDs race-safe across concurrent retries.
-- The Edge Function performs a fast lookup for normal duplicates; this index
-- is the authoritative guard when two retries arrive at the same time.
create unique index if not exists learner_brain_events_user_event_id_key
  on public.learner_brain_events (user_id, (metadata ->> 'eventId'))
  where metadata ? 'eventId'
    and nullif(metadata ->> 'eventId', '') is not null;
