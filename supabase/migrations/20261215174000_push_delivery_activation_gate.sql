-- Keep queued notifications intact until Firebase credentials and Android apps are ready.
create table if not exists public.push_delivery_settings (
    id boolean primary key default true check (id),
    enabled boolean not null default false,
    updated_at timestamptz not null default now()
);
alter table public.push_delivery_settings enable row level security;
revoke all on table public.push_delivery_settings from anon, authenticated;
grant all on table public.push_delivery_settings to service_role;
insert into public.push_delivery_settings (id, enabled)
values (true, false)
on conflict (id) do nothing;
