-- Atomically synchronize an agency vendor partner and revoke its durable sessions.
-- Draft only: apply after the tenant registry, vendor foundation, durable-session,
-- active-membership guard, pinned membership-sync, and membership-disable migrations.
-- The tenant row is locked first so session creation cannot race vendor suspension.

create or replace function public.recruitos_sync_vendor_partner_access(
  p_tenant_id uuid,
  p_vendor_record_id text,
  p_status text
)
returns table (
  tenant_id uuid,
  vendor_record_id text,
  status text,
  vendor_member_count integer,
  tenant_membership_count integer,
  revoked_session_count bigint
)
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_tenant public.platform_tenants%rowtype;
  v_partner public.platform_tenant_vendor_partners%rowtype;
  v_app_user_ids uuid[] := array[]::uuid[];
  v_member_count integer := 0;
  v_membership_count integer := 0;
  v_revoked_session_count bigint := 0;
  v_member_status text;
begin
  if p_tenant_id is null
    or p_vendor_record_id is null
    or p_vendor_record_id = ''
    or p_vendor_record_id <> pg_catalog.btrim(p_vendor_record_id)
    or pg_catalog.char_length(p_vendor_record_id) > 200
    or p_status is null
    or p_status not in ('active', 'suspended', 'removed') then
    raise exception 'invalid vendor partner access arguments' using errcode = '22023';
  end if;

  -- Serialize against session upserts and all tenant membership lifecycle RPCs.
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

  -- The partner is always resolved within the request-scoped tenant.
  select p.*
  into v_partner
  from public.platform_tenant_vendor_partners as p
  where p.tenant_id = p_tenant_id
    and p.vendor_record_id = p_vendor_record_id
  for update;

  -- Preserve the API's existing behavior for vendors that have no cloud partner row.
  if not found then
    return;
  end if;

  update public.platform_tenant_vendor_partners as p
  set status = p_status,
      updated_at = pg_catalog.now()
  where p.tenant_id = p_tenant_id
    and p.id = v_partner.id;

  v_member_status := case when p_status = 'active' then 'active' else 'disabled' end;

  with updated_members as (
    update public.platform_tenant_vendor_members as m
    set status = v_member_status,
        updated_at = pg_catalog.now()
    where m.tenant_id = p_tenant_id
      and m.vendor_partner_id = v_partner.id
    returning m.app_user_id
  )
  select
    coalesce(
      pg_catalog.array_agg(distinct updated_members.app_user_id order by updated_members.app_user_id),
      array[]::uuid[]
    ),
    pg_catalog.count(*)::integer
  into v_app_user_ids, v_member_count
  from updated_members;

  if pg_catalog.cardinality(v_app_user_ids) > 0 then
    update public.platform_tenant_memberships as m
    set status = v_member_status,
        updated_at = pg_catalog.now()
    where m.tenant_id = p_tenant_id
      and m.role_code = 'vendor'
      and m.app_user_id = any(v_app_user_ids);

    get diagnostics v_membership_count = row_count;

    -- A missing tenant membership is an inconsistent authorization graph. Roll
    -- back the partner/member changes instead of leaving a partially active state.
    if v_membership_count <> pg_catalog.cardinality(v_app_user_ids) then
      raise exception 'vendor tenant membership mapping is incomplete' using errcode = '23514';
    end if;

    if v_member_status = 'disabled' then
      delete from public.platform_tenant_sessions as s
      where s.tenant_id = p_tenant_id
        and s.app_user_id = any(v_app_user_ids);

      get diagnostics v_revoked_session_count = row_count;
    end if;
  end if;

  return query
  select
    p_tenant_id,
    p_vendor_record_id,
    p_status,
    v_member_count,
    v_membership_count,
    v_revoked_session_count;
end;
$function$;

revoke all on function public.recruitos_sync_vendor_partner_access(uuid, text, text)
  from public, anon, authenticated;
grant execute on function public.recruitos_sync_vendor_partner_access(uuid, text, text)
  to service_role;
