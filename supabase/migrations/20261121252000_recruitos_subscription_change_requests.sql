-- Tenant plan-change requests for manual billing/upgrade workflows.
create table if not exists public.platform_subscription_change_requests (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.platform_tenants(id) on delete restrict,
  requester_app_user_id uuid not null,
  current_plan_code text not null,
  requested_plan_code text not null references public.platform_plans(code),
  billing_interval text not null check (billing_interval in ('monthly','annual')),
  message text,
  status text not null default 'pending' check (status in ('pending','approved','rejected','cancelled')),
  admin_notes text,
  reviewed_by_platform_admin_email text,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (current_plan_code <> requested_plan_code)
);

create index if not exists platform_subscription_change_requests_tenant_status_idx
  on public.platform_subscription_change_requests(tenant_id,status,created_at desc);
create index if not exists platform_subscription_change_requests_status_idx
  on public.platform_subscription_change_requests(status,created_at desc);
create unique index if not exists platform_subscription_change_requests_pending_tenant_idx
  on public.platform_subscription_change_requests(tenant_id) where status='pending';

alter table public.platform_subscription_change_requests enable row level security;
revoke all on public.platform_subscription_change_requests from public, anon, authenticated;
grant select,insert,update,delete on public.platform_subscription_change_requests to service_role;

create or replace function public.recruitos_create_subscription_change_request(
  p_tenant_id uuid,
  p_requester_app_user_id uuid,
  p_requested_plan_code text,
  p_billing_interval text,
  p_message text
)
returns public.platform_subscription_change_requests
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tenant public.platform_tenants%rowtype;
  v_plan public.platform_plans%rowtype;
  v_request public.platform_subscription_change_requests%rowtype;
begin
  select * into v_tenant from public.platform_tenants where id=p_tenant_id for update;
  if not found then raise exception 'tenant not found' using errcode='P0002'; end if;
  if v_tenant.status <> 'active' then raise exception 'tenant is not active' using errcode='55000'; end if;
  if p_requested_plan_code is null or p_requested_plan_code=v_tenant.plan_code
    or p_billing_interval not in ('monthly','annual') then
    raise exception 'invalid plan-change request' using errcode='22023';
  end if;
  select * into v_plan from public.platform_plans where code=p_requested_plan_code and active=true;
  if not found then raise exception 'requested plan is unavailable' using errcode='22023'; end if;
  if p_billing_interval='annual' and v_plan.annual_price_inr is null then
    raise exception 'annual billing is not available for this plan' using errcode='22023';
  end if;

  insert into public.platform_subscription_change_requests(tenant_id,requester_app_user_id,current_plan_code,requested_plan_code,billing_interval,message)
  values(p_tenant_id,p_requester_app_user_id,v_tenant.plan_code,p_requested_plan_code,p_billing_interval,left(coalesce(p_message,''),500))
  returning * into v_request;
  return v_request;
end;
$$;

revoke all on function public.recruitos_create_subscription_change_request(uuid,uuid,text,text,text) from public, anon, authenticated;
grant execute on function public.recruitos_create_subscription_change_request(uuid,uuid,text,text,text) to service_role;
