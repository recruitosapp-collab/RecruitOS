-- Durable tenant-scoped session records.
-- Draft only: not applied. API integration is implemented in the draft branch; validate this migration in non-production before use.
-- Session token digests are stored; raw cookie tokens must never be persisted.
create table if not exists public.platform_tenant_sessions (
  tenant_id uuid not null references public.platform_tenants(id) on delete cascade,
  token_digest text not null check (token_digest ~ '^[a-f0-9]{64}$'),
  app_user_id uuid not null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz,
  primary key (tenant_id, token_digest)
);

create index if not exists platform_tenant_sessions_user_idx
  on public.platform_tenant_sessions (tenant_id, app_user_id);
create index if not exists platform_tenant_sessions_expiry_idx
  on public.platform_tenant_sessions (expires_at);

alter table public.platform_tenant_sessions enable row level security;
revoke all on public.platform_tenant_sessions from public, anon, authenticated;
grant select, insert, update, delete on public.platform_tenant_sessions to service_role;

create or replace function public.recruitos_upsert_tenant_session(
  p_tenant_id uuid,
  p_token_digest text,
  p_app_user_id uuid,
  p_expires_at timestamptz
) returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_token_digest !~ '^[a-f0-9]{64}$' then
    raise exception 'Invalid session digest';
  end if;
  insert into public.platform_tenant_sessions (tenant_id, token_digest, app_user_id, expires_at)
  values (p_tenant_id, p_token_digest, p_app_user_id, p_expires_at)
  on conflict (tenant_id, token_digest) do update
    set app_user_id = excluded.app_user_id,
        expires_at = excluded.expires_at;
end;
$$;

create or replace function public.recruitos_revoke_tenant_session(
  p_tenant_id uuid,
  p_token_digest text
) returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_deleted boolean := false;
begin
  delete from public.platform_tenant_sessions
  where tenant_id = p_tenant_id and token_digest = p_token_digest;
  v_deleted := found;
  return v_deleted;
end;
$$;

create or replace function public.recruitos_revoke_tenant_user_sessions(
  p_tenant_id uuid,
  p_app_user_id uuid
) returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  v_deleted bigint;
begin
  delete from public.platform_tenant_sessions
  where tenant_id = p_tenant_id and app_user_id = p_app_user_id;
  get diagnostics v_deleted = row_count;
  return v_deleted;
end;
$$;

revoke all on function public.recruitos_upsert_tenant_session(uuid, text, uuid, timestamptz) from public, anon, authenticated;
revoke all on function public.recruitos_revoke_tenant_session(uuid, text) from public, anon, authenticated;
revoke all on function public.recruitos_revoke_tenant_user_sessions(uuid, uuid) from public, anon, authenticated;
grant execute on function public.recruitos_upsert_tenant_session(uuid, text, uuid, timestamptz) to service_role;
grant execute on function public.recruitos_revoke_tenant_session(uuid, text) to service_role;
grant execute on function public.recruitos_revoke_tenant_user_sessions(uuid, uuid) to service_role;
