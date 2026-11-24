create table if not exists public.recruitos_sessions (
  tenant_id uuid not null,
  token_hash text not null check (token_hash ~ '^[0-9a-f]{64}$'),
  user_id uuid not null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  primary key (tenant_id, token_hash)
);

create index if not exists recruitos_sessions_tenant_user_idx
  on public.recruitos_sessions (tenant_id, user_id);

create index if not exists recruitos_sessions_expiry_idx
  on public.recruitos_sessions (expires_at);

alter table public.recruitos_sessions enable row level security;

revoke all on table public.recruitos_sessions from public, anon, authenticated;
grant select, insert, update, delete on table public.recruitos_sessions to service_role;
