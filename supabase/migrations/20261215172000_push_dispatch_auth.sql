-- Store only a one-way hash of the internal dispatcher credential.
create table if not exists public.push_dispatch_auth (
    id boolean primary key default true check (id),
    secret_hash text not null check (secret_hash ~ '^[0-9a-f]{64}$'),
    updated_at timestamptz not null default now()
);
alter table public.push_dispatch_auth enable row level security;
revoke all on table public.push_dispatch_auth from anon, authenticated;
grant all on table public.push_dispatch_auth to service_role;

insert into public.push_dispatch_auth (id, secret_hash)
select true, encode(extensions.digest(decrypted_secret, 'sha256'), 'hex')
from vault.decrypted_secrets
where name = 'push_dispatch_secret'
on conflict (id) do update
set secret_hash = excluded.secret_hash, updated_at = now();
