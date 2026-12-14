create table if not exists public.native_ai_generation_limits (
  user_id uuid primary key references auth.users(id) on delete cascade,
  window_started_at timestamptz not null default now(),
  request_count integer not null default 0 check (request_count >= 0),
  updated_at timestamptz not null default now()
);

alter table public.native_ai_generation_limits enable row level security;

create or replace function public.consume_native_ai_generation_slot(p_user_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_count integer;
begin
  if p_user_id is null then
    return false;
  end if;

  insert into public.native_ai_generation_limits (user_id, window_started_at, request_count, updated_at)
  values (p_user_id, now(), 1, now())
  on conflict (user_id) do update
    set window_started_at = case
          when public.native_ai_generation_limits.window_started_at <= now() - interval '1 minute'
            then now()
          else public.native_ai_generation_limits.window_started_at
        end,
        request_count = case
          when public.native_ai_generation_limits.window_started_at <= now() - interval '1 minute'
            then 1
          else public.native_ai_generation_limits.request_count + 1
        end,
        updated_at = now()
  returning request_count into v_count;

  return v_count <= 4;
end;
$$;

revoke all on function public.consume_native_ai_generation_slot(uuid) from public, anon, authenticated;
grant execute on function public.consume_native_ai_generation_slot(uuid) to service_role;
