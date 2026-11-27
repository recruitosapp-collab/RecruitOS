-- Atomically revoke durable sessions when a tenant membership is disabled.
-- Draft only: apply after the registry, durable-session, active-membership guard,
-- and pinned membership-sync migrations in a disposable non-production database.
-- The tenant -> membership lock order matches session upsert and prevents races.

create or replace function public.recruitos_sync_tenant_membership(
  p_tenant_id uuid,
  p_app_user_id uuid,
  p_email text,
  p_role_code text,
  p_status text
)
returns table (
  tenant_id uuid,
  app_user_id uuid,
  email text,
  role_code text,
  status text
)
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_tenant public.platform_tenants%rowtype;
  v_plan public.platform_plans%rowtype;
  v_existing public.platform_tenant_memberships%rowtype;
  v_active_count bigint;
  v_pending_invites bigint;
begin
  if p_tenant_id is null
    or p_app_user_id is null
    or p_email is null
    or p_email <> pg_catalog.lower(pg_catalog.btrim(p_email))
    or p_email !~ '^\S+@\S+\.\S+$'
    or p_role_code is null
    or p_role_code not in ('owner', 'admin', 'recruiter', 'viewer')
    or p_status is null
    or p_status not in ('active', 'disabled') then
    raise exception 'invalid membership arguments' using errcode = '22023';
  end if;

  -- Serialize membership changes against session creation using the same
  -- tenant-first, membership-second order as the session upsert RPC.
  select t.*
  into v_tenant
  from public.platform_tenants as t
  where t.id = p_tenant_id
  for update;

  if not found then
    raise exception 'tenant not found' using errcode = 'P0002';
  end if;
  if v_tenant.status <> 'active' then
    raise exception 'tenant is not active' using errcode = '55000';
  end if;

  select p.*
  into v_plan
  from public.platform_plans as p
  where p.code = v_tenant.plan_code
    and p.active = true;

  if not found then
    raise exception 'tenant plan is unavailable' using errcode = '55000';
  end if;

  select m.*
  into v_existing
  from public.platform_tenant_memberships as m
  where m.tenant_id = p_tenant_id
    and m.app_user_id = p_app_user_id
  for update;

  if p_status = 'active'
    and (v_existing.id is null or v_existing.status <> 'active')
    and v_plan.seat_limit is not null then
    select count(*) into v_active_count
    from public.platform_tenant_memberships as m
    where m.tenant_id = p_tenant_id
      and m.status = 'active';

    select count(*) into v_pending_invites
    from public.platform_tenant_invitations as i
    where i.tenant_id = p_tenant_id
      and i.status = 'pending'
      and i.expires_at > pg_catalog.now();

    if v_active_count + v_pending_invites >= v_plan.seat_limit then
      raise exception 'tenant seat limit reached' using errcode = 'P0001';
    end if;
  end if;

  insert into public.platform_tenant_memberships as current_membership
    (tenant_id, app_user_id, email, role_code, status)
  values
    (p_tenant_id, p_app_user_id, p_email, p_role_code, p_status)
  on conflict (tenant_id, app_user_id) do update
    set email = excluded.email,
        role_code = excluded.role_code,
        status = excluded.status,
        updated_at = pg_catalog.now();

  -- Membership state and durable-session revocation commit in one transaction.
  -- Repeated disable calls are intentionally idempotent and also clean stale rows.
  if p_status = 'disabled' then
    delete from public.platform_tenant_sessions as s
    where s.tenant_id = p_tenant_id
      and s.app_user_id = p_app_user_id;
  end if;

  return query
  select m.tenant_id, m.app_user_id, m.email, m.role_code, m.status
  from public.platform_tenant_memberships as m
  where m.tenant_id = p_tenant_id
    and m.app_user_id = p_app_user_id;
end;
$function$;

revoke all on function public.recruitos_sync_tenant_membership(uuid, uuid, text, text, text)
  from public, anon, authenticated;
grant execute on function public.recruitos_sync_tenant_membership(uuid, uuid, text, text, text)
  to service_role;
