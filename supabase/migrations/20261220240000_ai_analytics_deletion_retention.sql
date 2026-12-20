-- Remove telemetry rows directly attributable to an account before Auth deletion.
-- This is a final transactional cleanup guard, not a substitute for the staged
-- deletion worker's broader review of orphaned anonymous/session identifiers.

create or replace function public.purge_account_ai_analytics_before_auth_delete()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $fn$
begin
  -- These rows may contain prompts, responses, errors, session identifiers,
  -- anonymous identifiers, paths, and arbitrary JSON metadata. Deleting the
  -- whole directly-owned row is safer than trying to redact unknown payloads.
  delete from public.ai_usage_logs
   where user_id = old.id;

  -- Delete only authenticated events explicitly attributed to this account.
  -- Anonymous and other users' events are not deleted merely because a client
  -- supplied a matching session/anonymous identifier.
  delete from public.traction_events
   where user_id = old.id;

  -- exam_logs.user_id is TEXT, not an Auth FK. Match the exact canonical UUID
  -- string only; never use substring or fuzzy matching.
  delete from public.exam_logs
   where user_id = old.id::text;

  return old;
end;
$fn$;

revoke all on function public.purge_account_ai_analytics_before_auth_delete()
  from public, anon, authenticated;

drop trigger if exists auth_user_ai_analytics_departure on auth.users;
create trigger auth_user_ai_analytics_departure
before delete on auth.users
for each row execute function public.purge_account_ai_analytics_before_auth_delete();

comment on function public.purge_account_ai_analytics_before_auth_delete() is
  'Deletes telemetry rows directly attributed to a departing Auth user. Orphaned anonymous/session-linked records require separate reviewed cleanup.';
