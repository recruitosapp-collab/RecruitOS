-- Cashfree subscription checkout records and idempotent payment webhook reconciliation.
create table if not exists public.platform_subscription_payments (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.platform_tenants(id) on delete restrict,
  plan_code text not null references public.platform_plans(code),
  billing_interval text not null check (billing_interval in ('monthly','annual')),
  amount_inr numeric(12,2) not null check (amount_inr > 0),
  currency text not null default 'INR' check (currency = 'INR'),
  order_id text not null unique,
  provider text not null default 'cashfree' check (provider = 'cashfree'),
  provider_order_id text,
  payment_session_id text,
  status text not null default 'pending' check (status in ('pending','success','failed','expired')),
  provider_payment_id text,
  provider_payment_status text,
  failure_reason text,
  activated_subscription_id uuid references public.platform_subscriptions(id) on delete set null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  paid_at timestamptz
);
create index if not exists platform_subscription_payments_tenant_created_idx
  on public.platform_subscription_payments(tenant_id,created_at desc);

create table if not exists public.platform_cashfree_webhook_events (
  event_key text primary key,
  event_type text not null,
  order_id text,
  payload_hash text not null check (payload_hash ~ '^[a-f0-9]{64}$'),
  outcome text not null default 'received' check (outcome in ('received','processed','duplicate_payment','unmatched','rejected','failed')),
  received_at timestamptz not null default now(),
  processed_at timestamptz,
  details jsonb not null default '{}'::jsonb
);
create index if not exists platform_cashfree_webhook_events_order_idx
  on public.platform_cashfree_webhook_events(order_id,received_at desc);

alter table public.platform_subscription_payments enable row level security;
alter table public.platform_cashfree_webhook_events enable row level security;
revoke all on public.platform_subscription_payments, public.platform_cashfree_webhook_events from public, anon, authenticated;
grant select,insert,update,delete on public.platform_subscription_payments, public.platform_cashfree_webhook_events to service_role;

