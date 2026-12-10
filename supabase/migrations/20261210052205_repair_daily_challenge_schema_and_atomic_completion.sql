begin;

alter table public.daily_challenges
  add column if not exists user_id uuid references auth.users(id) on delete cascade,
  add column if not exists challenge jsonb not null default '{}'::jsonb,
  add column if not exists completed boolean not null default false,
  add column if not exists completed_at timestamptz,
  add column if not exists created_at timestamptz not null default now();

alter table public.daily_challenges
  drop constraint if exists daily_challenges_date_key;

create unique index if not exists daily_challenges_user_date_uidx
  on public.daily_challenges (user_id, date);

create unique index if not exists daily_challenges_legacy_date_uidx
  on public.daily_challenges (date)
  where user_id is null;

drop policy if exists "Challenges are viewable by all users." on public.daily_challenges;
drop policy if exists "Users can read their own daily challenges" on public.daily_challenges;
drop policy if exists "Users can create their own daily challenges" on public.daily_challenges;
drop policy if exists "Users can update their own daily challenges" on public.daily_challenges;

create policy "Users can read their own daily challenges"
  on public.daily_challenges for select to authenticated
  using (user_id = (select auth.uid()));

create policy "Users can create their own daily challenges"
  on public.daily_challenges for insert to authenticated
  with check (user_id = (select auth.uid()));

create policy "Users can update their own daily challenges"
  on public.daily_challenges for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

revoke all privileges on table public.daily_challenges from anon;
revoke all privileges on table public.daily_challenges from authenticated;
grant select, insert, update on table public.daily_challenges to authenticated;
grant all privileges on table public.daily_challenges to service_role;

create or replace function public.complete_daily_challenge(p_challenge_id uuid)
returns table (
  success boolean,
  already_completed boolean,
  xp_awarded integer,
  total_xp integer,
  level integer
)
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid;
  v_completed boolean;
  v_challenge jsonb;
  v_reward integer;
  v_total_xp integer;
  v_level integer;
  v_role text;
  v_reward_text text;
begin
  v_role := coalesce(
    nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role',
    ''
  );

  select dc.user_id, dc.completed, dc.challenge
    into v_user_id, v_completed, v_challenge
  from public.daily_challenges dc
  where dc.id = p_challenge_id
  for update;

  if not found or v_user_id is null then
    return;
  end if;

  if v_role <> 'service_role' then
    if auth.uid() is null or auth.uid() <> v_user_id then
      raise exception 'Not authorized to complete this challenge';
    end if;
  end if;

  if v_completed then
    select coalesce(p.xp, 0)::integer, coalesce(p.level, 1)::integer
      into v_total_xp, v_level
    from public.profiles p
    where p.id = v_user_id;

    return query select true, true, 0, coalesce(v_total_xp, 0), coalesce(v_level, 1);
    return;
  end if;

  v_reward_text := v_challenge ->> 'xp_reward';
  v_reward := case
    when v_reward_text ~ '^[0-9]{1,4}$' then least(v_reward_text::integer, 1000)
    else 50
  end;

  update public.daily_challenges
    set completed = true, completed_at = now()
  where id = p_challenge_id;

  update public.profiles p
    set xp = coalesce(p.xp, 0) + v_reward,
        level = floor((coalesce(p.xp, 0) + v_reward)::numeric / 100)::integer + 1
  where p.id = v_user_id
  returning p.xp::integer, p.level::integer
    into v_total_xp, v_level;

  if not found then
    raise exception 'Learner profile not found; challenge completion rolled back';
  end if;

  return query select true, false, v_reward, v_total_xp, v_level;
end;
$function$;

revoke all on function public.complete_daily_challenge(uuid) from public, anon, authenticated;
grant execute on function public.complete_daily_challenge(uuid) to service_role;

commit;
