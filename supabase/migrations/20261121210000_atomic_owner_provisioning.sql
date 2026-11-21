-- Durable provisioning reservation and atomic finalization for tenant owner provisioning.
-- The app-user record lives in tenant workspace_stores, so that write is compensated
-- by the API if finalization fails. The tenant status prevents parallel provisioning.
alter table public.platform_tenants drop constraint if exists platform_tenants_status_check;
alter table public.platform_tenants add constraint platform_tenants_status_check
  check (status in ('pending','provisioning','active','suspended','closed'));

create or replace function public.recruitos_begin_tenant_owner_provisioning(p_tenant_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tenant_id uuid;
begin
  update public.platform_tenants
  set status = 'provisioning', updated_at = now()
  where id = p_tenant_id and status = 'pending'
  returning id into v_tenant_id;

  if v_tenant_id is null then
    raise exception 'tenant is missing or not pending' using errcode = '55000';
  end if;
  return v_tenant_id;
end;
$$;

create or replace function public.recruitos_provision_tenant_owner(
  p_tenant_id uuid,
  p_app_user_id uuid,
  p_email text
)
returns table (tenant_id uuid, tenant_status text, membership_id uuid)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tenant_status text;
  v_membership_id uuid;
  v_plan public.platform_plans%rowtype;
  v_active_members integer;
begin
  if p_tenant_id is null or p_app_user_id is null or p_email is null or length(trim(p_email)) = 0 then
    raise exception 'invalid provisioning arguments' using errcode = '22023';
  end if;

  select status into v_tenant_status
  from public.platform_tenants
  where id = p_tenant_id
  for update;

  if not found then
    raise exception 'tenant not found' using errcode = 'P0002';
  end if;
  if v_tenant_status <> 'provisioning' then
    raise exception 'tenant is not in provisioning state' using errcode = '55000';
  end if;

  select p.* into v_plan from public.platform_plans p join public.platform_tenants t on t.plan_code=p.code where t.id=p_tenant_id and p.active=true;
  if not found then raise exception 'tenant plan is unavailable' using errcode = '55000'; end if;
  select count(*) into v_active_members from public.platform_tenant_memberships where tenant_id=p_tenant_id and status='active';
  if v_plan.seat_limit is not null and v_active_members >= v_plan.seat_limit then raise exception 'tenant seat limit reached' using errcode = 'P0001'; end if;

  insert into public.platform_tenant_memberships
    (tenant_id, app_user_id, email, role_code, status)
  values
    (p_tenant_id, p_app_user_id, lower(trim(p_email)), 'owner', 'active')
  returning id into v_membership_id;

  update public.platform_tenants
  set status = 'active', updated_at = now()
  where id = p_tenant_id;

  return query select p_tenant_id, 'active'::text, v_membership_id;
end;
$$;

create or replace function public.recruitos_cancel_tenant_owner_provisioning(p_tenant_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tenant_id uuid;
begin
  update public.platform_tenants
  set status = 'pending', updated_at = now()
  where id = p_tenant_id and status = 'provisioning'
  returning id into v_tenant_id;
  return v_tenant_id is not null;
end;
$$;

revoke all on function public.recruitos_begin_tenant_owner_provisioning(uuid) from public, anon, authenticated;
revoke all on function public.recruitos_provision_tenant_owner(uuid, uuid, text) from public, anon, authenticated;
revoke all on function public.recruitos_cancel_tenant_owner_provisioning(uuid) from public, anon, authenticated;
grant execute on function public.recruitos_begin_tenant_owner_provisioning(uuid) to service_role;
grant execute on function public.recruitos_provision_tenant_owner(uuid, uuid, text) to service_role;
grant execute on function public.recruitos_cancel_tenant_owner_provisioning(uuid) to service_role;