create or replace function public.recruitos_process_cashfree_payment_event(
  p_event_key text,
  p_event_type text,
  p_order_id text,
  p_payment_id text,
  p_payment_status text,
  p_amount numeric,
  p_currency text,
  p_paid_at timestamptz,
  p_payload_hash text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_payment public.platform_subscription_payments%rowtype;
  v_plan public.platform_plans%rowtype;
  v_tenant public.platform_tenants%rowtype;
  v_start timestamptz := now();
  v_end timestamptz;
  v_active_seats integer;
  v_pending_invites integer;
  v_subscription_id uuid;
  v_event_inserted boolean := false;
  v_outcome text;
begin
  if p_event_key is null or length(p_event_key) not between 1 and 200
    or p_order_id is null or length(p_order_id) not between 1 and 100
    or p_payload_hash is null or p_payload_hash !~ '^[a-f0-9]{64}$'
    or p_currency <> 'INR' or p_amount is null or p_amount <= 0 then
    raise exception 'invalid payment event arguments' using errcode='22023';
  end if;

  insert into public.platform_cashfree_webhook_events(event_key,event_type,order_id,payload_hash)
  values(p_event_key,coalesce(p_event_type,'unknown'),p_order_id,p_payload_hash)
  on conflict(event_key) do nothing;
  v_event_inserted := found;
  if not v_event_inserted then
    return jsonb_build_object('accepted',true,'duplicate',true,'outcome','duplicate_event');
  end if;

  select * into v_payment from public.platform_subscription_payments where order_id=p_order_id for update;
  if not found then
    update public.platform_cashfree_webhook_events set outcome='unmatched',processed_at=now(),details=jsonb_build_object('reason','unknown_order')
      where event_key=p_event_key;
    return jsonb_build_object('accepted',true,'duplicate',false,'outcome','unmatched');
  end if;

  if v_payment.amount_inr <> p_amount or v_payment.currency <> p_currency then
    update public.platform_cashfree_webhook_events set outcome='rejected',processed_at=now(),details=jsonb_build_object('reason','amount_or_currency_mismatch')
      where event_key=p_event_key;
    return jsonb_build_object('accepted',true,'duplicate',false,'outcome','rejected');
  end if;

  if v_payment.status='success' and v_payment.activated_subscription_id is not null then
    update public.platform_cashfree_webhook_events set outcome='duplicate_payment',processed_at=now()
      where event_key=p_event_key;
    return jsonb_build_object('accepted',true,'duplicate',false,'outcome','duplicate_payment');
  end if;

  if upper(coalesce(p_payment_status,'')) not in ('SUCCESS','PAID') then
    update public.platform_subscription_payments
      set provider_payment_id=coalesce(p_payment_id,provider_payment_id),
          provider_payment_status=coalesce(p_payment_status,provider_payment_status),
          status=case when upper(coalesce(p_payment_status,'')) in ('FAILED','CANCELLED') then 'failed' else status end,
          failure_reason=case when upper(coalesce(p_payment_status,'')) in ('FAILED','CANCELLED') then left(coalesce(p_payment_status,'Payment failed'),200) else failure_reason end,
          updated_at=now()
      where id=v_payment.id;
    update public.platform_cashfree_webhook_events set outcome='processed',processed_at=now()
      where event_key=p_event_key;
    return jsonb_build_object('accepted',true,'duplicate',false,'outcome','processed','payment_status',p_payment_status);
  end if;

  select * into v_tenant from public.platform_tenants where id=v_payment.tenant_id for update;
  if not found or v_tenant.status not in ('active','pending') then
    update public.platform_cashfree_webhook_events set outcome='rejected',processed_at=now(),details=jsonb_build_object('reason','tenant_not_eligible')
      where event_key=p_event_key;
    return jsonb_build_object('accepted',true,'duplicate',false,'outcome','rejected');
  end if;
  select * into v_plan from public.platform_plans where code=v_payment.plan_code and active=true;
  if not found then
    update public.platform_cashfree_webhook_events set outcome='rejected',processed_at=now(),details=jsonb_build_object('reason','plan_unavailable')
      where event_key=p_event_key;
    return jsonb_build_object('accepted',true,'duplicate',false,'outcome','rejected');
  end if;

  select count(*) into v_active_seats from public.platform_tenant_memberships where tenant_id=v_payment.tenant_id and status='active';
  select count(*) into v_pending_invites from public.platform_tenant_invitations where tenant_id=v_payment.tenant_id and status='pending' and expires_at>now();
  if v_plan.seat_limit is not null and v_active_seats+v_pending_invites>v_plan.seat_limit then
    update public.platform_subscription_payments set status='success',provider_payment_id=p_payment_id,
      provider_payment_status=p_payment_status,paid_at=coalesce(p_paid_at,now()),failure_reason='Payment received; activation blocked by seat limit',updated_at=now()
      where id=v_payment.id;
    update public.platform_cashfree_webhook_events set outcome='rejected',processed_at=now(),details=jsonb_build_object('reason','seat_limit_exceeded')
      where event_key=p_event_key;
    return jsonb_build_object('accepted',true,'duplicate',false,'outcome','activation_blocked','reason','seat_limit_exceeded');
  end if;
  v_start := now();
  v_end := case when v_payment.billing_interval='annual' then v_start+interval '1 year' else v_start+interval '1 month' end;

  update public.platform_subscriptions set status='cancelled',updated_at=now()
    where tenant_id=v_payment.tenant_id and status in ('trial','active') and (ends_at is null or ends_at>now());
  insert into public.platform_subscriptions(tenant_id,plan_code,status,billing_interval,starts_at,ends_at,provider,provider_subscription_id)
    values(v_payment.tenant_id,v_payment.plan_code,'active',v_payment.billing_interval,v_start,v_end,'cashfree',p_order_id)
    returning id into v_subscription_id;
  update public.platform_tenants set plan_code=v_payment.plan_code,updated_at=now() where id=v_payment.tenant_id;
  update public.platform_subscription_payments
    set status='success',provider_payment_id=p_payment_id,provider_payment_status=p_payment_status,
        paid_at=coalesce(p_paid_at,now()),activated_subscription_id=v_subscription_id,updated_at=now()
    where id=v_payment.id;
  update public.platform_cashfree_webhook_events set outcome='processed',processed_at=now(),
    details=jsonb_build_object('subscription_id',v_subscription_id,'payment_id',p_payment_id)
    where event_key=p_event_key;
  return jsonb_build_object('accepted',true,'duplicate',false,'outcome','processed','subscription_id',v_subscription_id);
end;
$$;

revoke all on function public.recruitos_process_cashfree_payment_event(text,text,text,text,text,numeric,text,timestamptz,text) from public, anon, authenticated;
grant execute on function public.recruitos_process_cashfree_payment_event(text,text,text,text,text,numeric,text,timestamptz,text) to service_role;
