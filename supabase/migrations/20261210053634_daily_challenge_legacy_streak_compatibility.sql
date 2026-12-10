begin;

alter table public.daily_challenges
  add column if not exists streak integer not null default 0;

comment on column public.daily_challenges.streak is
  'Compatibility snapshot for older installed web clients. Canonical streak state lives in public.cortex_memory.current_streak.';

create index if not exists daily_challenges_user_created_idx
  on public.daily_challenges (user_id, created_at desc);

commit;
