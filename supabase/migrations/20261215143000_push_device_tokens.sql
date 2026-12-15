-- FCM device token registry. Tokens are server-managed only.
-- Authenticated clients must register/revoke through verified Edge Functions;
-- raw FCM tokens are never readable through the public Data API.

create table if not exists public.push_device_tokens (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references auth.users(id) on delete cascade,
    installation_id text not null check (char_length(installation_id) between 16 and 128),
    platform text not null default 'android' check (platform in ('android')),
    fcm_token text not null check (char_length(fcm_token) between 32 and 4096),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    constraint push_device_tokens_installation_unique unique (installation_id),
    constraint push_device_tokens_fcm_token_unique unique (fcm_token)
);

create index if not exists push_device_tokens_user_idx
    on public.push_device_tokens (user_id);

alter table public.push_device_tokens enable row level security;

revoke all on table public.push_device_tokens from anon, authenticated;
grant all on table public.push_device_tokens to service_role;

comment on table public.push_device_tokens is
    'Server-managed FCM registrations. Never expose raw tokens to authenticated clients.';
