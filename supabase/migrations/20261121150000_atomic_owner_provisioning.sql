-- Atomic database-side finalization for owner provisioning.
-- The app-user record lives in tenant workspace_stores; that write is compensated
-- by the API if this RPC fails. Membership + tenant activation are transactional.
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
  if v_tenant_status <> 'pending' then
    raise exception 'tenant is not pending' using errcode = '55000';
  end if;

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

revoke all on function public.recruitos_provision_tenant_owner(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.recruitos_provision_tenant_owner(uuid, uuid, text) to service_role;
