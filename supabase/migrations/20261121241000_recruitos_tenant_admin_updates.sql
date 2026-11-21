-- Atomic Platform Admin tenant status, billing email, and plan changes.
create or replace function public.recruitos_update_tenant_admin(
  p_tenant_id uuid,
  p_status text,
  p_plan_code text,
  p_billing_email text,
  p_billing_email_set boolean
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tenant public.platform_tenants%rowtype;
  v_subscription public.platform_subscriptions%rowtype;
  v_plan public.platform_plans%rowtype;
  v_active_seats integer;
  v_pending_invites integer;
begin
  select * into v_tenant from public.platform_tenants where id=p_tenant_id for update;
  if not found then raise exception 'tenant not found' using errcode = 'P0002'; end if;
  if p_status is not null and p_status not in ('pending','provisioning','active','suspended','closed') then
    raise exception 'invalid tenant status' using errcode = '22023';
  end if;
  if p_status='active' and p_plan_code is null and not exists (select 1 from public.platform_plans where code=v_tenant.plan_code and active=true) then
    raise exception 'tenant plan is inactive' using errcode = '55000';
  end if;
  if p_plan_code is not null then
    select * into v_plan from public.platform_plans where code=p_plan_code and active=true;
    if not found then raise exception 'plan is unavailable' using errcode = '22023'; end if;
    select count(*) into v_active_seats from public.platform_tenant_memberships where tenant_id=p_tenant_id and status='active';
    select count(*) into v_pending_invites from public.platform_tenant_invitations where tenant_id=p_tenant_id and status='pending' and expires_at>now();
    if v_plan.seat_limit is not null and v_active_seats+v_pending_invites > v_plan.seat_limit then
      raise exception 'new plan seat limit is below current active and reserved seats' using errcode = 'P0001';
    end if;
  end if;
  if p_billing_email_set and p_billing_email is not null and p_billing_email !~ '^\S+@\S+\.\S+$' then
    raise exception 'invalid billing email' using errcode = '22023';
  end if;

  update public.platform_tenants
  set status = coalesce(p_status,status),
      plan_code = coalesce(p_plan_code,plan_code),
      billing_email = case when p_billing_email_set then p_billing_email else billing_email end,
      updated_at = now()
  where id=p_tenant_id
  returning * into v_tenant;
  if not found then raise exception 'tenant not found' using errcode = 'P0002'; end if;

  if p_plan_code is not null then
    select * into v_subscription
    from public.platform_subscriptions
    where tenant_id=p_tenant_id and status in ('trial','active','past_due')
    order by created_at desc
    limit 1
    for update;

    if found then
      update public.platform_subscriptions
      set plan_code=p_plan_code, updated_at=now()
      where id=v_subscription.id
      returning * into v_subscription;
    else
      insert into public.platform_subscriptions(tenant_id,plan_code,status,billing_interval,starts_at,ends_at)
      values(p_tenant_id,p_plan_code,'trial','monthly',now(),now()+interval '14 days')
      returning * into v_subscription;
    end if;
  else
    select * into v_subscription
    from public.platform_subscriptions
    where tenant_id=p_tenant_id
    order by created_at desc limit 1;
  end if;

  return jsonb_build_object('tenant',to_jsonb(v_tenant),'subscription',case when v_subscription.id is null then null else to_jsonb(v_subscription) end);
end;
$$;

revoke all on function public.recruitos_update_tenant_admin(uuid,text,text,text,boolean) from public, anon, authenticated;
grant execute on function public.recruitos_update_tenant_admin(uuid,text,text,text,boolean) to service_role;
