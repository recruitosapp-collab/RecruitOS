-- Replace the plan admin RPC with pricing and operational-limit support.
drop function if exists public.recruitos_update_platform_plan(text,text,boolean,integer,bigint,integer,jsonb);

create or replace function public.recruitos_update_platform_plan(
  p_code text,
  p_name text,
  p_active boolean,
  p_seat_limit integer,
  p_storage_limit_bytes bigint,
  p_active_job_limit integer,
  p_candidate_limit integer,
  p_monthly_ai_credits integer,
  p_monthly_price_inr integer,
  p_annual_price_inr integer,
  p_features jsonb
)
returns public.platform_plans
language plpgsql
security definer
set search_path = public
as $$
declare
  v_plan public.platform_plans%rowtype;
  v_tenant record;
  v_active_seats integer;
  v_pending_invites integer;
begin
  if p_name is null or length(trim(p_name)) not between 1 and 100
    or (p_seat_limit is not null and p_seat_limit < 1)
    or (p_storage_limit_bytes is not null and p_storage_limit_bytes < 1)
    or (p_active_job_limit is not null and p_active_job_limit < 1)
    or (p_candidate_limit is not null and p_candidate_limit < 1)
    or p_monthly_ai_credits < 0 or p_monthly_ai_credits > 1000000
    or (p_monthly_price_inr is not null and p_monthly_price_inr < 0)
    or (p_annual_price_inr is not null and p_annual_price_inr < 0)
    or (p_monthly_price_inr is null and p_annual_price_inr is not null)
    or (p_monthly_price_inr is not null and p_annual_price_inr > p_monthly_price_inr*12)
    or p_features is null or jsonb_typeof(p_features) <> 'object' then
    raise exception 'invalid plan fields' using errcode='22023';
  end if;

  select * into v_plan from public.platform_plans where code=p_code for update;
  if not found then raise exception 'plan not found' using errcode='P0002'; end if;

  if not p_active and exists (select 1 from public.platform_tenants where plan_code=p_code and status in ('active','pending','provisioning','suspended')) then
    raise exception 'cannot deactivate a plan assigned to active tenants' using errcode='P0001';
  end if;

  if p_seat_limit is not null then
    for v_tenant in select id from public.platform_tenants where plan_code=p_code and status in ('active','pending','provisioning') for update loop
      select count(*) into v_active_seats from public.platform_tenant_memberships where tenant_id=v_tenant.id and status='active';
      select count(*) into v_pending_invites from public.platform_tenant_invitations where tenant_id=v_tenant.id and status='pending' and expires_at>now();
      if v_active_seats+v_pending_invites > p_seat_limit then
        raise exception 'seat limit is below current usage for tenant %',v_tenant.id using errcode='P0001';
      end if;
    end loop;
  end if;

  update public.platform_plans
  set name=trim(p_name),active=p_active,seat_limit=p_seat_limit,storage_limit_bytes=p_storage_limit_bytes,
      active_job_limit=p_active_job_limit,candidate_limit=p_candidate_limit,
      monthly_ai_credits=p_monthly_ai_credits,monthly_price_inr=p_monthly_price_inr,
      annual_price_inr=p_annual_price_inr,features=p_features,updated_at=now()
  where code=p_code
  returning * into v_plan;
  return v_plan;
end;
$$;

revoke all on function public.recruitos_update_platform_plan(text,text,boolean,integer,bigint,integer,integer,integer,integer,integer,jsonb) from public, anon, authenticated;
grant execute on function public.recruitos_update_platform_plan(text,text,boolean,integer,bigint,integer,integer,integer,integer,integer,jsonb) to service_role;
