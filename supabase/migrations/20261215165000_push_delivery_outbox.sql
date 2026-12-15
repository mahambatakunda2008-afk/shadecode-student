-- Durable queue between in-app notification creation and remote FCM delivery.
create table if not exists public.push_delivery_outbox (
    id uuid primary key default gen_random_uuid(),
    notification_id uuid not null unique references public.app_notifications(id) on delete cascade,
    status text not null default 'queued'
        check (status in ('queued', 'processing', 'sent', 'retry', 'dead')),
    attempts integer not null default 0 check (attempts >= 0),
    available_at timestamptz not null default now(),
    claim_token uuid,
    claimed_at timestamptz,
    last_error text,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create index if not exists push_delivery_outbox_ready_idx
    on public.push_delivery_outbox (available_at, created_at)
    where status in ('queued', 'retry');

alter table public.push_delivery_outbox enable row level security;
revoke all on table public.push_delivery_outbox from anon, authenticated;
grant all on table public.push_delivery_outbox to service_role;

create or replace function public.enqueue_notification_push()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
    insert into public.push_delivery_outbox (notification_id)
    values (new.id)
    on conflict (notification_id) do nothing;
    return new;
end;
$$;

drop trigger if exists app_notifications_enqueue_push on public.app_notifications;
create trigger app_notifications_enqueue_push
after insert on public.app_notifications
for each row execute function public.enqueue_notification_push();

create or replace function public.claim_push_delivery_outbox(p_limit integer default 20)
returns table (id uuid, notification_id uuid, claim_token uuid, attempts integer)
language plpgsql
security definer
set search_path = ''
as $$
begin
    return query
    with candidates as (
        select q.id
        from public.push_delivery_outbox q
        where (
            q.status in ('queued', 'retry')
            and q.available_at <= now()
        ) or (
            q.status = 'processing'
            and q.claimed_at < now() - interval '5 minutes'
        )
        order by q.available_at, q.created_at
        for update skip locked
        limit greatest(1, least(coalesce(p_limit, 20), 100))
    ),
    claimed as (
        update public.push_delivery_outbox q
        set status = 'processing',
            attempts = q.attempts + 1,
            claim_token = gen_random_uuid(),
            claimed_at = now(),
            updated_at = now()
        from candidates c
        where q.id = c.id
        returning q.id, q.notification_id, q.claim_token, q.attempts
    )
    select claimed.id, claimed.notification_id, claimed.claim_token, claimed.attempts
    from claimed;
end;
$$;

create or replace function public.finish_push_delivery_outbox(
    p_id uuid,
    p_claim_token uuid,
    p_success boolean,
    p_error text default null
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
    current_attempts integer;
begin
    select q.attempts into current_attempts
    from public.push_delivery_outbox q
    where q.id = p_id
      and q.claim_token = p_claim_token
      and q.status = 'processing'
    for update;

    if not found then return false; end if;

    if p_success then
        update public.push_delivery_outbox
        set status = 'sent', claim_token = null, claimed_at = null,
            last_error = null, updated_at = now()
        where id = p_id;
    elsif current_attempts >= 8 then
        update public.push_delivery_outbox
        set status = 'dead', claim_token = null, claimed_at = null,
            last_error = left(coalesce(p_error, 'Delivery failed'), 500),
            updated_at = now()
        where id = p_id;
    else
        update public.push_delivery_outbox
        set status = 'retry', claim_token = null, claimed_at = null,
            available_at = now() + make_interval(secs => least(3600, (30 * power(2, current_attempts - 1))::integer)),
            last_error = left(coalesce(p_error, 'Delivery failed'), 500),
            updated_at = now()
        where id = p_id;
    end if;
    return true;
end;
$$;

revoke all on function public.enqueue_notification_push() from public, anon, authenticated;
revoke all on function public.claim_push_delivery_outbox(integer) from public, anon, authenticated;
revoke all on function public.finish_push_delivery_outbox(uuid, uuid, boolean, text) from public, anon, authenticated;
grant execute on function public.claim_push_delivery_outbox(integer) to service_role;
grant execute on function public.finish_push_delivery_outbox(uuid, uuid, boolean, text) to service_role;
