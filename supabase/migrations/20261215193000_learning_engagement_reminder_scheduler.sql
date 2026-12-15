alter table public.notification_preferences
  add column if not exists engagement_reminders boolean not null default true,
  add column if not exists timezone text not null default 'UTC',
  add column if not exists quiet_hours_start time not null default '21:00',
  add column if not exists quiet_hours_end time not null default '08:00';

create index if not exists profiles_last_seen_engagement_idx
  on public.profiles (last_seen)
  where onboarding_complete = true and last_seen is not null;

create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.unschedule(jobid)
from cron.job
where jobname = 'shadecode-learning-engagement';

select cron.schedule(
  'shadecode-learning-engagement',
  '*/30 * * * *',
  $job$
    select net.http_post(
      url := 'https://zczdtffwzkctkxwmvalb.supabase.co/functions/v1/generate-learning-engagement',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-push-dispatch-secret',
        (select decrypted_secret from vault.decrypted_secrets where name = 'push_dispatch_secret' limit 1)
      ),
      body := '{}'::jsonb
    );
  $job$
);
