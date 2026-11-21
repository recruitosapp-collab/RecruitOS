-- Atomic tenant creation with an initial trial subscription.
create or replace function public.recruitos_create_tenant_with_subscription(
  p_name text,
  p_slug text,
  p_plan_code text,
  p_billing_email text,
  p_actor_email text
)
returns table (tenant_id uuid, subscription_id uuid, tenant_status text, subscription_status text)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tenant_id uuid;
  v_subscription_id uuid;
begin
  if p_name is null or length(trim(p_name)) not between 1 and 200
    or p_slug is null or p_slug !~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'
    or p_plan_code is null or length(trim(p_plan_code)) = 0 then
    raise exception 'invalid tenant creation arguments' using errcode = '22023';
  end if;

  if not exists (select 1 from public.platform_plans where code=p_plan_code and active=true) then
    raise exception 'plan is unavailable' using errcode = '22023';
  end if;

  insert into public.platform_tenants(name,slug,plan_code,billing_email,status,created_by_platform_admin_email)
  values(trim(p_name),p_slug,p_plan_code,nullif(lower(trim(coalesce(p_billing_email,''))),''),'pending',p_actor_email)
  returning id into v_tenant_id;

  insert into public.platform_subscriptions(tenant_id,plan_code,status,billing_interval,starts_at,ends_at)
  values(v_tenant_id,p_plan_code,'trial','monthly',now(),now()+interval '14 days')
  returning id into v_subscription_id;

  return query select v_tenant_id,v_subscription_id,'pending'::text,'trial'::text;
end;
$$;

revoke all on function public.recruitos_create_tenant_with_subscription(text,text,text,text,text) from public, anon, authenticated;
grant execute on function public.recruitos_create_tenant_with_subscription(text,text,text,text,text) to service_role;
