-- Atomic monthly AI credit reservations, monthly top-ups, and idempotent refunds.
create index if not exists platform_credit_ledger_tenant_type_created_idx
  on public.platform_credit_ledger(tenant_id,credit_type,created_at desc);

create unique index if not exists platform_credit_ledger_ai_topup_idempotency_idx
  on public.platform_credit_ledger(tenant_id,reference_type,reference_id)
  where credit_type='ai' and reason='top_up' and reference_type='top_up';

create unique index if not exists platform_credit_ledger_ai_refund_idempotency_idx
  on public.platform_credit_ledger(tenant_id,reference_type,reference_id)
  where credit_type='ai' and reason='ai_refund' and reference_type='reservation';

create or replace function public.recruitos_consume_ai_credits(
  p_tenant_id uuid,
  p_app_user_id uuid,
  p_credit_cost integer,
  p_task text,
  p_model text
)
returns table (ok boolean, reservation_id uuid, remaining integer, error_code text)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tenant public.platform_tenants%rowtype;
  v_plan public.platform_plans%rowtype;
  v_subscription public.platform_subscriptions%rowtype;
  v_used integer;
  v_topups integer;
  v_limit integer;
  v_id uuid;
  v_period_start timestamptz;
begin
  select * into v_tenant from public.platform_tenants where id=p_tenant_id for update;
  if not found or v_tenant.status <> 'active' then return query select false,null::uuid,0,'tenant_inactive'::text; return; end if;
  select * into v_plan from public.platform_plans where code=v_tenant.plan_code and active=true;
  if not found or coalesce((v_plan.features->>'ai_suite')::boolean,false) is false then return query select false,null::uuid,0,'ai_disabled'::text; return; end if;
  if p_credit_cost is null or p_credit_cost <= 0 or p_credit_cost > 100 then return query select false,null::uuid,0,'invalid_cost'::text; return; end if;

  select * into v_subscription from public.platform_subscriptions
    where tenant_id=p_tenant_id order by created_at desc limit 1;
  if found and (v_subscription.status not in ('trial','active','past_due') or (v_subscription.starts_at is not null and v_subscription.starts_at > now()) or (v_subscription.ends_at is not null and v_subscription.ends_at <= now())) then
    return query select false,null::uuid,0,'subscription_inactive'::text; return;
  end if;

  v_period_start := date_trunc('month',now());
  select greatest(0,-coalesce(sum(delta),0))::integer into v_used
    from public.platform_credit_ledger
    where tenant_id=p_tenant_id and credit_type='ai' and reason in ('ai_usage','ai_refund') and created_at>=v_period_start;
  select coalesce(sum(delta),0)::integer into v_topups
    from public.platform_credit_ledger
    where tenant_id=p_tenant_id and credit_type='ai' and reason='top_up' and created_at>=v_period_start;
  v_limit := v_plan.monthly_ai_credits + v_topups;
  if v_used + p_credit_cost > v_limit then
    return query select false,null::uuid,greatest(0,v_limit-v_used),'credits_exhausted'::text; return;
  end if;

  insert into public.platform_credit_ledger(tenant_id,credit_type,delta,reason,reference_type,reference_id,actor_app_user_id)
  values(p_tenant_id,'ai',-p_credit_cost,'ai_usage',p_task,left(coalesce(p_model,''),200),p_app_user_id)
  returning id into v_id;

  return query select true,v_id,greatest(0,v_limit-v_used-p_credit_cost),null::text;
end;
$$;

drop function if exists public.recruitos_get_ai_monthly_usage(uuid);
create or replace function public.recruitos_get_ai_monthly_usage(p_tenant_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_plan public.platform_plans%rowtype;
  v_used integer;
  v_topups integer;
begin
  select p.* into v_plan from public.platform_tenants t join public.platform_plans p on p.code=t.plan_code where t.id=p_tenant_id and p.active=true;
  if not found then return jsonb_build_object('spent',0,'topups',0,'remaining',0); end if;
  select greatest(0,-coalesce(sum(delta),0))::integer into v_used
    from public.platform_credit_ledger where tenant_id=p_tenant_id and credit_type='ai' and reason in ('ai_usage','ai_refund') and created_at>=date_trunc('month',now());
  select coalesce(sum(delta),0)::integer into v_topups
    from public.platform_credit_ledger where tenant_id=p_tenant_id and credit_type='ai' and reason='top_up' and created_at>=date_trunc('month',now());
  return jsonb_build_object('spent',v_used,'topups',v_topups,'remaining',greatest(0,v_plan.monthly_ai_credits+v_topups-v_used));
end;
$$;

drop function if exists public.recruitos_admin_topup_ai_credits(uuid,integer,text,text,text);
create or replace function public.recruitos_admin_topup_ai_credits(
  p_tenant_id uuid,
  p_amount integer,
  p_actor_email text,
  p_reference_id text
)
returns public.platform_credit_ledger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tenant public.platform_tenants%rowtype;
  v_entry public.platform_credit_ledger%rowtype;
begin
  select * into v_tenant from public.platform_tenants where id=p_tenant_id for update;
  if not found then raise exception 'tenant not found' using errcode='P0002'; end if;
  if p_amount is null or p_amount<1 or p_amount>1000000 or p_actor_email is null or p_reference_id is null then
    raise exception 'invalid top-up arguments' using errcode='22023';
  end if;
  insert into public.platform_credit_ledger(tenant_id,credit_type,delta,reason,reference_type,reference_id,actor_platform_admin_email)
  values(p_tenant_id,'ai',p_amount,'top_up','top_up',p_reference_id,p_actor_email)
  returning * into v_entry;
  return v_entry;
end;
$$;

create or replace function public.recruitos_refund_ai_credits(
  p_tenant_id uuid,
  p_reservation_id uuid,
  p_app_user_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_delta integer;
begin
  perform 1 from public.platform_tenants where id=p_tenant_id for update;
  if not found then return false; end if;
  select delta into v_delta from public.platform_credit_ledger
    where id=p_reservation_id and tenant_id=p_tenant_id and credit_type='ai' and reason='ai_usage';
  if not found or v_delta >= 0 then return false; end if;

  insert into public.platform_credit_ledger(tenant_id,credit_type,delta,reason,reference_type,reference_id,actor_app_user_id)
  values(p_tenant_id,'ai',-v_delta,'ai_refund','reservation',p_reservation_id::text,p_app_user_id)
  on conflict (tenant_id,reference_type,reference_id)
    where credit_type='ai' and reason='ai_refund' and reference_type='reservation'
  do nothing;
  return true;
end;
$$;

revoke all on function public.recruitos_consume_ai_credits(uuid,uuid,integer,text,text) from public, anon, authenticated;
revoke all on function public.recruitos_get_ai_monthly_usage(uuid) from public, anon, authenticated;
revoke all on function public.recruitos_admin_topup_ai_credits(uuid,integer,text,text) from public, anon, authenticated;
revoke all on function public.recruitos_refund_ai_credits(uuid,uuid,uuid) from public, anon, authenticated;
grant execute on function public.recruitos_consume_ai_credits(uuid,uuid,integer,text,text) to service_role;
grant execute on function public.recruitos_get_ai_monthly_usage(uuid) to service_role;
grant execute on function public.recruitos_admin_topup_ai_credits(uuid,integer,text,text) to service_role;
grant execute on function public.recruitos_refund_ai_credits(uuid,uuid,uuid) to service_role;
