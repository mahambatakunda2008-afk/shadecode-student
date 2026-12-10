begin;

-- A non-partial unique index still permits multiple NULL values in PostgreSQL,
-- while allowing PostgREST to infer client_event_id as an ON CONFLICT target.
drop index if exists public.traction_events_client_event_id_key;

create unique index traction_events_client_event_id_key
  on public.traction_events (client_event_id);

commit;
