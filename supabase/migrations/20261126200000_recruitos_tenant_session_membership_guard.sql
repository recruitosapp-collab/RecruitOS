-- Harden durable tenant-session creation at the database boundary.
-- Draft only: apply and validate in an isolated non-production Supabase project.
-- The API already resolves tenant context per request; this RPC additionally
-- refuses sessions for inactive tenants or users without an active membership.
-- Session lifetime matches server/index.js (8 hours) with one minute of clock skew.
-- Replaying the same digest for the same user is idempotent; rebinding it to a
-- different user is rejected.

create or replace function public.recruitos_upsert_tenant_session(
  p_tenant_id uuid,
  p_token_digest text,
  p_app_user_id uuid,
  p_expires_at timestamptz
) returns void
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_tenant_status text;
  v_membership_status text;
begin
  if p_tenant_id is null or p_app_user_id is null or p_expires_at is null
     or p_token_digest is null
     or p_token_digest !~ '^[a-f0-9]{64}$' then
    raise exception 'Invalid tenant session arguments' using errcode = '22023';
  end if;

  if p_expires_at <= now()
     or p_expires_at > now() + interval '8 hours 1 minute' then
    raise exception 'Tenant session expiry must be within the eight-hour session window'
      using errcode = '22023';
  end if;

  -- Lock both authorization rows until this transaction commits so a
  -- concurrent tenant suspension or membership disable cannot race creation.
  select status into v_tenant_status
  from public.platform_tenants
  where id = p_tenant_id
  for share;

  if not found or v_tenant_status <> 'active' then
    raise exception 'Active tenant is required to create a session'
      using errcode = '42501';
  end if;

  select status into v_membership_status
  from public.platform_tenant_memberships
  where tenant_id = p_tenant_id
    and app_user_id = p_app_user_id
  for share;

  if not found or v_membership_status <> 'active' then
    raise exception 'Active tenant membership is required to create a session'
      using errcode = '42501';
  end if;

  insert into public.platform_tenant_sessions
    (tenant_id, token_digest, app_user_id, expires_at)
  values
    (p_tenant_id, p_token_digest, p_app_user_id, p_expires_at)
  on conflict (tenant_id, token_digest) do update
    set expires_at = excluded.expires_at
    where platform_tenant_sessions.app_user_id = excluded.app_user_id;

  if not found then
    raise exception 'Session digest is already bound to a different tenant user'
      using errcode = '23505';
  end if;
end;
$$;

revoke all on function public.recruitos_upsert_tenant_session(uuid, text, uuid, timestamptz)
  from public, anon, authenticated;
grant execute on function public.recruitos_upsert_tenant_session(uuid, text, uuid, timestamptz)
  to service_role;
