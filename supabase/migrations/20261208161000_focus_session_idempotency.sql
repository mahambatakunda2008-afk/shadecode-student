alter table public.focus_sessions
  add column if not exists client_session_id uuid,
  add column if not exists duration_seconds integer,
  add column if not exists started_at timestamptz,
  add column if not exists completed_at timestamptz;

create unique index if not exists focus_sessions_user_client_session_uidx
  on public.focus_sessions (user_id, client_session_id);

alter table public.focus_sessions
  drop constraint if exists focus_sessions_duration_seconds_check;
alter table public.focus_sessions
  add constraint focus_sessions_duration_seconds_check
  check (duration_seconds is null or duration_seconds between 1 and 7200);
