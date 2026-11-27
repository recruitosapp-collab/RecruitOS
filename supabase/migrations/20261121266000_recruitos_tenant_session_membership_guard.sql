-- Harden durable session creation against inactive tenant membership and RPC races.
-- Draft only: do not apply outside a disposable non-production Supabase project.
-- This replaces the session RPCs created by 20261121220000_recruitos_tenant_sessions.sql.

create or replace function public.recruitos_upsert_tenant_session(
  p_tenant_id uuid,
  p_token_digest text,
  p_app_user_id uuid,
  p_expires_at timestamptz
) returns void
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_rows bigint;
begin
  if p_tenant_id is null
    or p_app_user_id is null
    or p_token_digest is null
    or p_token_digest !~ '^[a-f0-9]{64}$'
    or p_expires_at is null
    or not isfinite(p_expires_at)
    or p_expires_at <= statement_timestamp() then
    raise exception 'Invalid tenant session arguments' using errcode = '22023';
  end if;

  -- Lock tenant before membership, matching the membership-sync lock order.
  -- FOR SHARE blocks status changes until this session insert commits.
  perform 1
  from public.platform_tenants as t
  where t.id = p_tenant_id
    and t.status = 'active'
  for share;

  if not found then
    raise exception 'Tenant is not active' using errcode = '55000';
  end if;

  perform 1
  from public.platform_tenant_memberships as m
  where m.tenant_id = p_tenant_id
    and m.app_user_id = p_app_user_id
    and m.status = 'active'
  for share;

  if not found then
    raise exception 'Active tenant membership is required' using errcode = '42501';
  end if;

  -- A digest collision/replay may refresh the same user's session, but can
  -- never rebind an existing tenant-scoped digest to a different user.
  insert into public.platform_tenant_sessions as existing
    (tenant_id, token_digest, app_user_id, expires_at)
  values
    (p_tenant_id, p_token_digest, p_app_user_id, p_expires_at)
  on conflict (tenant_id, token_digest) do update
    set expires_at = excluded.expires_at
    where existing.app_user_id = excluded.app_user_id;

  get diagnostics v_rows = row_count;
  if v_rows <> 1 then
    raise exception 'Session digest is already bound to another user' using errcode = '23505';
  end if;
end;
$function$;

create or replace function public.recruitos_revoke_tenant_session(
  p_tenant_id uuid,
  p_token_digest text
) returns boolean
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_deleted bigint;
begin
  if p_tenant_id is null
    or p_token_digest is null
    or p_token_digest !~ '^[a-f0-9]{64}$' then
    return false;
  end if;

  delete from public.platform_tenant_sessions as s
  where s.tenant_id = p_tenant_id
    and s.token_digest = p_token_digest;

  get diagnostics v_deleted = row_count;
  return v_deleted > 0;
end;
$function$;

create or replace function public.recruitos_revoke_tenant_user_sessions(
  p_tenant_id uuid,
  p_app_user_id uuid
) returns bigint
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_deleted bigint;
begin
  if p_tenant_id is null or p_app_user_id is null then
    return 0;
  end if;

  delete from public.platform_tenant_sessions as s
  where s.tenant_id = p_tenant_id
    and s.app_user_id = p_app_user_id;

  get diagnostics v_deleted = row_count;
  return v_deleted;
end;
$function$;

revoke all on function public.recruitos_upsert_tenant_session(uuid, text, uuid, timestamptz) from public, anon, authenticated;
revoke all on function public.recruitos_revoke_tenant_session(uuid, text) from public, anon, authenticated;
revoke all on function public.recruitos_revoke_tenant_user_sessions(uuid, uuid) from public, anon, authenticated;
grant execute on function public.recruitos_upsert_tenant_session(uuid, text, uuid, timestamptz) to service_role;
grant execute on function public.recruitos_revoke_tenant_session(uuid, text) to service_role;
grant execute on function public.recruitos_revoke_tenant_user_sessions(uuid, uuid) to service_role;
