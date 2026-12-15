create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.unschedule(jobid)
from cron.job
where jobname = 'shadecode-push-dispatch';

select cron.schedule(
  'shadecode-push-dispatch',
  '* * * * *',
  $job$
    select net.http_post(
      url := 'https://zczdtffwzkctkxwmvalb.supabase.co/functions/v1/dispatch-push-outbox',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-push-dispatch-secret',
        (select decrypted_secret from vault.decrypted_secrets where name = 'push_dispatch_secret' limit 1)
      ),
      body := '{}'::jsonb
    );
  $job$
);
