-- RecruitOS Cloudflare-native subscription lifecycle and Cashfree sandbox order/webhook persistence.
-- Draft only. Depends on 20261127200000_recruitos_worker_ai_entitlement_consent.sql.
-- All writes are tenant-locked RPCs; no plan prices or customer data are seeded.

do $migration$
begin
  if pg_catalog.to_regclass('public.subscriptions') is null
    or pg_catalog.to_regclass('public.plan_versions') is null
    or pg_catalog.to_regclass('public.subscription_events') is null
    or pg_catalog.to_regclass('public.workspace_memberships') is null
    or pg_catalog.to_regclass('public.workspace_stores') is null then
    raise exception 'Apply Worker AI entitlement/consent migration before subscription lifecycle migration';
  end if;
end;
$migration$;

create table if not exists public.cashfree_order_intents (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.agencies(id) on delete restrict,
  actor_id text not null,
  order_id text not null unique check (order_id ~ '^rco_[0-9a-f-]{36}$'),
  plan_version_id uuid not null references public.plan_versions(id) on delete restrict,
  billing_interval text not null check (billing_interval in ('monthly','annual')),
  amount_paise bigint not null check (amount_paise between 1 and 1000000000),
  currency text not null default 'INR' check (currency = 'INR'),
  idempotency_key text not null check (length(btrim(idempotency_key)) between 8 and 128),
  provider_order_id text unique,
  payment_id text,
  status text not null default 'intent' check (status in ('intent','provider_created','paid','failed','expired')),
  created_at timestamptz not null default statement_timestamp(),
  updated_at timestamptz not null default statement_timestamp(),
  unique (tenant_id, idempotency_key)
);
create index if not exists cashfree_order_intents_tenant_status_idx
  on public.cashfree_order_intents (tenant_id, status, created_at desc);

create table if not exists public.cashfree_webhook_events (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.agencies(id) on delete restrict,
  order_id text not null,
  provider_event_key text not null check (length(btrim(provider_event_key)) between 8 and 160),
  event_type text not null check (event_type in ('PAYMENT_SUCCESS','PAYMENT_FAILED','PAYMENT_USER_DROPPED')),
  payment_id text not null,
  amount_paise bigint not null check (amount_paise > 0),
  currency text not null check (currency = 'INR'),
  payload_sha256 text not null check (payload_sha256 ~ '^[0-9a-f]{64}$'),
  outcome text not null check (outcome in ('applied','ignored')),
  created_at timestamptz not null default statement_timestamp(),
  unique (tenant_id, provider_event_key)
);

alter table public.cashfree_order_intents enable row level security;
alter table public.cashfree_order_intents force row level security;
alter table public.cashfree_webhook_events enable row level security;
alter table public.cashfree_webhook_events force row level security;
revoke all on public.cashfree_order_intents from public, anon, authenticated, service_role;
revoke all on public.cashfree_webhook_events from public, anon, authenticated, service_role;

create or replace function public.recruitos_assert_subscription_owner(p_tenant_id uuid, p_actor_id text)
returns void language plpgsql security invoker set search_path = pg_catalog, pg_temp as $$
begin
  if p_tenant_id is null or p_actor_id is null or length(btrim(p_actor_id)) not between 1 and 128 then
    raise exception 'Invalid subscription actor' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.workspace_memberships m
    where m.tenant_id = p_tenant_id and m.user_id = p_actor_id and m.status = 'active'
  ) then
    raise exception 'Active tenant membership is required' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.workspace_stores ws
    cross join lateral jsonb_array_elements(
      case when jsonb_typeof(ws.payload) = 'array' then ws.payload else '[]'::jsonb end
    ) u
    where ws.tenant_id = p_tenant_id and ws.store_key = 'users'
      and u->>'id' = p_actor_id and u->>'isOwner' = 'true' and u->>'active' = 'true'
  ) then
    raise exception 'Workspace owner approval is required' using errcode = '42501';
  end if;
end;
$$;
revoke all on function public.recruitos_assert_subscription_owner(uuid,text) from public, anon, authenticated;
grant execute on function public.recruitos_assert_subscription_owner(uuid,text) to service_role;

create or replace function public.recruitos_subscription_read(p_tenant_id uuid, p_actor_id text)
returns jsonb language plpgsql security invoker set search_path = pg_catalog, pg_temp as $$
declare v_subscription public.subscriptions%rowtype; v_plan public.plan_versions%rowtype;
begin
  if p_tenant_id is null or p_actor_id is null then
    raise exception 'Invalid subscription read request' using errcode = '22023';
  end if;
  if not exists (select 1 from public.workspace_memberships m
    where m.tenant_id = p_tenant_id and m.user_id = p_actor_id and m.status = 'active') then
    raise exception 'Active tenant membership is required' using errcode = '42501';
  end if;
  select * into v_subscription from public.subscriptions s where s.tenant_id = p_tenant_id;
  if not found then return jsonb_build_object('available', false, 'reason', 'SUBSCRIPTION_NOT_PROVISIONED'); end if;
  select * into v_plan from public.plan_versions pv where pv.id = v_subscription.plan_version_id;
  if not found then raise exception 'Subscription plan version is missing' using errcode = '23503'; end if;
  return jsonb_build_object(
    'available', true,
    'subscription', jsonb_build_object(
      'status', v_subscription.status, 'planVersionId', v_subscription.plan_version_id,
      'billingInterval', v_subscription.billing_interval, 'trialUsed', v_subscription.trial_used,
      'trialStartedAt', v_subscription.trial_started_at, 'trialEndsAt', v_subscription.trial_ends_at,
      'currentPeriodStart', v_subscription.current_period_start, 'currentPeriodEnd', v_subscription.current_period_end,
      'graceEndsAt', v_subscription.grace_ends_at, 'cancelAtPeriodEnd', v_subscription.cancel_at_period_end,
      'cancelledAt', v_subscription.cancelled_at, 'revision', v_subscription.revision
    ),
    'plan', jsonb_build_object('id', v_plan.plan_id, 'version', v_plan.version, 'currency', v_plan.currency,
      'includedAiCredits', v_plan.included_ai_credits, 'entitlements', v_plan.entitlements)
  );
end;
$$;

create or replace function public.recruitos_subscription_start_trial(
  p_tenant_id uuid, p_actor_id text, p_plan_version_id uuid, p_idempotency_key text
) returns jsonb language plpgsql security invoker set search_path = pg_catalog, pg_temp as $$
declare v_plan public.plan_versions%rowtype; v_subscription public.subscriptions%rowtype; v_event public.subscription_events%rowtype;
  v_existing boolean := false; v_start timestamptz := statement_timestamp(); v_end timestamptz; v_old_status text;
begin
  if p_tenant_id is null or p_plan_version_id is null or p_idempotency_key is null
    or p_idempotency_key !~ '^[A-Za-z0-9._:-]{8,122} using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtext('ai-credit-ledger:' || p_tenant_id::text));
  perform public.recruitos_assert_subscription_owner(p_tenant_id, p_actor_id);
  select * into v_event from public.subscription_events e
    where e.tenant_id = p_tenant_id and e.idempotency_key = 'trial:' || p_idempotency_key;
  if found then
    if v_event.event_type <> 'trial_started' or v_event.actor_id <> p_actor_id
      or v_event.plan_version_id <> p_plan_version_id then
      raise exception 'Trial idempotency key conflict' using errcode = '23505';
    end if;
    select * into v_subscription from public.subscriptions s where s.tenant_id = p_tenant_id;
    return jsonb_build_object('ok', true, 'duplicate', true, 'status', v_subscription.status,
      'trialEndsAt', v_subscription.trial_ends_at, 'revision', v_subscription.revision);
  end if;
  select pv.* into v_plan from public.plan_versions pv join public.plans p on p.id = pv.plan_id
    where pv.id = p_plan_version_id and pv.status = 'published' and p.status = 'active'
      and pv.effective_at <= v_start and pv.trial_days between 1 and 30;
  if not found then raise exception 'Published trial plan is unavailable' using errcode = 'P0002'; end if;
  v_end := v_start + make_interval(days => v_plan.trial_days);
  select * into v_subscription from public.subscriptions s where s.tenant_id = p_tenant_id for update;
  v_existing := found;
  if v_existing and (v_subscription.trial_used or v_subscription.status not in ('free','cancelled','expired')) then
    raise exception 'Trial is already used or subscription is not eligible' using errcode = '23514';
  end if;
  v_old_status := case when v_existing then v_subscription.status else null end;
  if v_existing then
    update public.subscriptions set plan_version_id = p_plan_version_id, status = 'trialing',
      billing_interval = null, trial_used = true, trial_started_at = v_start, trial_ends_at = v_end,
      current_period_start = null, current_period_end = null, grace_ends_at = null,
      cancel_at_period_end = false, cancelled_at = null, provider = null,
      provider_customer_id = null, provider_subscription_id = null
    where tenant_id = p_tenant_id returning * into v_subscription;
  else
    insert into public.subscriptions (tenant_id, plan_version_id, status, trial_used, trial_started_at, trial_ends_at)
    values (p_tenant_id, p_plan_version_id, 'trialing', true, v_start, v_end)
    returning * into v_subscription;
  end if;
  insert into public.subscription_events (tenant_id, actor_id, event_type, from_status, to_status, plan_version_id, idempotency_key, metadata)
  values (p_tenant_id, p_actor_id, 'trial_started', v_old_status,
    'trialing', p_plan_version_id, 'trial:' || p_idempotency_key,
    jsonb_build_object('trialDays', v_plan.trial_days, 'subscriptionRevision', v_subscription.revision));
  return jsonb_build_object('ok', true, 'duplicate', false, 'status', v_subscription.status,
    'trialEndsAt', v_subscription.trial_ends_at, 'revision', v_subscription.revision);
end;
$$;

create or replace function public.recruitos_subscription_cancel(
  p_tenant_id uuid, p_actor_id text, p_cancel_at_period_end boolean, p_idempotency_key text
) returns jsonb language plpgsql security invoker set search_path = pg_catalog, pg_temp as $$
declare v_subscription public.subscriptions%rowtype; v_event public.subscription_events%rowtype;
  v_new_status text; v_cancel_at_end boolean; v_key text; v_old_status text;
begin
  if p_tenant_id is null or p_cancel_at_period_end is null or p_idempotency_key is null
    or p_idempotency_key !~ '^[A-Za-z0-9._:-]{8,122} using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtext('ai-credit-ledger:' || p_tenant_id::text));
  perform public.recruitos_assert_subscription_owner(p_tenant_id, p_actor_id);
  v_key := 'cancel:' || p_idempotency_key;
  select * into v_event from public.subscription_events e where e.tenant_id = p_tenant_id and e.idempotency_key = v_key;
  if found then
    if v_event.event_type <> 'cancelled' or v_event.actor_id <> p_actor_id then
      raise exception 'Cancellation idempotency key conflict' using errcode = '23505';
    end if;
    select * into v_subscription from public.subscriptions s where s.tenant_id = p_tenant_id;
    return jsonb_build_object('ok', true, 'duplicate', true, 'status', v_subscription.status,
      'cancelAtPeriodEnd', v_subscription.cancel_at_period_end, 'revision', v_subscription.revision);
  end if;
  select * into v_subscription from public.subscriptions s where s.tenant_id = p_tenant_id for update;
  if not found then raise exception 'Subscription is not provisioned' using errcode = 'P0002'; end if;
  v_old_status := v_subscription.status;
  if v_subscription.provider_subscription_id is not null then
    raise exception 'Provider-managed recurring cancellation is not implemented' using errcode = '0A000';
  end if;
  v_cancel_at_end := p_cancel_at_period_end and coalesce(v_subscription.current_period_end > statement_timestamp(), false);
  v_new_status := case when v_cancel_at_end then v_subscription.status else 'cancelled' end;
  update public.subscriptions set status = v_new_status, cancel_at_period_end = v_cancel_at_end,
    cancelled_at = case when v_cancel_at_end then null else statement_timestamp() end
    where tenant_id = p_tenant_id returning * into v_subscription;
  insert into public.subscription_events (tenant_id, actor_id, event_type, from_status, to_status, plan_version_id, idempotency_key, metadata)
  values (p_tenant_id, p_actor_id, 'cancelled', v_old_status, v_new_status,
    v_subscription.plan_version_id, v_key,
    jsonb_build_object('cancelAtPeriodEnd', v_cancel_at_end, 'currentPeriodEnd', v_subscription.current_period_end));
  return jsonb_build_object('ok', true, 'duplicate', false, 'status', v_subscription.status,
    'cancelAtPeriodEnd', v_subscription.cancel_at_period_end, 'revision', v_subscription.revision);
end;
$$;

create or replace function public.recruitos_cashfree_create_order_intent(
  p_tenant_id uuid, p_actor_id text, p_plan_version_id uuid, p_billing_interval text, p_idempotency_key text
) returns jsonb language plpgsql security invoker set search_path = pg_catalog, pg_temp as $$
declare v_plan public.plan_versions%rowtype; v_amount bigint; v_existing public.cashfree_order_intents%rowtype;
  v_order_id text; v_event_key text;
begin
  if p_tenant_id is null or p_plan_version_id is null or p_billing_interval not in ('monthly','annual')
    or p_idempotency_key is null or p_idempotency_key !~ '^[A-Za-z0-9._:-]{8,128}$' then
    raise exception 'Invalid Cashfree order intent' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtext('ai-credit-ledger:' || p_tenant_id::text));
  perform public.recruitos_assert_subscription_owner(p_tenant_id, p_actor_id);
  select * into v_existing from public.cashfree_order_intents o
    where o.tenant_id = p_tenant_id and o.idempotency_key = p_idempotency_key for update;
  if found then
    if v_existing.actor_id <> p_actor_id or v_existing.plan_version_id <> p_plan_version_id
      or v_existing.billing_interval <> p_billing_interval then
      raise exception 'Cashfree order idempotency conflict' using errcode = '23505';
    end if;
    return jsonb_build_object('ok', true, 'duplicate', true, 'orderId', v_existing.order_id,
      'amountPaise', v_existing.amount_paise, 'currency', v_existing.currency, 'status', v_existing.status);
  end if;
  select pv.* into v_plan from public.plan_versions pv join public.plans p on p.id = pv.plan_id
    where pv.id = p_plan_version_id and pv.status = 'published' and p.status = 'active' and pv.effective_at <= statement_timestamp();
  if not found then raise exception 'Published plan version is unavailable' using errcode = 'P0002'; end if;
  v_amount := case when p_billing_interval = 'monthly' then v_plan.monthly_price_paise else v_plan.annual_price_paise end;
  if v_amount is null or v_amount <= 0 or v_amount > 1000000000 then
    raise exception 'Plan price is not configured for this billing interval' using errcode = '23514';
  end if;
  v_order_id := 'rco_' || gen_random_uuid()::text;
  insert into public.cashfree_order_intents (tenant_id, actor_id, order_id, plan_version_id, billing_interval, amount_paise, idempotency_key)
  values (p_tenant_id, p_actor_id, v_order_id, p_plan_version_id, p_billing_interval, v_amount, p_idempotency_key)
  returning * into v_existing;
  return jsonb_build_object('ok', true, 'duplicate', false, 'orderId', v_existing.order_id,
    'amountPaise', v_existing.amount_paise, 'currency', v_existing.currency, 'status', v_existing.status);
end;
$$;

create or replace function public.recruitos_cashfree_attach_provider_order(
  p_tenant_id uuid, p_actor_id text, p_order_id text, p_provider_order_id text
) returns jsonb language plpgsql security invoker set search_path = pg_catalog, pg_temp as $$
declare v_order public.cashfree_order_intents%rowtype;
begin
  if p_tenant_id is null or p_order_id is null or p_provider_order_id is null
    or length(btrim(p_provider_order_id)) not between 1 and 128 then
    raise exception 'Invalid Cashfree provider order reference' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtext('ai-credit-ledger:' || p_tenant_id::text));
  perform public.recruitos_assert_subscription_owner(p_tenant_id, p_actor_id);
  select * into v_order from public.cashfree_order_intents o
    where o.tenant_id = p_tenant_id and o.order_id = p_order_id and o.actor_id = p_actor_id for update;
  if not found then raise exception 'Cashfree order intent not found' using errcode = 'P0002'; end if;
  if v_order.provider_order_id is not null and v_order.provider_order_id <> p_provider_order_id then
    raise exception 'Cashfree provider order id conflict' using errcode = '23505';
  end if;
  if v_order.status in ('paid','failed','expired') then
    raise exception 'Cashfree order is already terminal' using errcode = '23514';
  end if;
  update public.cashfree_order_intents set provider_order_id = p_provider_order_id,
    status = 'provider_created', updated_at = statement_timestamp()
    where id = v_order.id returning * into v_order;
  return jsonb_build_object('ok', true, 'orderId', v_order.order_id,
    'providerOrderId', v_order.provider_order_id, 'status', v_order.status);
end;
$$;

create or replace function public.recruitos_cashfree_resolve_webhook_order(p_order_id text)
returns jsonb language plpgsql security invoker set search_path = pg_catalog, pg_temp as $$
declare v_order public.cashfree_order_intents%rowtype;
begin
  if p_order_id is null or length(btrim(p_order_id)) not between 1 and 128 then
    raise exception 'Invalid Cashfree webhook order ID' using errcode = '22023';
  end if;
  select * into v_order from public.cashfree_order_intents o where o.order_id = p_order_id;
  if not found then return jsonb_build_object('found', false); end if;
  return jsonb_build_object('found', true, 'tenantId', v_order.tenant_id,
    'orderId', v_order.order_id, 'amountPaise', v_order.amount_paise, 'currency', v_order.currency,
    'providerOrderId', v_order.provider_order_id, 'status', v_order.status);
end;
$$;

create or replace function public.recruitos_cashfree_apply_payment_event(
  p_tenant_id uuid, p_order_id text, p_provider_event_key text, p_event_type text,
  p_payment_id text, p_amount_paise bigint, p_currency text, p_payload_sha256 text
) returns jsonb language plpgsql security invoker set search_path = pg_catalog, pg_temp as $$
declare v_order public.cashfree_order_intents%rowtype; v_existing public.cashfree_webhook_events%rowtype;
  v_subscription public.subscriptions%rowtype; v_had_subscription boolean := false;
  v_start timestamptz; v_end timestamptz; v_outcome text := 'applied'; v_sub_event text;
  v_old_plan_version_id uuid; v_old_status text;
begin
  if p_tenant_id is null or p_order_id is null or p_provider_event_key is null
    or length(btrim(p_provider_event_key)) not between 8 and 160
    or p_event_type not in ('PAYMENT_SUCCESS','PAYMENT_FAILED','PAYMENT_USER_DROPPED')
    or p_payment_id is null or length(btrim(p_payment_id)) not between 1 and 128
    or p_amount_paise is null or p_amount_paise <= 0 or p_currency is distinct from 'INR'
    or p_payload_sha256 is null or p_payload_sha256 !~ '^[0-9a-f]{64}$' then
    raise exception 'Invalid Cashfree payment event' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtext('ai-credit-ledger:' || p_tenant_id::text));
  select * into v_order from public.cashfree_order_intents o
    where o.tenant_id = p_tenant_id and o.order_id = p_order_id for update;
  if not found then raise exception 'Cashfree order not found for tenant' using errcode = 'P0002'; end if;
  select * into v_existing from public.cashfree_webhook_events e
    where e.tenant_id = p_tenant_id and e.provider_event_key = p_provider_event_key;
  if found then
    if v_existing.order_id <> p_order_id or v_existing.event_type <> p_event_type
      or v_existing.payment_id <> p_payment_id or v_existing.amount_paise <> p_amount_paise
      or v_existing.payload_sha256 <> p_payload_sha256 then
      raise exception 'Cashfree webhook idempotency conflict' using errcode = '23505';
    end if;
    return jsonb_build_object('ok', true, 'duplicate', true, 'outcome', v_existing.outcome, 'orderStatus', v_order.status);
  end if;
  if p_amount_paise <> v_order.amount_paise or p_currency <> v_order.currency then
    raise exception 'Cashfree payment amount/currency mismatch' using errcode = '23514';
  end if;
  if v_order.status = 'paid' then
    if v_order.payment_id is distinct from p_payment_id then
      raise exception 'Paid Cashfree order has a different payment reference' using errcode = '23505';
    end if;
    v_outcome := 'ignored';
  elsif p_event_type = 'PAYMENT_SUCCESS' then
    select * into v_subscription from public.subscriptions s where s.tenant_id = p_tenant_id for update;
    v_had_subscription := found;
    if v_had_subscription then v_old_plan_version_id := v_subscription.plan_version_id; v_old_status := v_subscription.status; end if;
    if v_had_subscription and v_subscription.plan_version_id = v_order.plan_version_id
      and v_subscription.current_period_end > statement_timestamp() then
      v_start := v_subscription.current_period_end;
    else
      v_start := statement_timestamp();
    end if;
    v_end := case when v_order.billing_interval = 'monthly'
      then v_start + interval '1 month' else v_start + interval '1 year' end;
    insert into public.subscriptions (tenant_id, plan_version_id, status, billing_interval, trial_used,
      current_period_start, current_period_end, grace_ends_at, cancel_at_period_end, cancelled_at,
      provider, provider_customer_id, provider_subscription_id)
    values (p_tenant_id, v_order.plan_version_id, 'active', v_order.billing_interval,
      coalesce(v_subscription.trial_used, false), v_start, v_end, null, false, null,
      'cashfree', null, null)
    on conflict (tenant_id) do update set plan_version_id = excluded.plan_version_id,
      status = 'active', billing_interval = excluded.billing_interval,
      current_period_start = excluded.current_period_start, current_period_end = excluded.current_period_end,
      grace_ends_at = null, cancel_at_period_end = false, cancelled_at = null, provider = 'cashfree'
    returning * into v_subscription;
    v_sub_event := case when v_had_subscription and v_old_plan_version_id = v_order.plan_version_id
      then 'renewed' else 'plan_changed' end;
    insert into public.subscription_events (tenant_id, actor_id, event_type, from_status, to_status,
      plan_version_id, idempotency_key, metadata)
    values (p_tenant_id, v_order.actor_id, v_sub_event,
      v_old_status, 'active', v_order.plan_version_id,
      'cf:' || left(p_provider_event_key, 124),
      jsonb_build_object('orderId', p_order_id, 'paymentId', p_payment_id, 'amountPaise', p_amount_paise));
    update public.cashfree_order_intents set status = 'paid', payment_id = p_payment_id,
      updated_at = statement_timestamp() where id = v_order.id returning * into v_order;
  else
    if v_order.status not in ('paid','failed','expired') then
      update public.cashfree_order_intents set status = 'failed', payment_id = p_payment_id,
        updated_at = statement_timestamp() where id = v_order.id returning * into v_order;
      select * into v_subscription from public.subscriptions s where s.tenant_id = p_tenant_id for update;
      if found and v_subscription.status = 'active'
        and (v_subscription.current_period_end is null or v_subscription.current_period_end <= statement_timestamp()) then
        update public.subscriptions set status = 'grace_period',
          grace_ends_at = statement_timestamp() + interval '7 days'
          where tenant_id = p_tenant_id returning * into v_subscription;
        insert into public.subscription_events (tenant_id, actor_id, event_type, from_status, to_status,
          plan_version_id, idempotency_key, metadata)
        values (p_tenant_id, v_order.actor_id, 'grace_started', 'active', 'grace_period',
          v_subscription.plan_version_id, 'cf:' || left(p_provider_event_key, 124),
          jsonb_build_object('orderId', p_order_id, 'paymentId', p_payment_id));
      else
        insert into public.subscription_events (tenant_id, actor_id, event_type, from_status, to_status,
          plan_version_id, idempotency_key, metadata)
        values (p_tenant_id, v_order.actor_id, 'payment_failed',
          case when found then v_subscription.status else null end,
          case when found then v_subscription.status else null end,
          case when found then v_subscription.plan_version_id else v_order.plan_version_id end,
          'cf:' || left(p_provider_event_key, 124),
          jsonb_build_object('orderId', p_order_id, 'paymentId', p_payment_id));
      end if;
    else
      v_outcome := 'ignored';
    end if;
  end if;
  insert into public.cashfree_webhook_events (tenant_id, order_id, provider_event_key, event_type,
    payment_id, amount_paise, currency, payload_sha256, outcome)
  values (p_tenant_id, p_order_id, p_provider_event_key, p_event_type,
    p_payment_id, p_amount_paise, p_currency, p_payload_sha256, v_outcome);
  return jsonb_build_object('ok', true, 'duplicate', false, 'outcome', v_outcome,
    'orderStatus', v_order.status, 'subscriptionStatus',
    (select s.status from public.subscriptions s where s.tenant_id = p_tenant_id));
end;
$$;


create or replace function public.recruitos_subscription_switch_free(
  p_tenant_id uuid, p_actor_id text, p_free_plan_version_id uuid, p_idempotency_key text
) returns jsonb language plpgsql security invoker set search_path = pg_catalog, pg_temp as $
declare v_plan public.plan_versions%rowtype; v_subscription public.subscriptions%rowtype;
  v_event public.subscription_events%rowtype; v_existing boolean := false; v_old_status text;
  v_key text;
begin
  if p_tenant_id is null or p_free_plan_version_id is null or p_idempotency_key is null
    or p_idempotency_key !~ '^[A-Za-z0-9._:-]{8,122}
returns trigger language plpgsql security invoker set search_path = pg_catalog, pg_temp as $$
begin
  raise exception 'Billing history is append-only' using errcode = '55000';
end;
$$;
revoke all on function public.recruitos_reject_billing_history_mutation() from public, anon, authenticated, service_role;
drop trigger if exists subscription_events_append_only on public.subscription_events;
create trigger subscription_events_append_only before update or delete on public.subscription_events
for each row execute function public.recruitos_reject_billing_history_mutation();
drop trigger if exists cashfree_webhook_events_append_only on public.cashfree_webhook_events;
create trigger cashfree_webhook_events_append_only before update or delete on public.cashfree_webhook_events
for each row execute function public.recruitos_reject_billing_history_mutation();

revoke all on function public.recruitos_subscription_read(uuid,text) from public, anon, authenticated;
revoke all on function public.recruitos_subscription_start_trial(uuid,text,uuid,text) from public, anon, authenticated;
revoke all on function public.recruitos_subscription_cancel(uuid,text,boolean,text) from public, anon, authenticated;
revoke all on function public.recruitos_subscription_switch_free(uuid,text,uuid,text) from public, anon, authenticated;
revoke all on function public.recruitos_subscription_reconcile_expiry(uuid) from public, anon, authenticated;
revoke all on function public.recruitos_cashfree_create_order_intent(uuid,text,uuid,text,text) from public, anon, authenticated;
revoke all on function public.recruitos_cashfree_attach_provider_order(uuid,text,text,text) from public, anon, authenticated;
revoke all on function public.recruitos_cashfree_resolve_webhook_order(text) from public, anon, authenticated;
revoke all on function public.recruitos_cashfree_apply_payment_event(uuid,text,text,text,text,bigint,text,text) from public, anon, authenticated;
grant execute on function public.recruitos_subscription_read(uuid,text) to service_role;
grant execute on function public.recruitos_subscription_start_trial(uuid,text,uuid,text) to service_role;
grant execute on function public.recruitos_subscription_cancel(uuid,text,boolean,text) to service_role;
grant execute on function public.recruitos_subscription_switch_free(uuid,text,uuid,text) to service_role;
grant execute on function public.recruitos_subscription_reconcile_expiry(uuid) to service_role;
grant execute on function public.recruitos_cashfree_create_order_intent(uuid,text,uuid,text,text) to service_role;
grant execute on function public.recruitos_cashfree_attach_provider_order(uuid,text,text,text) to service_role;
grant execute on function public.recruitos_cashfree_resolve_webhook_order(text) to service_role;
grant execute on function public.recruitos_cashfree_apply_payment_event(uuid,text,text,text,text,bigint,text,text) to service_role;

comment on table public.cashfree_order_intents is 'Tenant-scoped immutable-price Cashfree sandbox order intents; amount is derived from a published plan version.';
comment on table public.cashfree_webhook_events is 'Append-only tenant-scoped Cashfree webhook idempotency/audit records; raw payload and secrets are never stored.';
 then
    raise exception 'Invalid trial request' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtext('ai-credit-ledger:' || p_tenant_id::text));
  perform public.recruitos_assert_subscription_owner(p_tenant_id, p_actor_id);
  select * into v_event from public.subscription_events e
    where e.tenant_id = p_tenant_id and e.idempotency_key = 'trial:' || p_idempotency_key;
  if found then
    if v_event.event_type <> 'trial_started' or v_event.actor_id <> p_actor_id
      or v_event.plan_version_id <> p_plan_version_id then
      raise exception 'Trial idempotency key conflict' using errcode = '23505';
    end if;
    select * into v_subscription from public.subscriptions s where s.tenant_id = p_tenant_id;
    return jsonb_build_object('ok', true, 'duplicate', true, 'status', v_subscription.status,
      'trialEndsAt', v_subscription.trial_ends_at, 'revision', v_subscription.revision);
  end if;
  select pv.* into v_plan from public.plan_versions pv join public.plans p on p.id = pv.plan_id
    where pv.id = p_plan_version_id and pv.status = 'published' and p.status = 'active'
      and pv.effective_at <= v_start and pv.trial_days between 1 and 30;
  if not found then raise exception 'Published trial plan is unavailable' using errcode = 'P0002'; end if;
  v_end := v_start + make_interval(days => v_plan.trial_days);
  select * into v_subscription from public.subscriptions s where s.tenant_id = p_tenant_id for update;
  v_existing := found;
  if v_existing and (v_subscription.trial_used or v_subscription.status not in ('free','cancelled','expired')) then
    raise exception 'Trial is already used or subscription is not eligible' using errcode = '23514';
  end if;
  if v_existing then
    update public.subscriptions set plan_version_id = p_plan_version_id, status = 'trialing',
      billing_interval = null, trial_used = true, trial_started_at = v_start, trial_ends_at = v_end,
      current_period_start = null, current_period_end = null, grace_ends_at = null,
      cancel_at_period_end = false, cancelled_at = null, provider = null,
      provider_customer_id = null, provider_subscription_id = null
    where tenant_id = p_tenant_id returning * into v_subscription;
  else
    insert into public.subscriptions (tenant_id, plan_version_id, status, trial_used, trial_started_at, trial_ends_at)
    values (p_tenant_id, p_plan_version_id, 'trialing', true, v_start, v_end)
    returning * into v_subscription;
  end if;
  insert into public.subscription_events (tenant_id, actor_id, event_type, from_status, to_status, plan_version_id, idempotency_key, metadata)
  values (p_tenant_id, p_actor_id, 'trial_started', case when v_existing then 'free' else null end,
    'trialing', p_plan_version_id, 'trial:' || p_idempotency_key,
    jsonb_build_object('trialDays', v_plan.trial_days, 'subscriptionRevision', v_subscription.revision));
  return jsonb_build_object('ok', true, 'duplicate', false, 'status', v_subscription.status,
    'trialEndsAt', v_subscription.trial_ends_at, 'revision', v_subscription.revision);
end;
$$;

create or replace function public.recruitos_subscription_cancel(
  p_tenant_id uuid, p_actor_id text, p_cancel_at_period_end boolean, p_idempotency_key text
) returns jsonb language plpgsql security invoker set search_path = pg_catalog, pg_temp as $$
declare v_subscription public.subscriptions%rowtype; v_event public.subscription_events%rowtype;
  v_new_status text; v_cancel_at_end boolean; v_key text;
begin
  if p_tenant_id is null or p_cancel_at_period_end is null or p_idempotency_key is null
    or p_idempotency_key !~ '^[A-Za-z0-9._:-]{8,128}$' then
    raise exception 'Invalid subscription cancellation request' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtext('ai-credit-ledger:' || p_tenant_id::text));
  perform public.recruitos_assert_subscription_owner(p_tenant_id, p_actor_id);
  v_key := 'cancel:' || p_idempotency_key;
  select * into v_event from public.subscription_events e where e.tenant_id = p_tenant_id and e.idempotency_key = v_key;
  if found then
    if v_event.event_type <> 'cancelled' or v_event.actor_id <> p_actor_id then
      raise exception 'Cancellation idempotency key conflict' using errcode = '23505';
    end if;
    select * into v_subscription from public.subscriptions s where s.tenant_id = p_tenant_id;
    return jsonb_build_object('ok', true, 'duplicate', true, 'status', v_subscription.status,
      'cancelAtPeriodEnd', v_subscription.cancel_at_period_end, 'revision', v_subscription.revision);
  end if;
  select * into v_subscription from public.subscriptions s where s.tenant_id = p_tenant_id for update;
  if not found then raise exception 'Subscription is not provisioned' using errcode = 'P0002'; end if;
  if v_subscription.provider_subscription_id is not null then
    raise exception 'Provider-managed recurring cancellation is not implemented' using errcode = '0A000';
  end if;
  v_cancel_at_end := p_cancel_at_period_end and v_subscription.current_period_end > statement_timestamp();
  v_new_status := case when v_cancel_at_end then v_subscription.status else 'cancelled' end;
  update public.subscriptions set status = v_new_status, cancel_at_period_end = v_cancel_at_end,
    cancelled_at = case when v_cancel_at_end then null else statement_timestamp() end
    where tenant_id = p_tenant_id returning * into v_subscription;
  insert into public.subscription_events (tenant_id, actor_id, event_type, from_status, to_status, plan_version_id, idempotency_key, metadata)
  values (p_tenant_id, p_actor_id, 'cancelled', v_subscription.status, v_new_status,
    v_subscription.plan_version_id, v_key,
    jsonb_build_object('cancelAtPeriodEnd', v_cancel_at_end, 'currentPeriodEnd', v_subscription.current_period_end));
  return jsonb_build_object('ok', true, 'duplicate', false, 'status', v_subscription.status,
    'cancelAtPeriodEnd', v_subscription.cancel_at_period_end, 'revision', v_subscription.revision);
end;
$$;

create or replace function public.recruitos_cashfree_create_order_intent(
  p_tenant_id uuid, p_actor_id text, p_plan_version_id uuid, p_billing_interval text, p_idempotency_key text
) returns jsonb language plpgsql security invoker set search_path = pg_catalog, pg_temp as $$
declare v_plan public.plan_versions%rowtype; v_amount bigint; v_existing public.cashfree_order_intents%rowtype;
  v_order_id text; v_event_key text;
begin
  if p_tenant_id is null or p_plan_version_id is null or p_billing_interval not in ('monthly','annual')
    or p_idempotency_key is null or p_idempotency_key !~ '^[A-Za-z0-9._:-]{8,128}$' then
    raise exception 'Invalid Cashfree order intent' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtext('ai-credit-ledger:' || p_tenant_id::text));
  perform public.recruitos_assert_subscription_owner(p_tenant_id, p_actor_id);
  select * into v_existing from public.cashfree_order_intents o
    where o.tenant_id = p_tenant_id and o.idempotency_key = p_idempotency_key for update;
  if found then
    if v_existing.actor_id <> p_actor_id or v_existing.plan_version_id <> p_plan_version_id
      or v_existing.billing_interval <> p_billing_interval then
      raise exception 'Cashfree order idempotency conflict' using errcode = '23505';
    end if;
    return jsonb_build_object('ok', true, 'duplicate', true, 'orderId', v_existing.order_id,
      'amountPaise', v_existing.amount_paise, 'currency', v_existing.currency, 'status', v_existing.status);
  end if;
  select pv.* into v_plan from public.plan_versions pv join public.plans p on p.id = pv.plan_id
    where pv.id = p_plan_version_id and pv.status = 'published' and p.status = 'active' and pv.effective_at <= statement_timestamp();
  if not found then raise exception 'Published plan version is unavailable' using errcode = 'P0002'; end if;
  v_amount := case when p_billing_interval = 'monthly' then v_plan.monthly_price_paise else v_plan.annual_price_paise end;
  if v_amount is null or v_amount <= 0 or v_amount > 1000000000 then
    raise exception 'Plan price is not configured for this billing interval' using errcode = '23514';
  end if;
  v_order_id := 'rco_' || gen_random_uuid()::text;
  insert into public.cashfree_order_intents (tenant_id, actor_id, order_id, plan_version_id, billing_interval, amount_paise, idempotency_key)
  values (p_tenant_id, p_actor_id, v_order_id, p_plan_version_id, p_billing_interval, v_amount, p_idempotency_key)
  returning * into v_existing;
  return jsonb_build_object('ok', true, 'duplicate', false, 'orderId', v_existing.order_id,
    'amountPaise', v_existing.amount_paise, 'currency', v_existing.currency, 'status', v_existing.status);
end;
$$;

create or replace function public.recruitos_cashfree_attach_provider_order(
  p_tenant_id uuid, p_actor_id text, p_order_id text, p_provider_order_id text
) returns jsonb language plpgsql security invoker set search_path = pg_catalog, pg_temp as $$
declare v_order public.cashfree_order_intents%rowtype;
begin
  if p_tenant_id is null or p_order_id is null or p_provider_order_id is null
    or length(btrim(p_provider_order_id)) not between 1 and 128 then
    raise exception 'Invalid Cashfree provider order reference' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtext('ai-credit-ledger:' || p_tenant_id::text));
  perform public.recruitos_assert_subscription_owner(p_tenant_id, p_actor_id);
  select * into v_order from public.cashfree_order_intents o
    where o.tenant_id = p_tenant_id and o.order_id = p_order_id and o.actor_id = p_actor_id for update;
  if not found then raise exception 'Cashfree order intent not found' using errcode = 'P0002'; end if;
  if v_order.provider_order_id is not null and v_order.provider_order_id <> p_provider_order_id then
    raise exception 'Cashfree provider order id conflict' using errcode = '23505';
  end if;
  if v_order.status in ('paid','failed','expired') then
    raise exception 'Cashfree order is already terminal' using errcode = '23514';
  end if;
  update public.cashfree_order_intents set provider_order_id = p_provider_order_id,
    status = 'provider_created', updated_at = statement_timestamp()
    where id = v_order.id returning * into v_order;
  return jsonb_build_object('ok', true, 'orderId', v_order.order_id,
    'providerOrderId', v_order.provider_order_id, 'status', v_order.status);
end;
$$;

create or replace function public.recruitos_cashfree_resolve_webhook_order(p_order_id text)
returns jsonb language plpgsql security invoker set search_path = pg_catalog, pg_temp as $$
declare v_order public.cashfree_order_intents%rowtype;
begin
  if p_order_id is null or length(btrim(p_order_id)) not between 1 and 128 then
    raise exception 'Invalid Cashfree webhook order ID' using errcode = '22023';
  end if;
  select * into v_order from public.cashfree_order_intents o where o.order_id = p_order_id;
  if not found then return jsonb_build_object('found', false); end if;
  return jsonb_build_object('found', true, 'tenantId', v_order.tenant_id,
    'orderId', v_order.order_id, 'amountPaise', v_order.amount_paise, 'currency', v_order.currency,
    'providerOrderId', v_order.provider_order_id, 'status', v_order.status);
end;
$$;

create or replace function public.recruitos_cashfree_apply_payment_event(
  p_tenant_id uuid, p_order_id text, p_provider_event_key text, p_event_type text,
  p_payment_id text, p_amount_paise bigint, p_currency text, p_payload_sha256 text
) returns jsonb language plpgsql security invoker set search_path = pg_catalog, pg_temp as $$
declare v_order public.cashfree_order_intents%rowtype; v_existing public.cashfree_webhook_events%rowtype;
  v_subscription public.subscriptions%rowtype; v_had_subscription boolean := false;
  v_start timestamptz; v_end timestamptz; v_outcome text := 'applied'; v_sub_event text;
begin
  if p_tenant_id is null or p_order_id is null or p_provider_event_key is null
    or length(btrim(p_provider_event_key)) not between 8 and 160
    or p_event_type not in ('PAYMENT_SUCCESS','PAYMENT_FAILED','PAYMENT_USER_DROPPED')
    or p_payment_id is null or length(btrim(p_payment_id)) not between 1 and 128
    or p_amount_paise is null or p_amount_paise <= 0 or p_currency is distinct from 'INR'
    or p_payload_sha256 is null or p_payload_sha256 !~ '^[0-9a-f]{64}$' then
    raise exception 'Invalid Cashfree payment event' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtext('ai-credit-ledger:' || p_tenant_id::text));
  select * into v_order from public.cashfree_order_intents o
    where o.tenant_id = p_tenant_id and o.order_id = p_order_id for update;
  if not found then raise exception 'Cashfree order not found for tenant' using errcode = 'P0002'; end if;
  select * into v_existing from public.cashfree_webhook_events e
    where e.tenant_id = p_tenant_id and e.provider_event_key = p_provider_event_key;
  if found then
    if v_existing.order_id <> p_order_id or v_existing.event_type <> p_event_type
      or v_existing.payment_id <> p_payment_id or v_existing.amount_paise <> p_amount_paise
      or v_existing.payload_sha256 <> p_payload_sha256 then
      raise exception 'Cashfree webhook idempotency conflict' using errcode = '23505';
    end if;
    return jsonb_build_object('ok', true, 'duplicate', true, 'outcome', v_existing.outcome, 'orderStatus', v_order.status);
  end if;
  if p_amount_paise <> v_order.amount_paise or p_currency <> v_order.currency then
    raise exception 'Cashfree payment amount/currency mismatch' using errcode = '23514';
  end if;
  if v_order.status = 'paid' then
    if v_order.payment_id is distinct from p_payment_id then
      raise exception 'Paid Cashfree order has a different payment reference' using errcode = '23505';
    end if;
    v_outcome := 'ignored';
  elsif p_event_type = 'PAYMENT_SUCCESS' then
    select * into v_subscription from public.subscriptions s where s.tenant_id = p_tenant_id for update;
    v_had_subscription := found;
    if v_had_subscription and v_subscription.plan_version_id = v_order.plan_version_id
      and v_subscription.current_period_end > statement_timestamp() then
      v_start := v_subscription.current_period_end;
    else
      v_start := statement_timestamp();
    end if;
    v_end := case when v_order.billing_interval = 'monthly'
      then v_start + interval '1 month' else v_start + interval '1 year' end;
    insert into public.subscriptions (tenant_id, plan_version_id, status, billing_interval, trial_used,
      current_period_start, current_period_end, grace_ends_at, cancel_at_period_end, cancelled_at,
      provider, provider_customer_id, provider_subscription_id)
    values (p_tenant_id, v_order.plan_version_id, 'active', v_order.billing_interval,
      coalesce(v_subscription.trial_used, false), v_start, v_end, null, false, null,
      'cashfree', null, null)
    on conflict (tenant_id) do update set plan_version_id = excluded.plan_version_id,
      status = 'active', billing_interval = excluded.billing_interval,
      current_period_start = excluded.current_period_start, current_period_end = excluded.current_period_end,
      grace_ends_at = null, cancel_at_period_end = false, cancelled_at = null, provider = 'cashfree'
    returning * into v_subscription;
    v_sub_event := case when v_had_subscription and v_subscription.plan_version_id = v_order.plan_version_id
      then 'renewed' else 'plan_changed' end;
    insert into public.subscription_events (tenant_id, actor_id, event_type, from_status, to_status,
      plan_version_id, idempotency_key, metadata)
    values (p_tenant_id, v_order.actor_id, v_sub_event,
      case when v_had_subscription then 'active' else null end, 'active', v_order.plan_version_id,
      'cf:' || left(p_provider_event_key, 124),
      jsonb_build_object('orderId', p_order_id, 'paymentId', p_payment_id, 'amountPaise', p_amount_paise));
    update public.cashfree_order_intents set status = 'paid', payment_id = p_payment_id,
      updated_at = statement_timestamp() where id = v_order.id returning * into v_order;
  else
    if v_order.status not in ('paid','failed','expired') then
      update public.cashfree_order_intents set status = 'failed', payment_id = p_payment_id,
        updated_at = statement_timestamp() where id = v_order.id returning * into v_order;
      select * into v_subscription from public.subscriptions s where s.tenant_id = p_tenant_id for update;
      if found and v_subscription.status = 'active'
        and (v_subscription.current_period_end is null or v_subscription.current_period_end <= statement_timestamp()) then
        update public.subscriptions set status = 'grace_period',
          grace_ends_at = statement_timestamp() + interval '7 days'
          where tenant_id = p_tenant_id returning * into v_subscription;
        insert into public.subscription_events (tenant_id, actor_id, event_type, from_status, to_status,
          plan_version_id, idempotency_key, metadata)
        values (p_tenant_id, v_order.actor_id, 'grace_started', 'active', 'grace_period',
          v_subscription.plan_version_id, 'cf:' || left(p_provider_event_key, 124),
          jsonb_build_object('orderId', p_order_id, 'paymentId', p_payment_id));
      else
        insert into public.subscription_events (tenant_id, actor_id, event_type, from_status, to_status,
          plan_version_id, idempotency_key, metadata)
        values (p_tenant_id, v_order.actor_id, 'payment_failed',
          case when found then v_subscription.status else null end,
          case when found then v_subscription.status else null end,
          case when found then v_subscription.plan_version_id else v_order.plan_version_id end,
          'cf:' || left(p_provider_event_key, 124),
          jsonb_build_object('orderId', p_order_id, 'paymentId', p_payment_id));
      end if;
    else
      v_outcome := 'ignored';
    end if;
  end if;
  insert into public.cashfree_webhook_events (tenant_id, order_id, provider_event_key, event_type,
    payment_id, amount_paise, currency, payload_sha256, outcome)
  values (p_tenant_id, p_order_id, p_provider_event_key, p_event_type,
    p_payment_id, p_amount_paise, p_currency, p_payload_sha256, v_outcome);
  return jsonb_build_object('ok', true, 'duplicate', false, 'outcome', v_outcome,
    'orderStatus', v_order.status, 'subscriptionStatus',
    (select s.status from public.subscriptions s where s.tenant_id = p_tenant_id));
end;
$$;

create or replace function public.recruitos_reject_billing_history_mutation()
returns trigger language plpgsql security invoker set search_path = pg_catalog, pg_temp as $$
begin
  raise exception 'Billing history is append-only' using errcode = '55000';
end;
$$;
revoke all on function public.recruitos_reject_billing_history_mutation() from public, anon, authenticated, service_role;
drop trigger if exists subscription_events_append_only on public.subscription_events;
create trigger subscription_events_append_only before update or delete on public.subscription_events
for each row execute function public.recruitos_reject_billing_history_mutation();
drop trigger if exists cashfree_webhook_events_append_only on public.cashfree_webhook_events;
create trigger cashfree_webhook_events_append_only before update or delete on public.cashfree_webhook_events
for each row execute function public.recruitos_reject_billing_history_mutation();

revoke all on function public.recruitos_subscription_read(uuid,text) from public, anon, authenticated;
revoke all on function public.recruitos_subscription_start_trial(uuid,text,uuid,text) from public, anon, authenticated;
revoke all on function public.recruitos_subscription_cancel(uuid,text,boolean,text) from public, anon, authenticated;
revoke all on function public.recruitos_cashfree_create_order_intent(uuid,text,uuid,text,text) from public, anon, authenticated;
revoke all on function public.recruitos_cashfree_attach_provider_order(uuid,text,text,text) from public, anon, authenticated;
revoke all on function public.recruitos_cashfree_resolve_webhook_order(text) from public, anon, authenticated;
revoke all on function public.recruitos_cashfree_apply_payment_event(uuid,text,text,text,text,bigint,text,text) from public, anon, authenticated;
grant execute on function public.recruitos_subscription_read(uuid,text) to service_role;
grant execute on function public.recruitos_subscription_start_trial(uuid,text,uuid,text) to service_role;
grant execute on function public.recruitos_subscription_cancel(uuid,text,boolean,text) to service_role;
grant execute on function public.recruitos_cashfree_create_order_intent(uuid,text,uuid,text,text) to service_role;
grant execute on function public.recruitos_cashfree_attach_provider_order(uuid,text,text,text) to service_role;
grant execute on function public.recruitos_cashfree_resolve_webhook_order(text) to service_role;
grant execute on function public.recruitos_cashfree_apply_payment_event(uuid,text,text,text,text,bigint,text,text) to service_role;

comment on table public.cashfree_order_intents is 'Tenant-scoped immutable-price Cashfree sandbox order intents; amount is derived from a published plan version.';
comment on table public.cashfree_webhook_events is 'Append-only tenant-scoped Cashfree webhook idempotency/audit records; raw payload and secrets are never stored.';
 then
    raise exception 'Invalid subscription cancellation request' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtext('ai-credit-ledger:' || p_tenant_id::text));
  perform public.recruitos_assert_subscription_owner(p_tenant_id, p_actor_id);
  v_key := 'cancel:' || p_idempotency_key;
  select * into v_event from public.subscription_events e where e.tenant_id = p_tenant_id and e.idempotency_key = v_key;
  if found then
    if v_event.event_type <> 'cancelled' or v_event.actor_id <> p_actor_id then
      raise exception 'Cancellation idempotency key conflict' using errcode = '23505';
    end if;
    select * into v_subscription from public.subscriptions s where s.tenant_id = p_tenant_id;
    return jsonb_build_object('ok', true, 'duplicate', true, 'status', v_subscription.status,
      'cancelAtPeriodEnd', v_subscription.cancel_at_period_end, 'revision', v_subscription.revision);
  end if;
  select * into v_subscription from public.subscriptions s where s.tenant_id = p_tenant_id for update;
  if not found then raise exception 'Subscription is not provisioned' using errcode = 'P0002'; end if;
  if v_subscription.provider_subscription_id is not null then
    raise exception 'Provider-managed recurring cancellation is not implemented' using errcode = '0A000';
  end if;
  v_cancel_at_end := p_cancel_at_period_end and v_subscription.current_period_end > statement_timestamp();
  v_new_status := case when v_cancel_at_end then v_subscription.status else 'cancelled' end;
  update public.subscriptions set status = v_new_status, cancel_at_period_end = v_cancel_at_end,
    cancelled_at = case when v_cancel_at_end then null else statement_timestamp() end
    where tenant_id = p_tenant_id returning * into v_subscription;
  insert into public.subscription_events (tenant_id, actor_id, event_type, from_status, to_status, plan_version_id, idempotency_key, metadata)
  values (p_tenant_id, p_actor_id, 'cancelled', v_subscription.status, v_new_status,
    v_subscription.plan_version_id, v_key,
    jsonb_build_object('cancelAtPeriodEnd', v_cancel_at_end, 'currentPeriodEnd', v_subscription.current_period_end));
  return jsonb_build_object('ok', true, 'duplicate', false, 'status', v_subscription.status,
    'cancelAtPeriodEnd', v_subscription.cancel_at_period_end, 'revision', v_subscription.revision);
end;
$$;

create or replace function public.recruitos_cashfree_create_order_intent(
  p_tenant_id uuid, p_actor_id text, p_plan_version_id uuid, p_billing_interval text, p_idempotency_key text
) returns jsonb language plpgsql security invoker set search_path = pg_catalog, pg_temp as $$
declare v_plan public.plan_versions%rowtype; v_amount bigint; v_existing public.cashfree_order_intents%rowtype;
  v_order_id text; v_event_key text;
begin
  if p_tenant_id is null or p_plan_version_id is null or p_billing_interval not in ('monthly','annual')
    or p_idempotency_key is null or p_idempotency_key !~ '^[A-Za-z0-9._:-]{8,128}$' then
    raise exception 'Invalid Cashfree order intent' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtext('ai-credit-ledger:' || p_tenant_id::text));
  perform public.recruitos_assert_subscription_owner(p_tenant_id, p_actor_id);
  select * into v_existing from public.cashfree_order_intents o
    where o.tenant_id = p_tenant_id and o.idempotency_key = p_idempotency_key for update;
  if found then
    if v_existing.actor_id <> p_actor_id or v_existing.plan_version_id <> p_plan_version_id
      or v_existing.billing_interval <> p_billing_interval then
      raise exception 'Cashfree order idempotency conflict' using errcode = '23505';
    end if;
    return jsonb_build_object('ok', true, 'duplicate', true, 'orderId', v_existing.order_id,
      'amountPaise', v_existing.amount_paise, 'currency', v_existing.currency, 'status', v_existing.status);
  end if;
  select pv.* into v_plan from public.plan_versions pv join public.plans p on p.id = pv.plan_id
    where pv.id = p_plan_version_id and pv.status = 'published' and p.status = 'active' and pv.effective_at <= statement_timestamp();
  if not found then raise exception 'Published plan version is unavailable' using errcode = 'P0002'; end if;
  v_amount := case when p_billing_interval = 'monthly' then v_plan.monthly_price_paise else v_plan.annual_price_paise end;
  if v_amount is null or v_amount <= 0 or v_amount > 1000000000 then
    raise exception 'Plan price is not configured for this billing interval' using errcode = '23514';
  end if;
  v_order_id := 'rco_' || gen_random_uuid()::text;
  insert into public.cashfree_order_intents (tenant_id, actor_id, order_id, plan_version_id, billing_interval, amount_paise, idempotency_key)
  values (p_tenant_id, p_actor_id, v_order_id, p_plan_version_id, p_billing_interval, v_amount, p_idempotency_key)
  returning * into v_existing;
  return jsonb_build_object('ok', true, 'duplicate', false, 'orderId', v_existing.order_id,
    'amountPaise', v_existing.amount_paise, 'currency', v_existing.currency, 'status', v_existing.status);
end;
$$;

create or replace function public.recruitos_cashfree_attach_provider_order(
  p_tenant_id uuid, p_actor_id text, p_order_id text, p_provider_order_id text
) returns jsonb language plpgsql security invoker set search_path = pg_catalog, pg_temp as $$
declare v_order public.cashfree_order_intents%rowtype;
begin
  if p_tenant_id is null or p_order_id is null or p_provider_order_id is null
    or length(btrim(p_provider_order_id)) not between 1 and 128 then
    raise exception 'Invalid Cashfree provider order reference' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtext('ai-credit-ledger:' || p_tenant_id::text));
  perform public.recruitos_assert_subscription_owner(p_tenant_id, p_actor_id);
  select * into v_order from public.cashfree_order_intents o
    where o.tenant_id = p_tenant_id and o.order_id = p_order_id and o.actor_id = p_actor_id for update;
  if not found then raise exception 'Cashfree order intent not found' using errcode = 'P0002'; end if;
  if v_order.provider_order_id is not null and v_order.provider_order_id <> p_provider_order_id then
    raise exception 'Cashfree provider order id conflict' using errcode = '23505';
  end if;
  if v_order.status in ('paid','failed','expired') then
    raise exception 'Cashfree order is already terminal' using errcode = '23514';
  end if;
  update public.cashfree_order_intents set provider_order_id = p_provider_order_id,
    status = 'provider_created', updated_at = statement_timestamp()
    where id = v_order.id returning * into v_order;
  return jsonb_build_object('ok', true, 'orderId', v_order.order_id,
    'providerOrderId', v_order.provider_order_id, 'status', v_order.status);
end;
$$;

create or replace function public.recruitos_cashfree_resolve_webhook_order(p_order_id text)
returns jsonb language plpgsql security invoker set search_path = pg_catalog, pg_temp as $$
declare v_order public.cashfree_order_intents%rowtype;
begin
  if p_order_id is null or length(btrim(p_order_id)) not between 1 and 128 then
    raise exception 'Invalid Cashfree webhook order ID' using errcode = '22023';
  end if;
  select * into v_order from public.cashfree_order_intents o where o.order_id = p_order_id;
  if not found then return jsonb_build_object('found', false); end if;
  return jsonb_build_object('found', true, 'tenantId', v_order.tenant_id,
    'orderId', v_order.order_id, 'amountPaise', v_order.amount_paise, 'currency', v_order.currency,
    'providerOrderId', v_order.provider_order_id, 'status', v_order.status);
end;
$$;

create or replace function public.recruitos_cashfree_apply_payment_event(
  p_tenant_id uuid, p_order_id text, p_provider_event_key text, p_event_type text,
  p_payment_id text, p_amount_paise bigint, p_currency text, p_payload_sha256 text
) returns jsonb language plpgsql security invoker set search_path = pg_catalog, pg_temp as $$
declare v_order public.cashfree_order_intents%rowtype; v_existing public.cashfree_webhook_events%rowtype;
  v_subscription public.subscriptions%rowtype; v_had_subscription boolean := false;
  v_start timestamptz; v_end timestamptz; v_outcome text := 'applied'; v_sub_event text;
begin
  if p_tenant_id is null or p_order_id is null or p_provider_event_key is null
    or length(btrim(p_provider_event_key)) not between 8 and 160
    or p_event_type not in ('PAYMENT_SUCCESS','PAYMENT_FAILED','PAYMENT_USER_DROPPED')
    or p_payment_id is null or length(btrim(p_payment_id)) not between 1 and 128
    or p_amount_paise is null or p_amount_paise <= 0 or p_currency is distinct from 'INR'
    or p_payload_sha256 is null or p_payload_sha256 !~ '^[0-9a-f]{64}$' then
    raise exception 'Invalid Cashfree payment event' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtext('ai-credit-ledger:' || p_tenant_id::text));
  select * into v_order from public.cashfree_order_intents o
    where o.tenant_id = p_tenant_id and o.order_id = p_order_id for update;
  if not found then raise exception 'Cashfree order not found for tenant' using errcode = 'P0002'; end if;
  select * into v_existing from public.cashfree_webhook_events e
    where e.tenant_id = p_tenant_id and e.provider_event_key = p_provider_event_key;
  if found then
    if v_existing.order_id <> p_order_id or v_existing.event_type <> p_event_type
      or v_existing.payment_id <> p_payment_id or v_existing.amount_paise <> p_amount_paise
      or v_existing.payload_sha256 <> p_payload_sha256 then
      raise exception 'Cashfree webhook idempotency conflict' using errcode = '23505';
    end if;
    return jsonb_build_object('ok', true, 'duplicate', true, 'outcome', v_existing.outcome, 'orderStatus', v_order.status);
  end if;
  if p_amount_paise <> v_order.amount_paise or p_currency <> v_order.currency then
    raise exception 'Cashfree payment amount/currency mismatch' using errcode = '23514';
  end if;
  if v_order.status = 'paid' then
    if v_order.payment_id is distinct from p_payment_id then
      raise exception 'Paid Cashfree order has a different payment reference' using errcode = '23505';
    end if;
    v_outcome := 'ignored';
  elsif p_event_type = 'PAYMENT_SUCCESS' then
    select * into v_subscription from public.subscriptions s where s.tenant_id = p_tenant_id for update;
    v_had_subscription := found;
    if v_had_subscription and v_subscription.plan_version_id = v_order.plan_version_id
      and v_subscription.current_period_end > statement_timestamp() then
      v_start := v_subscription.current_period_end;
    else
      v_start := statement_timestamp();
    end if;
    v_end := case when v_order.billing_interval = 'monthly'
      then v_start + interval '1 month' else v_start + interval '1 year' end;
    insert into public.subscriptions (tenant_id, plan_version_id, status, billing_interval, trial_used,
      current_period_start, current_period_end, grace_ends_at, cancel_at_period_end, cancelled_at,
      provider, provider_customer_id, provider_subscription_id)
    values (p_tenant_id, v_order.plan_version_id, 'active', v_order.billing_interval,
      coalesce(v_subscription.trial_used, false), v_start, v_end, null, false, null,
      'cashfree', null, null)
    on conflict (tenant_id) do update set plan_version_id = excluded.plan_version_id,
      status = 'active', billing_interval = excluded.billing_interval,
      current_period_start = excluded.current_period_start, current_period_end = excluded.current_period_end,
      grace_ends_at = null, cancel_at_period_end = false, cancelled_at = null, provider = 'cashfree'
    returning * into v_subscription;
    v_sub_event := case when v_had_subscription and v_subscription.plan_version_id = v_order.plan_version_id
      then 'renewed' else 'plan_changed' end;
    insert into public.subscription_events (tenant_id, actor_id, event_type, from_status, to_status,
      plan_version_id, idempotency_key, metadata)
    values (p_tenant_id, v_order.actor_id, v_sub_event,
      case when v_had_subscription then 'active' else null end, 'active', v_order.plan_version_id,
      'cf:' || left(p_provider_event_key, 124),
      jsonb_build_object('orderId', p_order_id, 'paymentId', p_payment_id, 'amountPaise', p_amount_paise));
    update public.cashfree_order_intents set status = 'paid', payment_id = p_payment_id,
      updated_at = statement_timestamp() where id = v_order.id returning * into v_order;
  else
    if v_order.status not in ('paid','failed','expired') then
      update public.cashfree_order_intents set status = 'failed', payment_id = p_payment_id,
        updated_at = statement_timestamp() where id = v_order.id returning * into v_order;
      select * into v_subscription from public.subscriptions s where s.tenant_id = p_tenant_id for update;
      if found and v_subscription.status = 'active'
        and (v_subscription.current_period_end is null or v_subscription.current_period_end <= statement_timestamp()) then
        update public.subscriptions set status = 'grace_period',
          grace_ends_at = statement_timestamp() + interval '7 days'
          where tenant_id = p_tenant_id returning * into v_subscription;
        insert into public.subscription_events (tenant_id, actor_id, event_type, from_status, to_status,
          plan_version_id, idempotency_key, metadata)
        values (p_tenant_id, v_order.actor_id, 'grace_started', 'active', 'grace_period',
          v_subscription.plan_version_id, 'cf:' || left(p_provider_event_key, 124),
          jsonb_build_object('orderId', p_order_id, 'paymentId', p_payment_id));
      else
        insert into public.subscription_events (tenant_id, actor_id, event_type, from_status, to_status,
          plan_version_id, idempotency_key, metadata)
        values (p_tenant_id, v_order.actor_id, 'payment_failed',
          case when found then v_subscription.status else null end,
          case when found then v_subscription.status else null end,
          case when found then v_subscription.plan_version_id else v_order.plan_version_id end,
          'cf:' || left(p_provider_event_key, 124),
          jsonb_build_object('orderId', p_order_id, 'paymentId', p_payment_id));
      end if;
    else
      v_outcome := 'ignored';
    end if;
  end if;
  insert into public.cashfree_webhook_events (tenant_id, order_id, provider_event_key, event_type,
    payment_id, amount_paise, currency, payload_sha256, outcome)
  values (p_tenant_id, p_order_id, p_provider_event_key, p_event_type,
    p_payment_id, p_amount_paise, p_currency, p_payload_sha256, v_outcome);
  return jsonb_build_object('ok', true, 'duplicate', false, 'outcome', v_outcome,
    'orderStatus', v_order.status, 'subscriptionStatus',
    (select s.status from public.subscriptions s where s.tenant_id = p_tenant_id));
end;
$$;

create or replace function public.recruitos_reject_billing_history_mutation()
returns trigger language plpgsql security invoker set search_path = pg_catalog, pg_temp as $$
begin
  raise exception 'Billing history is append-only' using errcode = '55000';
end;
$$;
revoke all on function public.recruitos_reject_billing_history_mutation() from public, anon, authenticated, service_role;
drop trigger if exists subscription_events_append_only on public.subscription_events;
create trigger subscription_events_append_only before update or delete on public.subscription_events
for each row execute function public.recruitos_reject_billing_history_mutation();
drop trigger if exists cashfree_webhook_events_append_only on public.cashfree_webhook_events;
create trigger cashfree_webhook_events_append_only before update or delete on public.cashfree_webhook_events
for each row execute function public.recruitos_reject_billing_history_mutation();

revoke all on function public.recruitos_subscription_read(uuid,text) from public, anon, authenticated;
revoke all on function public.recruitos_subscription_start_trial(uuid,text,uuid,text) from public, anon, authenticated;
revoke all on function public.recruitos_subscription_cancel(uuid,text,boolean,text) from public, anon, authenticated;
revoke all on function public.recruitos_cashfree_create_order_intent(uuid,text,uuid,text,text) from public, anon, authenticated;
revoke all on function public.recruitos_cashfree_attach_provider_order(uuid,text,text,text) from public, anon, authenticated;
revoke all on function public.recruitos_cashfree_resolve_webhook_order(text) from public, anon, authenticated;
revoke all on function public.recruitos_cashfree_apply_payment_event(uuid,text,text,text,text,bigint,text,text) from public, anon, authenticated;
grant execute on function public.recruitos_subscription_read(uuid,text) to service_role;
grant execute on function public.recruitos_subscription_start_trial(uuid,text,uuid,text) to service_role;
grant execute on function public.recruitos_subscription_cancel(uuid,text,boolean,text) to service_role;
grant execute on function public.recruitos_cashfree_create_order_intent(uuid,text,uuid,text,text) to service_role;
grant execute on function public.recruitos_cashfree_attach_provider_order(uuid,text,text,text) to service_role;
grant execute on function public.recruitos_cashfree_resolve_webhook_order(text) to service_role;
grant execute on function public.recruitos_cashfree_apply_payment_event(uuid,text,text,text,text,bigint,text,text) to service_role;

comment on table public.cashfree_order_intents is 'Tenant-scoped immutable-price Cashfree sandbox order intents; amount is derived from a published plan version.';
comment on table public.cashfree_webhook_events is 'Append-only tenant-scoped Cashfree webhook idempotency/audit records; raw payload and secrets are never stored.';
 then
    raise exception 'Invalid trial request' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtext('ai-credit-ledger:' || p_tenant_id::text));
  perform public.recruitos_assert_subscription_owner(p_tenant_id, p_actor_id);
  select * into v_event from public.subscription_events e
    where e.tenant_id = p_tenant_id and e.idempotency_key = 'trial:' || p_idempotency_key;
  if found then
    if v_event.event_type <> 'trial_started' or v_event.actor_id <> p_actor_id
      or v_event.plan_version_id <> p_plan_version_id then
      raise exception 'Trial idempotency key conflict' using errcode = '23505';
    end if;
    select * into v_subscription from public.subscriptions s where s.tenant_id = p_tenant_id;
    return jsonb_build_object('ok', true, 'duplicate', true, 'status', v_subscription.status,
      'trialEndsAt', v_subscription.trial_ends_at, 'revision', v_subscription.revision);
  end if;
  select pv.* into v_plan from public.plan_versions pv join public.plans p on p.id = pv.plan_id
    where pv.id = p_plan_version_id and pv.status = 'published' and p.status = 'active'
      and pv.effective_at <= v_start and pv.trial_days between 1 and 30;
  if not found then raise exception 'Published trial plan is unavailable' using errcode = 'P0002'; end if;
  v_end := v_start + make_interval(days => v_plan.trial_days);
  select * into v_subscription from public.subscriptions s where s.tenant_id = p_tenant_id for update;
  v_existing := found;
  if v_existing and (v_subscription.trial_used or v_subscription.status not in ('free','cancelled','expired')) then
    raise exception 'Trial is already used or subscription is not eligible' using errcode = '23514';
  end if;
  if v_existing then
    update public.subscriptions set plan_version_id = p_plan_version_id, status = 'trialing',
      billing_interval = null, trial_used = true, trial_started_at = v_start, trial_ends_at = v_end,
      current_period_start = null, current_period_end = null, grace_ends_at = null,
      cancel_at_period_end = false, cancelled_at = null, provider = null,
      provider_customer_id = null, provider_subscription_id = null
    where tenant_id = p_tenant_id returning * into v_subscription;
  else
    insert into public.subscriptions (tenant_id, plan_version_id, status, trial_used, trial_started_at, trial_ends_at)
    values (p_tenant_id, p_plan_version_id, 'trialing', true, v_start, v_end)
    returning * into v_subscription;
  end if;
  insert into public.subscription_events (tenant_id, actor_id, event_type, from_status, to_status, plan_version_id, idempotency_key, metadata)
  values (p_tenant_id, p_actor_id, 'trial_started', case when v_existing then 'free' else null end,
    'trialing', p_plan_version_id, 'trial:' || p_idempotency_key,
    jsonb_build_object('trialDays', v_plan.trial_days, 'subscriptionRevision', v_subscription.revision));
  return jsonb_build_object('ok', true, 'duplicate', false, 'status', v_subscription.status,
    'trialEndsAt', v_subscription.trial_ends_at, 'revision', v_subscription.revision);
end;
$$;

create or replace function public.recruitos_subscription_cancel(
  p_tenant_id uuid, p_actor_id text, p_cancel_at_period_end boolean, p_idempotency_key text
) returns jsonb language plpgsql security invoker set search_path = pg_catalog, pg_temp as $$
declare v_subscription public.subscriptions%rowtype; v_event public.subscription_events%rowtype;
  v_new_status text; v_cancel_at_end boolean; v_key text;
begin
  if p_tenant_id is null or p_cancel_at_period_end is null or p_idempotency_key is null
    or p_idempotency_key !~ '^[A-Za-z0-9._:-]{8,128}$' then
    raise exception 'Invalid subscription cancellation request' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtext('ai-credit-ledger:' || p_tenant_id::text));
  perform public.recruitos_assert_subscription_owner(p_tenant_id, p_actor_id);
  v_key := 'cancel:' || p_idempotency_key;
  select * into v_event from public.subscription_events e where e.tenant_id = p_tenant_id and e.idempotency_key = v_key;
  if found then
    if v_event.event_type <> 'cancelled' or v_event.actor_id <> p_actor_id then
      raise exception 'Cancellation idempotency key conflict' using errcode = '23505';
    end if;
    select * into v_subscription from public.subscriptions s where s.tenant_id = p_tenant_id;
    return jsonb_build_object('ok', true, 'duplicate', true, 'status', v_subscription.status,
      'cancelAtPeriodEnd', v_subscription.cancel_at_period_end, 'revision', v_subscription.revision);
  end if;
  select * into v_subscription from public.subscriptions s where s.tenant_id = p_tenant_id for update;
  if not found then raise exception 'Subscription is not provisioned' using errcode = 'P0002'; end if;
  if v_subscription.provider_subscription_id is not null then
    raise exception 'Provider-managed recurring cancellation is not implemented' using errcode = '0A000';
  end if;
  v_cancel_at_end := p_cancel_at_period_end and v_subscription.current_period_end > statement_timestamp();
  v_new_status := case when v_cancel_at_end then v_subscription.status else 'cancelled' end;
  update public.subscriptions set status = v_new_status, cancel_at_period_end = v_cancel_at_end,
    cancelled_at = case when v_cancel_at_end then null else statement_timestamp() end
    where tenant_id = p_tenant_id returning * into v_subscription;
  insert into public.subscription_events (tenant_id, actor_id, event_type, from_status, to_status, plan_version_id, idempotency_key, metadata)
  values (p_tenant_id, p_actor_id, 'cancelled', v_subscription.status, v_new_status,
    v_subscription.plan_version_id, v_key,
    jsonb_build_object('cancelAtPeriodEnd', v_cancel_at_end, 'currentPeriodEnd', v_subscription.current_period_end));
  return jsonb_build_object('ok', true, 'duplicate', false, 'status', v_subscription.status,
    'cancelAtPeriodEnd', v_subscription.cancel_at_period_end, 'revision', v_subscription.revision);
end;
$$;

create or replace function public.recruitos_cashfree_create_order_intent(
  p_tenant_id uuid, p_actor_id text, p_plan_version_id uuid, p_billing_interval text, p_idempotency_key text
) returns jsonb language plpgsql security invoker set search_path = pg_catalog, pg_temp as $$
declare v_plan public.plan_versions%rowtype; v_amount bigint; v_existing public.cashfree_order_intents%rowtype;
  v_order_id text; v_event_key text;
begin
  if p_tenant_id is null or p_plan_version_id is null or p_billing_interval not in ('monthly','annual')
    or p_idempotency_key is null or p_idempotency_key !~ '^[A-Za-z0-9._:-]{8,128}$' then
    raise exception 'Invalid Cashfree order intent' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtext('ai-credit-ledger:' || p_tenant_id::text));
  perform public.recruitos_assert_subscription_owner(p_tenant_id, p_actor_id);
  select * into v_existing from public.cashfree_order_intents o
    where o.tenant_id = p_tenant_id and o.idempotency_key = p_idempotency_key for update;
  if found then
    if v_existing.actor_id <> p_actor_id or v_existing.plan_version_id <> p_plan_version_id
      or v_existing.billing_interval <> p_billing_interval then
      raise exception 'Cashfree order idempotency conflict' using errcode = '23505';
    end if;
    return jsonb_build_object('ok', true, 'duplicate', true, 'orderId', v_existing.order_id,
      'amountPaise', v_existing.amount_paise, 'currency', v_existing.currency, 'status', v_existing.status);
  end if;
  select pv.* into v_plan from public.plan_versions pv join public.plans p on p.id = pv.plan_id
    where pv.id = p_plan_version_id and pv.status = 'published' and p.status = 'active' and pv.effective_at <= statement_timestamp();
  if not found then raise exception 'Published plan version is unavailable' using errcode = 'P0002'; end if;
  v_amount := case when p_billing_interval = 'monthly' then v_plan.monthly_price_paise else v_plan.annual_price_paise end;
  if v_amount is null or v_amount <= 0 or v_amount > 1000000000 then
    raise exception 'Plan price is not configured for this billing interval' using errcode = '23514';
  end if;
  v_order_id := 'rco_' || gen_random_uuid()::text;
  insert into public.cashfree_order_intents (tenant_id, actor_id, order_id, plan_version_id, billing_interval, amount_paise, idempotency_key)
  values (p_tenant_id, p_actor_id, v_order_id, p_plan_version_id, p_billing_interval, v_amount, p_idempotency_key)
  returning * into v_existing;
  return jsonb_build_object('ok', true, 'duplicate', false, 'orderId', v_existing.order_id,
    'amountPaise', v_existing.amount_paise, 'currency', v_existing.currency, 'status', v_existing.status);
end;
$$;

create or replace function public.recruitos_cashfree_attach_provider_order(
  p_tenant_id uuid, p_actor_id text, p_order_id text, p_provider_order_id text
) returns jsonb language plpgsql security invoker set search_path = pg_catalog, pg_temp as $$
declare v_order public.cashfree_order_intents%rowtype;
begin
  if p_tenant_id is null or p_order_id is null or p_provider_order_id is null
    or length(btrim(p_provider_order_id)) not between 1 and 128 then
    raise exception 'Invalid Cashfree provider order reference' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtext('ai-credit-ledger:' || p_tenant_id::text));
  perform public.recruitos_assert_subscription_owner(p_tenant_id, p_actor_id);
  select * into v_order from public.cashfree_order_intents o
    where o.tenant_id = p_tenant_id and o.order_id = p_order_id and o.actor_id = p_actor_id for update;
  if not found then raise exception 'Cashfree order intent not found' using errcode = 'P0002'; end if;
  if v_order.provider_order_id is not null and v_order.provider_order_id <> p_provider_order_id then
    raise exception 'Cashfree provider order id conflict' using errcode = '23505';
  end if;
  if v_order.status in ('paid','failed','expired') then
    raise exception 'Cashfree order is already terminal' using errcode = '23514';
  end if;
  update public.cashfree_order_intents set provider_order_id = p_provider_order_id,
    status = 'provider_created', updated_at = statement_timestamp()
    where id = v_order.id returning * into v_order;
  return jsonb_build_object('ok', true, 'orderId', v_order.order_id,
    'providerOrderId', v_order.provider_order_id, 'status', v_order.status);
end;
$$;

create or replace function public.recruitos_cashfree_resolve_webhook_order(p_order_id text)
returns jsonb language plpgsql security invoker set search_path = pg_catalog, pg_temp as $$
declare v_order public.cashfree_order_intents%rowtype;
begin
  if p_order_id is null or length(btrim(p_order_id)) not between 1 and 128 then
    raise exception 'Invalid Cashfree webhook order ID' using errcode = '22023';
  end if;
  select * into v_order from public.cashfree_order_intents o where o.order_id = p_order_id;
  if not found then return jsonb_build_object('found', false); end if;
  return jsonb_build_object('found', true, 'tenantId', v_order.tenant_id,
    'orderId', v_order.order_id, 'amountPaise', v_order.amount_paise, 'currency', v_order.currency,
    'providerOrderId', v_order.provider_order_id, 'status', v_order.status);
end;
$$;

create or replace function public.recruitos_cashfree_apply_payment_event(
  p_tenant_id uuid, p_order_id text, p_provider_event_key text, p_event_type text,
  p_payment_id text, p_amount_paise bigint, p_currency text, p_payload_sha256 text
) returns jsonb language plpgsql security invoker set search_path = pg_catalog, pg_temp as $$
declare v_order public.cashfree_order_intents%rowtype; v_existing public.cashfree_webhook_events%rowtype;
  v_subscription public.subscriptions%rowtype; v_had_subscription boolean := false;
  v_start timestamptz; v_end timestamptz; v_outcome text := 'applied'; v_sub_event text;
begin
  if p_tenant_id is null or p_order_id is null or p_provider_event_key is null
    or length(btrim(p_provider_event_key)) not between 8 and 160
    or p_event_type not in ('PAYMENT_SUCCESS','PAYMENT_FAILED','PAYMENT_USER_DROPPED')
    or p_payment_id is null or length(btrim(p_payment_id)) not between 1 and 128
    or p_amount_paise is null or p_amount_paise <= 0 or p_currency is distinct from 'INR'
    or p_payload_sha256 is null or p_payload_sha256 !~ '^[0-9a-f]{64}$' then
    raise exception 'Invalid Cashfree payment event' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtext('ai-credit-ledger:' || p_tenant_id::text));
  select * into v_order from public.cashfree_order_intents o
    where o.tenant_id = p_tenant_id and o.order_id = p_order_id for update;
  if not found then raise exception 'Cashfree order not found for tenant' using errcode = 'P0002'; end if;
  select * into v_existing from public.cashfree_webhook_events e
    where e.tenant_id = p_tenant_id and e.provider_event_key = p_provider_event_key;
  if found then
    if v_existing.order_id <> p_order_id or v_existing.event_type <> p_event_type
      or v_existing.payment_id <> p_payment_id or v_existing.amount_paise <> p_amount_paise
      or v_existing.payload_sha256 <> p_payload_sha256 then
      raise exception 'Cashfree webhook idempotency conflict' using errcode = '23505';
    end if;
    return jsonb_build_object('ok', true, 'duplicate', true, 'outcome', v_existing.outcome, 'orderStatus', v_order.status);
  end if;
  if p_amount_paise <> v_order.amount_paise or p_currency <> v_order.currency then
    raise exception 'Cashfree payment amount/currency mismatch' using errcode = '23514';
  end if;
  if v_order.status = 'paid' then
    if v_order.payment_id is distinct from p_payment_id then
      raise exception 'Paid Cashfree order has a different payment reference' using errcode = '23505';
    end if;
    v_outcome := 'ignored';
  elsif p_event_type = 'PAYMENT_SUCCESS' then
    select * into v_subscription from public.subscriptions s where s.tenant_id = p_tenant_id for update;
    v_had_subscription := found;
    if v_had_subscription and v_subscription.plan_version_id = v_order.plan_version_id
      and v_subscription.current_period_end > statement_timestamp() then
      v_start := v_subscription.current_period_end;
    else
      v_start := statement_timestamp();
    end if;
    v_end := case when v_order.billing_interval = 'monthly'
      then v_start + interval '1 month' else v_start + interval '1 year' end;
    insert into public.subscriptions (tenant_id, plan_version_id, status, billing_interval, trial_used,
      current_period_start, current_period_end, grace_ends_at, cancel_at_period_end, cancelled_at,
      provider, provider_customer_id, provider_subscription_id)
    values (p_tenant_id, v_order.plan_version_id, 'active', v_order.billing_interval,
      coalesce(v_subscription.trial_used, false), v_start, v_end, null, false, null,
      'cashfree', null, null)
    on conflict (tenant_id) do update set plan_version_id = excluded.plan_version_id,
      status = 'active', billing_interval = excluded.billing_interval,
      current_period_start = excluded.current_period_start, current_period_end = excluded.current_period_end,
      grace_ends_at = null, cancel_at_period_end = false, cancelled_at = null, provider = 'cashfree'
    returning * into v_subscription;
    v_sub_event := case when v_had_subscription and v_subscription.plan_version_id = v_order.plan_version_id
      then 'renewed' else 'plan_changed' end;
    insert into public.subscription_events (tenant_id, actor_id, event_type, from_status, to_status,
      plan_version_id, idempotency_key, metadata)
    values (p_tenant_id, v_order.actor_id, v_sub_event,
      case when v_had_subscription then 'active' else null end, 'active', v_order.plan_version_id,
      'cf:' || left(p_provider_event_key, 124),
      jsonb_build_object('orderId', p_order_id, 'paymentId', p_payment_id, 'amountPaise', p_amount_paise));
    update public.cashfree_order_intents set status = 'paid', payment_id = p_payment_id,
      updated_at = statement_timestamp() where id = v_order.id returning * into v_order;
  else
    if v_order.status not in ('paid','failed','expired') then
      update public.cashfree_order_intents set status = 'failed', payment_id = p_payment_id,
        updated_at = statement_timestamp() where id = v_order.id returning * into v_order;
      select * into v_subscription from public.subscriptions s where s.tenant_id = p_tenant_id for update;
      if found and v_subscription.status = 'active'
        and (v_subscription.current_period_end is null or v_subscription.current_period_end <= statement_timestamp()) then
        update public.subscriptions set status = 'grace_period',
          grace_ends_at = statement_timestamp() + interval '7 days'
          where tenant_id = p_tenant_id returning * into v_subscription;
        insert into public.subscription_events (tenant_id, actor_id, event_type, from_status, to_status,
          plan_version_id, idempotency_key, metadata)
        values (p_tenant_id, v_order.actor_id, 'grace_started', 'active', 'grace_period',
          v_subscription.plan_version_id, 'cf:' || left(p_provider_event_key, 124),
          jsonb_build_object('orderId', p_order_id, 'paymentId', p_payment_id));
      else
        insert into public.subscription_events (tenant_id, actor_id, event_type, from_status, to_status,
          plan_version_id, idempotency_key, metadata)
        values (p_tenant_id, v_order.actor_id, 'payment_failed',
          case when found then v_subscription.status else null end,
          case when found then v_subscription.status else null end,
          case when found then v_subscription.plan_version_id else v_order.plan_version_id end,
          'cf:' || left(p_provider_event_key, 124),
          jsonb_build_object('orderId', p_order_id, 'paymentId', p_payment_id));
      end if;
    else
      v_outcome := 'ignored';
    end if;
  end if;
  insert into public.cashfree_webhook_events (tenant_id, order_id, provider_event_key, event_type,
    payment_id, amount_paise, currency, payload_sha256, outcome)
  values (p_tenant_id, p_order_id, p_provider_event_key, p_event_type,
    p_payment_id, p_amount_paise, p_currency, p_payload_sha256, v_outcome);
  return jsonb_build_object('ok', true, 'duplicate', false, 'outcome', v_outcome,
    'orderStatus', v_order.status, 'subscriptionStatus',
    (select s.status from public.subscriptions s where s.tenant_id = p_tenant_id));
end;
$$;

create or replace function public.recruitos_reject_billing_history_mutation()
returns trigger language plpgsql security invoker set search_path = pg_catalog, pg_temp as $$
begin
  raise exception 'Billing history is append-only' using errcode = '55000';
end;
$$;
revoke all on function public.recruitos_reject_billing_history_mutation() from public, anon, authenticated, service_role;
drop trigger if exists subscription_events_append_only on public.subscription_events;
create trigger subscription_events_append_only before update or delete on public.subscription_events
for each row execute function public.recruitos_reject_billing_history_mutation();
drop trigger if exists cashfree_webhook_events_append_only on public.cashfree_webhook_events;
create trigger cashfree_webhook_events_append_only before update or delete on public.cashfree_webhook_events
for each row execute function public.recruitos_reject_billing_history_mutation();

revoke all on function public.recruitos_subscription_read(uuid,text) from public, anon, authenticated;
revoke all on function public.recruitos_subscription_start_trial(uuid,text,uuid,text) from public, anon, authenticated;
revoke all on function public.recruitos_subscription_cancel(uuid,text,boolean,text) from public, anon, authenticated;
revoke all on function public.recruitos_cashfree_create_order_intent(uuid,text,uuid,text,text) from public, anon, authenticated;
revoke all on function public.recruitos_cashfree_attach_provider_order(uuid,text,text,text) from public, anon, authenticated;
revoke all on function public.recruitos_cashfree_resolve_webhook_order(text) from public, anon, authenticated;
revoke all on function public.recruitos_cashfree_apply_payment_event(uuid,text,text,text,text,bigint,text,text) from public, anon, authenticated;
grant execute on function public.recruitos_subscription_read(uuid,text) to service_role;
grant execute on function public.recruitos_subscription_start_trial(uuid,text,uuid,text) to service_role;
grant execute on function public.recruitos_subscription_cancel(uuid,text,boolean,text) to service_role;
grant execute on function public.recruitos_cashfree_create_order_intent(uuid,text,uuid,text,text) to service_role;
grant execute on function public.recruitos_cashfree_attach_provider_order(uuid,text,text,text) to service_role;
grant execute on function public.recruitos_cashfree_resolve_webhook_order(text) to service_role;
grant execute on function public.recruitos_cashfree_apply_payment_event(uuid,text,text,text,text,bigint,text,text) to service_role;

comment on table public.cashfree_order_intents is 'Tenant-scoped immutable-price Cashfree sandbox order intents; amount is derived from a published plan version.';
comment on table public.cashfree_webhook_events is 'Append-only tenant-scoped Cashfree webhook idempotency/audit records; raw payload and secrets are never stored.';
 then
    raise exception 'Invalid free-plan transition' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtext('ai-credit-ledger:' || p_tenant_id::text));
  perform public.recruitos_assert_subscription_owner(p_tenant_id, p_actor_id);
  v_key := 'free:' || p_idempotency_key;
  select * into v_event from public.subscription_events e where e.tenant_id = p_tenant_id and e.idempotency_key = v_key;
  if found then
    if v_event.event_type <> 'downgraded' or v_event.actor_id <> p_actor_id or v_event.plan_version_id <> p_free_plan_version_id then
      raise exception 'Free-plan idempotency conflict' using errcode = '23505';
    end if;
    select * into v_subscription from public.subscriptions s where s.tenant_id = p_tenant_id;
    return jsonb_build_object('ok', true, 'duplicate', true, 'status', v_subscription.status, 'revision', v_subscription.revision);
  end if;
  select pv.* into v_plan from public.plan_versions pv join public.plans p on p.id = pv.plan_id
    where pv.id = p_free_plan_version_id and pv.status = 'published' and p.status = 'active'
      and pv.effective_at <= statement_timestamp()
      and coalesce(pv.monthly_price_paise,0) = 0 and coalesce(pv.annual_price_paise,0) = 0;
  if not found then raise exception 'Published zero-price Free plan version is unavailable' using errcode = 'P0002'; end if;
  select * into v_subscription from public.subscriptions s where s.tenant_id = p_tenant_id for update;
  v_existing := found;
  if v_existing then
    v_old_status := v_subscription.status;
    if v_subscription.status in ('past_due','grace_period')
      and v_subscription.grace_ends_at > statement_timestamp() then
      raise exception 'Grace period has not ended; downgrade is not yet eligible' using errcode = '23514';
    end if;
    if v_subscription.status = 'active'
      and v_subscription.current_period_end > statement_timestamp()
      and not v_subscription.cancel_at_period_end then
      raise exception 'Paid subscription period is still active' using errcode = '23514';
    end if;
    if v_subscription.status = 'active'
      and v_subscription.current_period_end > statement_timestamp()
      and v_subscription.cancel_at_period_end then
      raise exception 'Scheduled cancellation has not reached its period end' using errcode = '23514';
    end if;
    update public.subscriptions set plan_version_id = p_free_plan_version_id, status = 'free',
      billing_interval = null, trial_started_at = null, trial_ends_at = null,
      current_period_start = null, current_period_end = null, grace_ends_at = null,
      cancel_at_period_end = false, cancelled_at = null, provider = null,
      provider_customer_id = null, provider_subscription_id = null
      where tenant_id = p_tenant_id returning * into v_subscription;
  else
    v_old_status := null;
    insert into public.subscriptions (tenant_id, plan_version_id, status)
      values (p_tenant_id, p_free_plan_version_id, 'free') returning * into v_subscription;
  end if;
  insert into public.subscription_events (tenant_id, actor_id, event_type, from_status, to_status,
    plan_version_id, idempotency_key, metadata)
  values (p_tenant_id, p_actor_id, 'downgraded', v_old_status, 'free',
    p_free_plan_version_id, v_key,
    jsonb_build_object('subscriptionRevision', v_subscription.revision, 'source', 'owner_request'));
  return jsonb_build_object('ok', true, 'duplicate', false, 'status', v_subscription.status, 'revision', v_subscription.revision);
end;
$;

create or replace function public.recruitos_subscription_reconcile_expiry(p_tenant_id uuid)
returns jsonb language plpgsql security invoker set search_path = pg_catalog, pg_temp as $
declare v_subscription public.subscriptions%rowtype; v_old_status text; v_event_type text; v_reason text; v_new_status text;
  v_key text;
begin
  if p_tenant_id is null then raise exception 'Tenant ID is required' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtext('ai-credit-ledger:' || p_tenant_id::text));
  select * into v_subscription from public.subscriptions s where s.tenant_id = p_tenant_id for update;
  if not found then return jsonb_build_object('ok', true, 'changed', false, 'reason', 'SUBSCRIPTION_NOT_PROVISIONED'); end if;
  v_old_status := v_subscription.status;
  if v_old_status = 'trialing' and v_subscription.trial_ends_at <= statement_timestamp() then
    v_event_type := 'trial_expired'; v_reason := 'trial_period_elapsed'; v_new_status := 'expired';
  elsif v_old_status in ('past_due','grace_period') and v_subscription.grace_ends_at <= statement_timestamp() then
    v_event_type := 'downgraded'; v_reason := 'payment_grace_elapsed'; v_new_status := 'expired';
  elsif v_subscription.cancel_at_period_end and v_subscription.current_period_end <= statement_timestamp() then
    v_event_type := 'cancelled'; v_reason := 'paid_period_elapsed'; v_new_status := 'cancelled';
  else
    return jsonb_build_object('ok', true, 'changed', false, 'status', v_old_status, 'revision', v_subscription.revision);
  end if;
  update public.subscriptions set status = v_new_status, cancel_at_period_end = false,
    cancelled_at = case when v_new_status = 'cancelled' then statement_timestamp() else cancelled_at end
    where tenant_id = p_tenant_id returning * into v_subscription;
  v_key := 'system-expiry:' || v_subscription.revision::text;
  insert into public.subscription_events (tenant_id, actor_id, event_type, from_status, to_status,
    plan_version_id, idempotency_key, metadata)
  values (p_tenant_id, null, v_event_type, v_old_status, v_new_status,
    v_subscription.plan_version_id, v_key, jsonb_build_object('reason', v_reason));
  return jsonb_build_object('ok', true, 'changed', true, 'status', v_new_status, 'revision', v_subscription.revision);
end;
$;

create or replace function public.recruitos_reject_billing_history_mutation()
returns trigger language plpgsql security invoker set search_path = pg_catalog, pg_temp as $$
begin
  raise exception 'Billing history is append-only' using errcode = '55000';
end;
$$;
revoke all on function public.recruitos_reject_billing_history_mutation() from public, anon, authenticated, service_role;
drop trigger if exists subscription_events_append_only on public.subscription_events;
create trigger subscription_events_append_only before update or delete on public.subscription_events
for each row execute function public.recruitos_reject_billing_history_mutation();
drop trigger if exists cashfree_webhook_events_append_only on public.cashfree_webhook_events;
create trigger cashfree_webhook_events_append_only before update or delete on public.cashfree_webhook_events
for each row execute function public.recruitos_reject_billing_history_mutation();

revoke all on function public.recruitos_subscription_read(uuid,text) from public, anon, authenticated;
revoke all on function public.recruitos_subscription_start_trial(uuid,text,uuid,text) from public, anon, authenticated;
revoke all on function public.recruitos_subscription_cancel(uuid,text,boolean,text) from public, anon, authenticated;
revoke all on function public.recruitos_cashfree_create_order_intent(uuid,text,uuid,text,text) from public, anon, authenticated;
revoke all on function public.recruitos_cashfree_attach_provider_order(uuid,text,text,text) from public, anon, authenticated;
revoke all on function public.recruitos_cashfree_resolve_webhook_order(text) from public, anon, authenticated;
revoke all on function public.recruitos_cashfree_apply_payment_event(uuid,text,text,text,text,bigint,text,text) from public, anon, authenticated;
grant execute on function public.recruitos_subscription_read(uuid,text) to service_role;
grant execute on function public.recruitos_subscription_start_trial(uuid,text,uuid,text) to service_role;
grant execute on function public.recruitos_subscription_cancel(uuid,text,boolean,text) to service_role;
grant execute on function public.recruitos_cashfree_create_order_intent(uuid,text,uuid,text,text) to service_role;
grant execute on function public.recruitos_cashfree_attach_provider_order(uuid,text,text,text) to service_role;
grant execute on function public.recruitos_cashfree_resolve_webhook_order(text) to service_role;
grant execute on function public.recruitos_cashfree_apply_payment_event(uuid,text,text,text,text,bigint,text,text) to service_role;

comment on table public.cashfree_order_intents is 'Tenant-scoped immutable-price Cashfree sandbox order intents; amount is derived from a published plan version.';
comment on table public.cashfree_webhook_events is 'Append-only tenant-scoped Cashfree webhook idempotency/audit records; raw payload and secrets are never stored.';
 then
    raise exception 'Invalid trial request' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtext('ai-credit-ledger:' || p_tenant_id::text));
  perform public.recruitos_assert_subscription_owner(p_tenant_id, p_actor_id);
  select * into v_event from public.subscription_events e
    where e.tenant_id = p_tenant_id and e.idempotency_key = 'trial:' || p_idempotency_key;
  if found then
    if v_event.event_type <> 'trial_started' or v_event.actor_id <> p_actor_id
      or v_event.plan_version_id <> p_plan_version_id then
      raise exception 'Trial idempotency key conflict' using errcode = '23505';
    end if;
    select * into v_subscription from public.subscriptions s where s.tenant_id = p_tenant_id;
    return jsonb_build_object('ok', true, 'duplicate', true, 'status', v_subscription.status,
      'trialEndsAt', v_subscription.trial_ends_at, 'revision', v_subscription.revision);
  end if;
  select pv.* into v_plan from public.plan_versions pv join public.plans p on p.id = pv.plan_id
    where pv.id = p_plan_version_id and pv.status = 'published' and p.status = 'active'
      and pv.effective_at <= v_start and pv.trial_days between 1 and 30;
  if not found then raise exception 'Published trial plan is unavailable' using errcode = 'P0002'; end if;
  v_end := v_start + make_interval(days => v_plan.trial_days);
  select * into v_subscription from public.subscriptions s where s.tenant_id = p_tenant_id for update;
  v_existing := found;
  if v_existing and (v_subscription.trial_used or v_subscription.status not in ('free','cancelled','expired')) then
    raise exception 'Trial is already used or subscription is not eligible' using errcode = '23514';
  end if;
  if v_existing then
    update public.subscriptions set plan_version_id = p_plan_version_id, status = 'trialing',
      billing_interval = null, trial_used = true, trial_started_at = v_start, trial_ends_at = v_end,
      current_period_start = null, current_period_end = null, grace_ends_at = null,
      cancel_at_period_end = false, cancelled_at = null, provider = null,
      provider_customer_id = null, provider_subscription_id = null
    where tenant_id = p_tenant_id returning * into v_subscription;
  else
    insert into public.subscriptions (tenant_id, plan_version_id, status, trial_used, trial_started_at, trial_ends_at)
    values (p_tenant_id, p_plan_version_id, 'trialing', true, v_start, v_end)
    returning * into v_subscription;
  end if;
  insert into public.subscription_events (tenant_id, actor_id, event_type, from_status, to_status, plan_version_id, idempotency_key, metadata)
  values (p_tenant_id, p_actor_id, 'trial_started', case when v_existing then 'free' else null end,
    'trialing', p_plan_version_id, 'trial:' || p_idempotency_key,
    jsonb_build_object('trialDays', v_plan.trial_days, 'subscriptionRevision', v_subscription.revision));
  return jsonb_build_object('ok', true, 'duplicate', false, 'status', v_subscription.status,
    'trialEndsAt', v_subscription.trial_ends_at, 'revision', v_subscription.revision);
end;
$$;

create or replace function public.recruitos_subscription_cancel(
  p_tenant_id uuid, p_actor_id text, p_cancel_at_period_end boolean, p_idempotency_key text
) returns jsonb language plpgsql security invoker set search_path = pg_catalog, pg_temp as $$
declare v_subscription public.subscriptions%rowtype; v_event public.subscription_events%rowtype;
  v_new_status text; v_cancel_at_end boolean; v_key text;
begin
  if p_tenant_id is null or p_cancel_at_period_end is null or p_idempotency_key is null
    or p_idempotency_key !~ '^[A-Za-z0-9._:-]{8,128}$' then
    raise exception 'Invalid subscription cancellation request' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtext('ai-credit-ledger:' || p_tenant_id::text));
  perform public.recruitos_assert_subscription_owner(p_tenant_id, p_actor_id);
  v_key := 'cancel:' || p_idempotency_key;
  select * into v_event from public.subscription_events e where e.tenant_id = p_tenant_id and e.idempotency_key = v_key;
  if found then
    if v_event.event_type <> 'cancelled' or v_event.actor_id <> p_actor_id then
      raise exception 'Cancellation idempotency key conflict' using errcode = '23505';
    end if;
    select * into v_subscription from public.subscriptions s where s.tenant_id = p_tenant_id;
    return jsonb_build_object('ok', true, 'duplicate', true, 'status', v_subscription.status,
      'cancelAtPeriodEnd', v_subscription.cancel_at_period_end, 'revision', v_subscription.revision);
  end if;
  select * into v_subscription from public.subscriptions s where s.tenant_id = p_tenant_id for update;
  if not found then raise exception 'Subscription is not provisioned' using errcode = 'P0002'; end if;
  if v_subscription.provider_subscription_id is not null then
    raise exception 'Provider-managed recurring cancellation is not implemented' using errcode = '0A000';
  end if;
  v_cancel_at_end := p_cancel_at_period_end and v_subscription.current_period_end > statement_timestamp();
  v_new_status := case when v_cancel_at_end then v_subscription.status else 'cancelled' end;
  update public.subscriptions set status = v_new_status, cancel_at_period_end = v_cancel_at_end,
    cancelled_at = case when v_cancel_at_end then null else statement_timestamp() end
    where tenant_id = p_tenant_id returning * into v_subscription;
  insert into public.subscription_events (tenant_id, actor_id, event_type, from_status, to_status, plan_version_id, idempotency_key, metadata)
  values (p_tenant_id, p_actor_id, 'cancelled', v_subscription.status, v_new_status,
    v_subscription.plan_version_id, v_key,
    jsonb_build_object('cancelAtPeriodEnd', v_cancel_at_end, 'currentPeriodEnd', v_subscription.current_period_end));
  return jsonb_build_object('ok', true, 'duplicate', false, 'status', v_subscription.status,
    'cancelAtPeriodEnd', v_subscription.cancel_at_period_end, 'revision', v_subscription.revision);
end;
$$;

create or replace function public.recruitos_cashfree_create_order_intent(
  p_tenant_id uuid, p_actor_id text, p_plan_version_id uuid, p_billing_interval text, p_idempotency_key text
) returns jsonb language plpgsql security invoker set search_path = pg_catalog, pg_temp as $$
declare v_plan public.plan_versions%rowtype; v_amount bigint; v_existing public.cashfree_order_intents%rowtype;
  v_order_id text; v_event_key text;
begin
  if p_tenant_id is null or p_plan_version_id is null or p_billing_interval not in ('monthly','annual')
    or p_idempotency_key is null or p_idempotency_key !~ '^[A-Za-z0-9._:-]{8,128}$' then
    raise exception 'Invalid Cashfree order intent' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtext('ai-credit-ledger:' || p_tenant_id::text));
  perform public.recruitos_assert_subscription_owner(p_tenant_id, p_actor_id);
  select * into v_existing from public.cashfree_order_intents o
    where o.tenant_id = p_tenant_id and o.idempotency_key = p_idempotency_key for update;
  if found then
    if v_existing.actor_id <> p_actor_id or v_existing.plan_version_id <> p_plan_version_id
      or v_existing.billing_interval <> p_billing_interval then
      raise exception 'Cashfree order idempotency conflict' using errcode = '23505';
    end if;
    return jsonb_build_object('ok', true, 'duplicate', true, 'orderId', v_existing.order_id,
      'amountPaise', v_existing.amount_paise, 'currency', v_existing.currency, 'status', v_existing.status);
  end if;
  select pv.* into v_plan from public.plan_versions pv join public.plans p on p.id = pv.plan_id
    where pv.id = p_plan_version_id and pv.status = 'published' and p.status = 'active' and pv.effective_at <= statement_timestamp();
  if not found then raise exception 'Published plan version is unavailable' using errcode = 'P0002'; end if;
  v_amount := case when p_billing_interval = 'monthly' then v_plan.monthly_price_paise else v_plan.annual_price_paise end;
  if v_amount is null or v_amount <= 0 or v_amount > 1000000000 then
    raise exception 'Plan price is not configured for this billing interval' using errcode = '23514';
  end if;
  v_order_id := 'rco_' || gen_random_uuid()::text;
  insert into public.cashfree_order_intents (tenant_id, actor_id, order_id, plan_version_id, billing_interval, amount_paise, idempotency_key)
  values (p_tenant_id, p_actor_id, v_order_id, p_plan_version_id, p_billing_interval, v_amount, p_idempotency_key)
  returning * into v_existing;
  return jsonb_build_object('ok', true, 'duplicate', false, 'orderId', v_existing.order_id,
    'amountPaise', v_existing.amount_paise, 'currency', v_existing.currency, 'status', v_existing.status);
end;
$$;

create or replace function public.recruitos_cashfree_attach_provider_order(
  p_tenant_id uuid, p_actor_id text, p_order_id text, p_provider_order_id text
) returns jsonb language plpgsql security invoker set search_path = pg_catalog, pg_temp as $$
declare v_order public.cashfree_order_intents%rowtype;
begin
  if p_tenant_id is null or p_order_id is null or p_provider_order_id is null
    or length(btrim(p_provider_order_id)) not between 1 and 128 then
    raise exception 'Invalid Cashfree provider order reference' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtext('ai-credit-ledger:' || p_tenant_id::text));
  perform public.recruitos_assert_subscription_owner(p_tenant_id, p_actor_id);
  select * into v_order from public.cashfree_order_intents o
    where o.tenant_id = p_tenant_id and o.order_id = p_order_id and o.actor_id = p_actor_id for update;
  if not found then raise exception 'Cashfree order intent not found' using errcode = 'P0002'; end if;
  if v_order.provider_order_id is not null and v_order.provider_order_id <> p_provider_order_id then
    raise exception 'Cashfree provider order id conflict' using errcode = '23505';
  end if;
  if v_order.status in ('paid','failed','expired') then
    raise exception 'Cashfree order is already terminal' using errcode = '23514';
  end if;
  update public.cashfree_order_intents set provider_order_id = p_provider_order_id,
    status = 'provider_created', updated_at = statement_timestamp()
    where id = v_order.id returning * into v_order;
  return jsonb_build_object('ok', true, 'orderId', v_order.order_id,
    'providerOrderId', v_order.provider_order_id, 'status', v_order.status);
end;
$$;

create or replace function public.recruitos_cashfree_resolve_webhook_order(p_order_id text)
returns jsonb language plpgsql security invoker set search_path = pg_catalog, pg_temp as $$
declare v_order public.cashfree_order_intents%rowtype;
begin
  if p_order_id is null or length(btrim(p_order_id)) not between 1 and 128 then
    raise exception 'Invalid Cashfree webhook order ID' using errcode = '22023';
  end if;
  select * into v_order from public.cashfree_order_intents o where o.order_id = p_order_id;
  if not found then return jsonb_build_object('found', false); end if;
  return jsonb_build_object('found', true, 'tenantId', v_order.tenant_id,
    'orderId', v_order.order_id, 'amountPaise', v_order.amount_paise, 'currency', v_order.currency,
    'providerOrderId', v_order.provider_order_id, 'status', v_order.status);
end;
$$;

create or replace function public.recruitos_cashfree_apply_payment_event(
  p_tenant_id uuid, p_order_id text, p_provider_event_key text, p_event_type text,
  p_payment_id text, p_amount_paise bigint, p_currency text, p_payload_sha256 text
) returns jsonb language plpgsql security invoker set search_path = pg_catalog, pg_temp as $$
declare v_order public.cashfree_order_intents%rowtype; v_existing public.cashfree_webhook_events%rowtype;
  v_subscription public.subscriptions%rowtype; v_had_subscription boolean := false;
  v_start timestamptz; v_end timestamptz; v_outcome text := 'applied'; v_sub_event text;
begin
  if p_tenant_id is null or p_order_id is null or p_provider_event_key is null
    or length(btrim(p_provider_event_key)) not between 8 and 160
    or p_event_type not in ('PAYMENT_SUCCESS','PAYMENT_FAILED','PAYMENT_USER_DROPPED')
    or p_payment_id is null or length(btrim(p_payment_id)) not between 1 and 128
    or p_amount_paise is null or p_amount_paise <= 0 or p_currency is distinct from 'INR'
    or p_payload_sha256 is null or p_payload_sha256 !~ '^[0-9a-f]{64}$' then
    raise exception 'Invalid Cashfree payment event' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtext('ai-credit-ledger:' || p_tenant_id::text));
  select * into v_order from public.cashfree_order_intents o
    where o.tenant_id = p_tenant_id and o.order_id = p_order_id for update;
  if not found then raise exception 'Cashfree order not found for tenant' using errcode = 'P0002'; end if;
  select * into v_existing from public.cashfree_webhook_events e
    where e.tenant_id = p_tenant_id and e.provider_event_key = p_provider_event_key;
  if found then
    if v_existing.order_id <> p_order_id or v_existing.event_type <> p_event_type
      or v_existing.payment_id <> p_payment_id or v_existing.amount_paise <> p_amount_paise
      or v_existing.payload_sha256 <> p_payload_sha256 then
      raise exception 'Cashfree webhook idempotency conflict' using errcode = '23505';
    end if;
    return jsonb_build_object('ok', true, 'duplicate', true, 'outcome', v_existing.outcome, 'orderStatus', v_order.status);
  end if;
  if p_amount_paise <> v_order.amount_paise or p_currency <> v_order.currency then
    raise exception 'Cashfree payment amount/currency mismatch' using errcode = '23514';
  end if;
  if v_order.status = 'paid' then
    if v_order.payment_id is distinct from p_payment_id then
      raise exception 'Paid Cashfree order has a different payment reference' using errcode = '23505';
    end if;
    v_outcome := 'ignored';
  elsif p_event_type = 'PAYMENT_SUCCESS' then
    select * into v_subscription from public.subscriptions s where s.tenant_id = p_tenant_id for update;
    v_had_subscription := found;
    if v_had_subscription and v_subscription.plan_version_id = v_order.plan_version_id
      and v_subscription.current_period_end > statement_timestamp() then
      v_start := v_subscription.current_period_end;
    else
      v_start := statement_timestamp();
    end if;
    v_end := case when v_order.billing_interval = 'monthly'
      then v_start + interval '1 month' else v_start + interval '1 year' end;
    insert into public.subscriptions (tenant_id, plan_version_id, status, billing_interval, trial_used,
      current_period_start, current_period_end, grace_ends_at, cancel_at_period_end, cancelled_at,
      provider, provider_customer_id, provider_subscription_id)
    values (p_tenant_id, v_order.plan_version_id, 'active', v_order.billing_interval,
      coalesce(v_subscription.trial_used, false), v_start, v_end, null, false, null,
      'cashfree', null, null)
    on conflict (tenant_id) do update set plan_version_id = excluded.plan_version_id,
      status = 'active', billing_interval = excluded.billing_interval,
      current_period_start = excluded.current_period_start, current_period_end = excluded.current_period_end,
      grace_ends_at = null, cancel_at_period_end = false, cancelled_at = null, provider = 'cashfree'
    returning * into v_subscription;
    v_sub_event := case when v_had_subscription and v_subscription.plan_version_id = v_order.plan_version_id
      then 'renewed' else 'plan_changed' end;
    insert into public.subscription_events (tenant_id, actor_id, event_type, from_status, to_status,
      plan_version_id, idempotency_key, metadata)
    values (p_tenant_id, v_order.actor_id, v_sub_event,
      case when v_had_subscription then 'active' else null end, 'active', v_order.plan_version_id,
      'cf:' || left(p_provider_event_key, 124),
      jsonb_build_object('orderId', p_order_id, 'paymentId', p_payment_id, 'amountPaise', p_amount_paise));
    update public.cashfree_order_intents set status = 'paid', payment_id = p_payment_id,
      updated_at = statement_timestamp() where id = v_order.id returning * into v_order;
  else
    if v_order.status not in ('paid','failed','expired') then
      update public.cashfree_order_intents set status = 'failed', payment_id = p_payment_id,
        updated_at = statement_timestamp() where id = v_order.id returning * into v_order;
      select * into v_subscription from public.subscriptions s where s.tenant_id = p_tenant_id for update;
      if found and v_subscription.status = 'active'
        and (v_subscription.current_period_end is null or v_subscription.current_period_end <= statement_timestamp()) then
        update public.subscriptions set status = 'grace_period',
          grace_ends_at = statement_timestamp() + interval '7 days'
          where tenant_id = p_tenant_id returning * into v_subscription;
        insert into public.subscription_events (tenant_id, actor_id, event_type, from_status, to_status,
          plan_version_id, idempotency_key, metadata)
        values (p_tenant_id, v_order.actor_id, 'grace_started', 'active', 'grace_period',
          v_subscription.plan_version_id, 'cf:' || left(p_provider_event_key, 124),
          jsonb_build_object('orderId', p_order_id, 'paymentId', p_payment_id));
      else
        insert into public.subscription_events (tenant_id, actor_id, event_type, from_status, to_status,
          plan_version_id, idempotency_key, metadata)
        values (p_tenant_id, v_order.actor_id, 'payment_failed',
          case when found then v_subscription.status else null end,
          case when found then v_subscription.status else null end,
          case when found then v_subscription.plan_version_id else v_order.plan_version_id end,
          'cf:' || left(p_provider_event_key, 124),
          jsonb_build_object('orderId', p_order_id, 'paymentId', p_payment_id));
      end if;
    else
      v_outcome := 'ignored';
    end if;
  end if;
  insert into public.cashfree_webhook_events (tenant_id, order_id, provider_event_key, event_type,
    payment_id, amount_paise, currency, payload_sha256, outcome)
  values (p_tenant_id, p_order_id, p_provider_event_key, p_event_type,
    p_payment_id, p_amount_paise, p_currency, p_payload_sha256, v_outcome);
  return jsonb_build_object('ok', true, 'duplicate', false, 'outcome', v_outcome,
    'orderStatus', v_order.status, 'subscriptionStatus',
    (select s.status from public.subscriptions s where s.tenant_id = p_tenant_id));
end;
$$;

create or replace function public.recruitos_reject_billing_history_mutation()
returns trigger language plpgsql security invoker set search_path = pg_catalog, pg_temp as $$
begin
  raise exception 'Billing history is append-only' using errcode = '55000';
end;
$$;
revoke all on function public.recruitos_reject_billing_history_mutation() from public, anon, authenticated, service_role;
drop trigger if exists subscription_events_append_only on public.subscription_events;
create trigger subscription_events_append_only before update or delete on public.subscription_events
for each row execute function public.recruitos_reject_billing_history_mutation();
drop trigger if exists cashfree_webhook_events_append_only on public.cashfree_webhook_events;
create trigger cashfree_webhook_events_append_only before update or delete on public.cashfree_webhook_events
for each row execute function public.recruitos_reject_billing_history_mutation();

revoke all on function public.recruitos_subscription_read(uuid,text) from public, anon, authenticated;
revoke all on function public.recruitos_subscription_start_trial(uuid,text,uuid,text) from public, anon, authenticated;
revoke all on function public.recruitos_subscription_cancel(uuid,text,boolean,text) from public, anon, authenticated;
revoke all on function public.recruitos_cashfree_create_order_intent(uuid,text,uuid,text,text) from public, anon, authenticated;
revoke all on function public.recruitos_cashfree_attach_provider_order(uuid,text,text,text) from public, anon, authenticated;
revoke all on function public.recruitos_cashfree_resolve_webhook_order(text) from public, anon, authenticated;
revoke all on function public.recruitos_cashfree_apply_payment_event(uuid,text,text,text,text,bigint,text,text) from public, anon, authenticated;
grant execute on function public.recruitos_subscription_read(uuid,text) to service_role;
grant execute on function public.recruitos_subscription_start_trial(uuid,text,uuid,text) to service_role;
grant execute on function public.recruitos_subscription_cancel(uuid,text,boolean,text) to service_role;
grant execute on function public.recruitos_cashfree_create_order_intent(uuid,text,uuid,text,text) to service_role;
grant execute on function public.recruitos_cashfree_attach_provider_order(uuid,text,text,text) to service_role;
grant execute on function public.recruitos_cashfree_resolve_webhook_order(text) to service_role;
grant execute on function public.recruitos_cashfree_apply_payment_event(uuid,text,text,text,text,bigint,text,text) to service_role;

comment on table public.cashfree_order_intents is 'Tenant-scoped immutable-price Cashfree sandbox order intents; amount is derived from a published plan version.';
comment on table public.cashfree_webhook_events is 'Append-only tenant-scoped Cashfree webhook idempotency/audit records; raw payload and secrets are never stored.';
 then
    raise exception 'Invalid subscription cancellation request' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtext('ai-credit-ledger:' || p_tenant_id::text));
  perform public.recruitos_assert_subscription_owner(p_tenant_id, p_actor_id);
  v_key := 'cancel:' || p_idempotency_key;
  select * into v_event from public.subscription_events e where e.tenant_id = p_tenant_id and e.idempotency_key = v_key;
  if found then
    if v_event.event_type <> 'cancelled' or v_event.actor_id <> p_actor_id then
      raise exception 'Cancellation idempotency key conflict' using errcode = '23505';
    end if;
    select * into v_subscription from public.subscriptions s where s.tenant_id = p_tenant_id;
    return jsonb_build_object('ok', true, 'duplicate', true, 'status', v_subscription.status,
      'cancelAtPeriodEnd', v_subscription.cancel_at_period_end, 'revision', v_subscription.revision);
  end if;
  select * into v_subscription from public.subscriptions s where s.tenant_id = p_tenant_id for update;
  if not found then raise exception 'Subscription is not provisioned' using errcode = 'P0002'; end if;
  if v_subscription.provider_subscription_id is not null then
    raise exception 'Provider-managed recurring cancellation is not implemented' using errcode = '0A000';
  end if;
  v_cancel_at_end := p_cancel_at_period_end and v_subscription.current_period_end > statement_timestamp();
  v_new_status := case when v_cancel_at_end then v_subscription.status else 'cancelled' end;
  update public.subscriptions set status = v_new_status, cancel_at_period_end = v_cancel_at_end,
    cancelled_at = case when v_cancel_at_end then null else statement_timestamp() end
    where tenant_id = p_tenant_id returning * into v_subscription;
  insert into public.subscription_events (tenant_id, actor_id, event_type, from_status, to_status, plan_version_id, idempotency_key, metadata)
  values (p_tenant_id, p_actor_id, 'cancelled', v_subscription.status, v_new_status,
    v_subscription.plan_version_id, v_key,
    jsonb_build_object('cancelAtPeriodEnd', v_cancel_at_end, 'currentPeriodEnd', v_subscription.current_period_end));
  return jsonb_build_object('ok', true, 'duplicate', false, 'status', v_subscription.status,
    'cancelAtPeriodEnd', v_subscription.cancel_at_period_end, 'revision', v_subscription.revision);
end;
$$;

create or replace function public.recruitos_cashfree_create_order_intent(
  p_tenant_id uuid, p_actor_id text, p_plan_version_id uuid, p_billing_interval text, p_idempotency_key text
) returns jsonb language plpgsql security invoker set search_path = pg_catalog, pg_temp as $$
declare v_plan public.plan_versions%rowtype; v_amount bigint; v_existing public.cashfree_order_intents%rowtype;
  v_order_id text; v_event_key text;
begin
  if p_tenant_id is null or p_plan_version_id is null or p_billing_interval not in ('monthly','annual')
    or p_idempotency_key is null or p_idempotency_key !~ '^[A-Za-z0-9._:-]{8,128}$' then
    raise exception 'Invalid Cashfree order intent' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtext('ai-credit-ledger:' || p_tenant_id::text));
  perform public.recruitos_assert_subscription_owner(p_tenant_id, p_actor_id);
  select * into v_existing from public.cashfree_order_intents o
    where o.tenant_id = p_tenant_id and o.idempotency_key = p_idempotency_key for update;
  if found then
    if v_existing.actor_id <> p_actor_id or v_existing.plan_version_id <> p_plan_version_id
      or v_existing.billing_interval <> p_billing_interval then
      raise exception 'Cashfree order idempotency conflict' using errcode = '23505';
    end if;
    return jsonb_build_object('ok', true, 'duplicate', true, 'orderId', v_existing.order_id,
      'amountPaise', v_existing.amount_paise, 'currency', v_existing.currency, 'status', v_existing.status);
  end if;
  select pv.* into v_plan from public.plan_versions pv join public.plans p on p.id = pv.plan_id
    where pv.id = p_plan_version_id and pv.status = 'published' and p.status = 'active' and pv.effective_at <= statement_timestamp();
  if not found then raise exception 'Published plan version is unavailable' using errcode = 'P0002'; end if;
  v_amount := case when p_billing_interval = 'monthly' then v_plan.monthly_price_paise else v_plan.annual_price_paise end;
  if v_amount is null or v_amount <= 0 or v_amount > 1000000000 then
    raise exception 'Plan price is not configured for this billing interval' using errcode = '23514';
  end if;
  v_order_id := 'rco_' || gen_random_uuid()::text;
  insert into public.cashfree_order_intents (tenant_id, actor_id, order_id, plan_version_id, billing_interval, amount_paise, idempotency_key)
  values (p_tenant_id, p_actor_id, v_order_id, p_plan_version_id, p_billing_interval, v_amount, p_idempotency_key)
  returning * into v_existing;
  return jsonb_build_object('ok', true, 'duplicate', false, 'orderId', v_existing.order_id,
    'amountPaise', v_existing.amount_paise, 'currency', v_existing.currency, 'status', v_existing.status);
end;
$$;

create or replace function public.recruitos_cashfree_attach_provider_order(
  p_tenant_id uuid, p_actor_id text, p_order_id text, p_provider_order_id text
) returns jsonb language plpgsql security invoker set search_path = pg_catalog, pg_temp as $$
declare v_order public.cashfree_order_intents%rowtype;
begin
  if p_tenant_id is null or p_order_id is null or p_provider_order_id is null
    or length(btrim(p_provider_order_id)) not between 1 and 128 then
    raise exception 'Invalid Cashfree provider order reference' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtext('ai-credit-ledger:' || p_tenant_id::text));
  perform public.recruitos_assert_subscription_owner(p_tenant_id, p_actor_id);
  select * into v_order from public.cashfree_order_intents o
    where o.tenant_id = p_tenant_id and o.order_id = p_order_id and o.actor_id = p_actor_id for update;
  if not found then raise exception 'Cashfree order intent not found' using errcode = 'P0002'; end if;
  if v_order.provider_order_id is not null and v_order.provider_order_id <> p_provider_order_id then
    raise exception 'Cashfree provider order id conflict' using errcode = '23505';
  end if;
  if v_order.status in ('paid','failed','expired') then
    raise exception 'Cashfree order is already terminal' using errcode = '23514';
  end if;
  update public.cashfree_order_intents set provider_order_id = p_provider_order_id,
    status = 'provider_created', updated_at = statement_timestamp()
    where id = v_order.id returning * into v_order;
  return jsonb_build_object('ok', true, 'orderId', v_order.order_id,
    'providerOrderId', v_order.provider_order_id, 'status', v_order.status);
end;
$$;

create or replace function public.recruitos_cashfree_resolve_webhook_order(p_order_id text)
returns jsonb language plpgsql security invoker set search_path = pg_catalog, pg_temp as $$
declare v_order public.cashfree_order_intents%rowtype;
begin
  if p_order_id is null or length(btrim(p_order_id)) not between 1 and 128 then
    raise exception 'Invalid Cashfree webhook order ID' using errcode = '22023';
  end if;
  select * into v_order from public.cashfree_order_intents o where o.order_id = p_order_id;
  if not found then return jsonb_build_object('found', false); end if;
  return jsonb_build_object('found', true, 'tenantId', v_order.tenant_id,
    'orderId', v_order.order_id, 'amountPaise', v_order.amount_paise, 'currency', v_order.currency,
    'providerOrderId', v_order.provider_order_id, 'status', v_order.status);
end;
$$;

create or replace function public.recruitos_cashfree_apply_payment_event(
  p_tenant_id uuid, p_order_id text, p_provider_event_key text, p_event_type text,
  p_payment_id text, p_amount_paise bigint, p_currency text, p_payload_sha256 text
) returns jsonb language plpgsql security invoker set search_path = pg_catalog, pg_temp as $$
declare v_order public.cashfree_order_intents%rowtype; v_existing public.cashfree_webhook_events%rowtype;
  v_subscription public.subscriptions%rowtype; v_had_subscription boolean := false;
  v_start timestamptz; v_end timestamptz; v_outcome text := 'applied'; v_sub_event text;
begin
  if p_tenant_id is null or p_order_id is null or p_provider_event_key is null
    or length(btrim(p_provider_event_key)) not between 8 and 160
    or p_event_type not in ('PAYMENT_SUCCESS','PAYMENT_FAILED','PAYMENT_USER_DROPPED')
    or p_payment_id is null or length(btrim(p_payment_id)) not between 1 and 128
    or p_amount_paise is null or p_amount_paise <= 0 or p_currency is distinct from 'INR'
    or p_payload_sha256 is null or p_payload_sha256 !~ '^[0-9a-f]{64}$' then
    raise exception 'Invalid Cashfree payment event' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtext('ai-credit-ledger:' || p_tenant_id::text));
  select * into v_order from public.cashfree_order_intents o
    where o.tenant_id = p_tenant_id and o.order_id = p_order_id for update;
  if not found then raise exception 'Cashfree order not found for tenant' using errcode = 'P0002'; end if;
  select * into v_existing from public.cashfree_webhook_events e
    where e.tenant_id = p_tenant_id and e.provider_event_key = p_provider_event_key;
  if found then
    if v_existing.order_id <> p_order_id or v_existing.event_type <> p_event_type
      or v_existing.payment_id <> p_payment_id or v_existing.amount_paise <> p_amount_paise
      or v_existing.payload_sha256 <> p_payload_sha256 then
      raise exception 'Cashfree webhook idempotency conflict' using errcode = '23505';
    end if;
    return jsonb_build_object('ok', true, 'duplicate', true, 'outcome', v_existing.outcome, 'orderStatus', v_order.status);
  end if;
  if p_amount_paise <> v_order.amount_paise or p_currency <> v_order.currency then
    raise exception 'Cashfree payment amount/currency mismatch' using errcode = '23514';
  end if;
  if v_order.status = 'paid' then
    if v_order.payment_id is distinct from p_payment_id then
      raise exception 'Paid Cashfree order has a different payment reference' using errcode = '23505';
    end if;
    v_outcome := 'ignored';
  elsif p_event_type = 'PAYMENT_SUCCESS' then
    select * into v_subscription from public.subscriptions s where s.tenant_id = p_tenant_id for update;
    v_had_subscription := found;
    if v_had_subscription and v_subscription.plan_version_id = v_order.plan_version_id
      and v_subscription.current_period_end > statement_timestamp() then
      v_start := v_subscription.current_period_end;
    else
      v_start := statement_timestamp();
    end if;
    v_end := case when v_order.billing_interval = 'monthly'
      then v_start + interval '1 month' else v_start + interval '1 year' end;
    insert into public.subscriptions (tenant_id, plan_version_id, status, billing_interval, trial_used,
      current_period_start, current_period_end, grace_ends_at, cancel_at_period_end, cancelled_at,
      provider, provider_customer_id, provider_subscription_id)
    values (p_tenant_id, v_order.plan_version_id, 'active', v_order.billing_interval,
      coalesce(v_subscription.trial_used, false), v_start, v_end, null, false, null,
      'cashfree', null, null)
    on conflict (tenant_id) do update set plan_version_id = excluded.plan_version_id,
      status = 'active', billing_interval = excluded.billing_interval,
      current_period_start = excluded.current_period_start, current_period_end = excluded.current_period_end,
      grace_ends_at = null, cancel_at_period_end = false, cancelled_at = null, provider = 'cashfree'
    returning * into v_subscription;
    v_sub_event := case when v_had_subscription and v_subscription.plan_version_id = v_order.plan_version_id
      then 'renewed' else 'plan_changed' end;
    insert into public.subscription_events (tenant_id, actor_id, event_type, from_status, to_status,
      plan_version_id, idempotency_key, metadata)
    values (p_tenant_id, v_order.actor_id, v_sub_event,
      case when v_had_subscription then 'active' else null end, 'active', v_order.plan_version_id,
      'cf:' || left(p_provider_event_key, 124),
      jsonb_build_object('orderId', p_order_id, 'paymentId', p_payment_id, 'amountPaise', p_amount_paise));
    update public.cashfree_order_intents set status = 'paid', payment_id = p_payment_id,
      updated_at = statement_timestamp() where id = v_order.id returning * into v_order;
  else
    if v_order.status not in ('paid','failed','expired') then
      update public.cashfree_order_intents set status = 'failed', payment_id = p_payment_id,
        updated_at = statement_timestamp() where id = v_order.id returning * into v_order;
      select * into v_subscription from public.subscriptions s where s.tenant_id = p_tenant_id for update;
      if found and v_subscription.status = 'active'
        and (v_subscription.current_period_end is null or v_subscription.current_period_end <= statement_timestamp()) then
        update public.subscriptions set status = 'grace_period',
          grace_ends_at = statement_timestamp() + interval '7 days'
          where tenant_id = p_tenant_id returning * into v_subscription;
        insert into public.subscription_events (tenant_id, actor_id, event_type, from_status, to_status,
          plan_version_id, idempotency_key, metadata)
        values (p_tenant_id, v_order.actor_id, 'grace_started', 'active', 'grace_period',
          v_subscription.plan_version_id, 'cf:' || left(p_provider_event_key, 124),
          jsonb_build_object('orderId', p_order_id, 'paymentId', p_payment_id));
      else
        insert into public.subscription_events (tenant_id, actor_id, event_type, from_status, to_status,
          plan_version_id, idempotency_key, metadata)
        values (p_tenant_id, v_order.actor_id, 'payment_failed',
          case when found then v_subscription.status else null end,
          case when found then v_subscription.status else null end,
          case when found then v_subscription.plan_version_id else v_order.plan_version_id end,
          'cf:' || left(p_provider_event_key, 124),
          jsonb_build_object('orderId', p_order_id, 'paymentId', p_payment_id));
      end if;
    else
      v_outcome := 'ignored';
    end if;
  end if;
  insert into public.cashfree_webhook_events (tenant_id, order_id, provider_event_key, event_type,
    payment_id, amount_paise, currency, payload_sha256, outcome)
  values (p_tenant_id, p_order_id, p_provider_event_key, p_event_type,
    p_payment_id, p_amount_paise, p_currency, p_payload_sha256, v_outcome);
  return jsonb_build_object('ok', true, 'duplicate', false, 'outcome', v_outcome,
    'orderStatus', v_order.status, 'subscriptionStatus',
    (select s.status from public.subscriptions s where s.tenant_id = p_tenant_id));
end;
$$;

create or replace function public.recruitos_reject_billing_history_mutation()
returns trigger language plpgsql security invoker set search_path = pg_catalog, pg_temp as $$
begin
  raise exception 'Billing history is append-only' using errcode = '55000';
end;
$$;
revoke all on function public.recruitos_reject_billing_history_mutation() from public, anon, authenticated, service_role;
drop trigger if exists subscription_events_append_only on public.subscription_events;
create trigger subscription_events_append_only before update or delete on public.subscription_events
for each row execute function public.recruitos_reject_billing_history_mutation();
drop trigger if exists cashfree_webhook_events_append_only on public.cashfree_webhook_events;
create trigger cashfree_webhook_events_append_only before update or delete on public.cashfree_webhook_events
for each row execute function public.recruitos_reject_billing_history_mutation();

revoke all on function public.recruitos_subscription_read(uuid,text) from public, anon, authenticated;
revoke all on function public.recruitos_subscription_start_trial(uuid,text,uuid,text) from public, anon, authenticated;
revoke all on function public.recruitos_subscription_cancel(uuid,text,boolean,text) from public, anon, authenticated;
revoke all on function public.recruitos_cashfree_create_order_intent(uuid,text,uuid,text,text) from public, anon, authenticated;
revoke all on function public.recruitos_cashfree_attach_provider_order(uuid,text,text,text) from public, anon, authenticated;
revoke all on function public.recruitos_cashfree_resolve_webhook_order(text) from public, anon, authenticated;
revoke all on function public.recruitos_cashfree_apply_payment_event(uuid,text,text,text,text,bigint,text,text) from public, anon, authenticated;
grant execute on function public.recruitos_subscription_read(uuid,text) to service_role;
grant execute on function public.recruitos_subscription_start_trial(uuid,text,uuid,text) to service_role;
grant execute on function public.recruitos_subscription_cancel(uuid,text,boolean,text) to service_role;
grant execute on function public.recruitos_cashfree_create_order_intent(uuid,text,uuid,text,text) to service_role;
grant execute on function public.recruitos_cashfree_attach_provider_order(uuid,text,text,text) to service_role;
grant execute on function public.recruitos_cashfree_resolve_webhook_order(text) to service_role;
grant execute on function public.recruitos_cashfree_apply_payment_event(uuid,text,text,text,text,bigint,text,text) to service_role;

comment on table public.cashfree_order_intents is 'Tenant-scoped immutable-price Cashfree sandbox order intents; amount is derived from a published plan version.';
comment on table public.cashfree_webhook_events is 'Append-only tenant-scoped Cashfree webhook idempotency/audit records; raw payload and secrets are never stored.';
 then
    raise exception 'Invalid trial request' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtext('ai-credit-ledger:' || p_tenant_id::text));
  perform public.recruitos_assert_subscription_owner(p_tenant_id, p_actor_id);
  select * into v_event from public.subscription_events e
    where e.tenant_id = p_tenant_id and e.idempotency_key = 'trial:' || p_idempotency_key;
  if found then
    if v_event.event_type <> 'trial_started' or v_event.actor_id <> p_actor_id
      or v_event.plan_version_id <> p_plan_version_id then
      raise exception 'Trial idempotency key conflict' using errcode = '23505';
    end if;
    select * into v_subscription from public.subscriptions s where s.tenant_id = p_tenant_id;
    return jsonb_build_object('ok', true, 'duplicate', true, 'status', v_subscription.status,
      'trialEndsAt', v_subscription.trial_ends_at, 'revision', v_subscription.revision);
  end if;
  select pv.* into v_plan from public.plan_versions pv join public.plans p on p.id = pv.plan_id
    where pv.id = p_plan_version_id and pv.status = 'published' and p.status = 'active'
      and pv.effective_at <= v_start and pv.trial_days between 1 and 30;
  if not found then raise exception 'Published trial plan is unavailable' using errcode = 'P0002'; end if;
  v_end := v_start + make_interval(days => v_plan.trial_days);
  select * into v_subscription from public.subscriptions s where s.tenant_id = p_tenant_id for update;
  v_existing := found;
  if v_existing and (v_subscription.trial_used or v_subscription.status not in ('free','cancelled','expired')) then
    raise exception 'Trial is already used or subscription is not eligible' using errcode = '23514';
  end if;
  if v_existing then
    update public.subscriptions set plan_version_id = p_plan_version_id, status = 'trialing',
      billing_interval = null, trial_used = true, trial_started_at = v_start, trial_ends_at = v_end,
      current_period_start = null, current_period_end = null, grace_ends_at = null,
      cancel_at_period_end = false, cancelled_at = null, provider = null,
      provider_customer_id = null, provider_subscription_id = null
    where tenant_id = p_tenant_id returning * into v_subscription;
  else
    insert into public.subscriptions (tenant_id, plan_version_id, status, trial_used, trial_started_at, trial_ends_at)
    values (p_tenant_id, p_plan_version_id, 'trialing', true, v_start, v_end)
    returning * into v_subscription;
  end if;
  insert into public.subscription_events (tenant_id, actor_id, event_type, from_status, to_status, plan_version_id, idempotency_key, metadata)
  values (p_tenant_id, p_actor_id, 'trial_started', case when v_existing then 'free' else null end,
    'trialing', p_plan_version_id, 'trial:' || p_idempotency_key,
    jsonb_build_object('trialDays', v_plan.trial_days, 'subscriptionRevision', v_subscription.revision));
  return jsonb_build_object('ok', true, 'duplicate', false, 'status', v_subscription.status,
    'trialEndsAt', v_subscription.trial_ends_at, 'revision', v_subscription.revision);
end;
$$;

create or replace function public.recruitos_subscription_cancel(
  p_tenant_id uuid, p_actor_id text, p_cancel_at_period_end boolean, p_idempotency_key text
) returns jsonb language plpgsql security invoker set search_path = pg_catalog, pg_temp as $$
declare v_subscription public.subscriptions%rowtype; v_event public.subscription_events%rowtype;
  v_new_status text; v_cancel_at_end boolean; v_key text;
begin
  if p_tenant_id is null or p_cancel_at_period_end is null or p_idempotency_key is null
    or p_idempotency_key !~ '^[A-Za-z0-9._:-]{8,128}$' then
    raise exception 'Invalid subscription cancellation request' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtext('ai-credit-ledger:' || p_tenant_id::text));
  perform public.recruitos_assert_subscription_owner(p_tenant_id, p_actor_id);
  v_key := 'cancel:' || p_idempotency_key;
  select * into v_event from public.subscription_events e where e.tenant_id = p_tenant_id and e.idempotency_key = v_key;
  if found then
    if v_event.event_type <> 'cancelled' or v_event.actor_id <> p_actor_id then
      raise exception 'Cancellation idempotency key conflict' using errcode = '23505';
    end if;
    select * into v_subscription from public.subscriptions s where s.tenant_id = p_tenant_id;
    return jsonb_build_object('ok', true, 'duplicate', true, 'status', v_subscription.status,
      'cancelAtPeriodEnd', v_subscription.cancel_at_period_end, 'revision', v_subscription.revision);
  end if;
  select * into v_subscription from public.subscriptions s where s.tenant_id = p_tenant_id for update;
  if not found then raise exception 'Subscription is not provisioned' using errcode = 'P0002'; end if;
  if v_subscription.provider_subscription_id is not null then
    raise exception 'Provider-managed recurring cancellation is not implemented' using errcode = '0A000';
  end if;
  v_cancel_at_end := p_cancel_at_period_end and v_subscription.current_period_end > statement_timestamp();
  v_new_status := case when v_cancel_at_end then v_subscription.status else 'cancelled' end;
  update public.subscriptions set status = v_new_status, cancel_at_period_end = v_cancel_at_end,
    cancelled_at = case when v_cancel_at_end then null else statement_timestamp() end
    where tenant_id = p_tenant_id returning * into v_subscription;
  insert into public.subscription_events (tenant_id, actor_id, event_type, from_status, to_status, plan_version_id, idempotency_key, metadata)
  values (p_tenant_id, p_actor_id, 'cancelled', v_subscription.status, v_new_status,
    v_subscription.plan_version_id, v_key,
    jsonb_build_object('cancelAtPeriodEnd', v_cancel_at_end, 'currentPeriodEnd', v_subscription.current_period_end));
  return jsonb_build_object('ok', true, 'duplicate', false, 'status', v_subscription.status,
    'cancelAtPeriodEnd', v_subscription.cancel_at_period_end, 'revision', v_subscription.revision);
end;
$$;

create or replace function public.recruitos_cashfree_create_order_intent(
  p_tenant_id uuid, p_actor_id text, p_plan_version_id uuid, p_billing_interval text, p_idempotency_key text
) returns jsonb language plpgsql security invoker set search_path = pg_catalog, pg_temp as $$
declare v_plan public.plan_versions%rowtype; v_amount bigint; v_existing public.cashfree_order_intents%rowtype;
  v_order_id text; v_event_key text;
begin
  if p_tenant_id is null or p_plan_version_id is null or p_billing_interval not in ('monthly','annual')
    or p_idempotency_key is null or p_idempotency_key !~ '^[A-Za-z0-9._:-]{8,128}$' then
    raise exception 'Invalid Cashfree order intent' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtext('ai-credit-ledger:' || p_tenant_id::text));
  perform public.recruitos_assert_subscription_owner(p_tenant_id, p_actor_id);
  select * into v_existing from public.cashfree_order_intents o
    where o.tenant_id = p_tenant_id and o.idempotency_key = p_idempotency_key for update;
  if found then
    if v_existing.actor_id <> p_actor_id or v_existing.plan_version_id <> p_plan_version_id
      or v_existing.billing_interval <> p_billing_interval then
      raise exception 'Cashfree order idempotency conflict' using errcode = '23505';
    end if;
    return jsonb_build_object('ok', true, 'duplicate', true, 'orderId', v_existing.order_id,
      'amountPaise', v_existing.amount_paise, 'currency', v_existing.currency, 'status', v_existing.status);
  end if;
  select pv.* into v_plan from public.plan_versions pv join public.plans p on p.id = pv.plan_id
    where pv.id = p_plan_version_id and pv.status = 'published' and p.status = 'active' and pv.effective_at <= statement_timestamp();
  if not found then raise exception 'Published plan version is unavailable' using errcode = 'P0002'; end if;
  v_amount := case when p_billing_interval = 'monthly' then v_plan.monthly_price_paise else v_plan.annual_price_paise end;
  if v_amount is null or v_amount <= 0 or v_amount > 1000000000 then
    raise exception 'Plan price is not configured for this billing interval' using errcode = '23514';
  end if;
  v_order_id := 'rco_' || gen_random_uuid()::text;
  insert into public.cashfree_order_intents (tenant_id, actor_id, order_id, plan_version_id, billing_interval, amount_paise, idempotency_key)
  values (p_tenant_id, p_actor_id, v_order_id, p_plan_version_id, p_billing_interval, v_amount, p_idempotency_key)
  returning * into v_existing;
  return jsonb_build_object('ok', true, 'duplicate', false, 'orderId', v_existing.order_id,
    'amountPaise', v_existing.amount_paise, 'currency', v_existing.currency, 'status', v_existing.status);
end;
$$;

create or replace function public.recruitos_cashfree_attach_provider_order(
  p_tenant_id uuid, p_actor_id text, p_order_id text, p_provider_order_id text
) returns jsonb language plpgsql security invoker set search_path = pg_catalog, pg_temp as $$
declare v_order public.cashfree_order_intents%rowtype;
begin
  if p_tenant_id is null or p_order_id is null or p_provider_order_id is null
    or length(btrim(p_provider_order_id)) not between 1 and 128 then
    raise exception 'Invalid Cashfree provider order reference' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtext('ai-credit-ledger:' || p_tenant_id::text));
  perform public.recruitos_assert_subscription_owner(p_tenant_id, p_actor_id);
  select * into v_order from public.cashfree_order_intents o
    where o.tenant_id = p_tenant_id and o.order_id = p_order_id and o.actor_id = p_actor_id for update;
  if not found then raise exception 'Cashfree order intent not found' using errcode = 'P0002'; end if;
  if v_order.provider_order_id is not null and v_order.provider_order_id <> p_provider_order_id then
    raise exception 'Cashfree provider order id conflict' using errcode = '23505';
  end if;
  if v_order.status in ('paid','failed','expired') then
    raise exception 'Cashfree order is already terminal' using errcode = '23514';
  end if;
  update public.cashfree_order_intents set provider_order_id = p_provider_order_id,
    status = 'provider_created', updated_at = statement_timestamp()
    where id = v_order.id returning * into v_order;
  return jsonb_build_object('ok', true, 'orderId', v_order.order_id,
    'providerOrderId', v_order.provider_order_id, 'status', v_order.status);
end;
$$;

create or replace function public.recruitos_cashfree_resolve_webhook_order(p_order_id text)
returns jsonb language plpgsql security invoker set search_path = pg_catalog, pg_temp as $$
declare v_order public.cashfree_order_intents%rowtype;
begin
  if p_order_id is null or length(btrim(p_order_id)) not between 1 and 128 then
    raise exception 'Invalid Cashfree webhook order ID' using errcode = '22023';
  end if;
  select * into v_order from public.cashfree_order_intents o where o.order_id = p_order_id;
  if not found then return jsonb_build_object('found', false); end if;
  return jsonb_build_object('found', true, 'tenantId', v_order.tenant_id,
    'orderId', v_order.order_id, 'amountPaise', v_order.amount_paise, 'currency', v_order.currency,
    'providerOrderId', v_order.provider_order_id, 'status', v_order.status);
end;
$$;

create or replace function public.recruitos_cashfree_apply_payment_event(
  p_tenant_id uuid, p_order_id text, p_provider_event_key text, p_event_type text,
  p_payment_id text, p_amount_paise bigint, p_currency text, p_payload_sha256 text
) returns jsonb language plpgsql security invoker set search_path = pg_catalog, pg_temp as $$
declare v_order public.cashfree_order_intents%rowtype; v_existing public.cashfree_webhook_events%rowtype;
  v_subscription public.subscriptions%rowtype; v_had_subscription boolean := false;
  v_start timestamptz; v_end timestamptz; v_outcome text := 'applied'; v_sub_event text;
begin
  if p_tenant_id is null or p_order_id is null or p_provider_event_key is null
    or length(btrim(p_provider_event_key)) not between 8 and 160
    or p_event_type not in ('PAYMENT_SUCCESS','PAYMENT_FAILED','PAYMENT_USER_DROPPED')
    or p_payment_id is null or length(btrim(p_payment_id)) not between 1 and 128
    or p_amount_paise is null or p_amount_paise <= 0 or p_currency is distinct from 'INR'
    or p_payload_sha256 is null or p_payload_sha256 !~ '^[0-9a-f]{64}$' then
    raise exception 'Invalid Cashfree payment event' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtext('ai-credit-ledger:' || p_tenant_id::text));
  select * into v_order from public.cashfree_order_intents o
    where o.tenant_id = p_tenant_id and o.order_id = p_order_id for update;
  if not found then raise exception 'Cashfree order not found for tenant' using errcode = 'P0002'; end if;
  select * into v_existing from public.cashfree_webhook_events e
    where e.tenant_id = p_tenant_id and e.provider_event_key = p_provider_event_key;
  if found then
    if v_existing.order_id <> p_order_id or v_existing.event_type <> p_event_type
      or v_existing.payment_id <> p_payment_id or v_existing.amount_paise <> p_amount_paise
      or v_existing.payload_sha256 <> p_payload_sha256 then
      raise exception 'Cashfree webhook idempotency conflict' using errcode = '23505';
    end if;
    return jsonb_build_object('ok', true, 'duplicate', true, 'outcome', v_existing.outcome, 'orderStatus', v_order.status);
  end if;
  if p_amount_paise <> v_order.amount_paise or p_currency <> v_order.currency then
    raise exception 'Cashfree payment amount/currency mismatch' using errcode = '23514';
  end if;
  if v_order.status = 'paid' then
    if v_order.payment_id is distinct from p_payment_id then
      raise exception 'Paid Cashfree order has a different payment reference' using errcode = '23505';
    end if;
    v_outcome := 'ignored';
  elsif p_event_type = 'PAYMENT_SUCCESS' then
    select * into v_subscription from public.subscriptions s where s.tenant_id = p_tenant_id for update;
    v_had_subscription := found;
    if v_had_subscription and v_subscription.plan_version_id = v_order.plan_version_id
      and v_subscription.current_period_end > statement_timestamp() then
      v_start := v_subscription.current_period_end;
    else
      v_start := statement_timestamp();
    end if;
    v_end := case when v_order.billing_interval = 'monthly'
      then v_start + interval '1 month' else v_start + interval '1 year' end;
    insert into public.subscriptions (tenant_id, plan_version_id, status, billing_interval, trial_used,
      current_period_start, current_period_end, grace_ends_at, cancel_at_period_end, cancelled_at,
      provider, provider_customer_id, provider_subscription_id)
    values (p_tenant_id, v_order.plan_version_id, 'active', v_order.billing_interval,
      coalesce(v_subscription.trial_used, false), v_start, v_end, null, false, null,
      'cashfree', null, null)
    on conflict (tenant_id) do update set plan_version_id = excluded.plan_version_id,
      status = 'active', billing_interval = excluded.billing_interval,
      current_period_start = excluded.current_period_start, current_period_end = excluded.current_period_end,
      grace_ends_at = null, cancel_at_period_end = false, cancelled_at = null, provider = 'cashfree'
    returning * into v_subscription;
    v_sub_event := case when v_had_subscription and v_subscription.plan_version_id = v_order.plan_version_id
      then 'renewed' else 'plan_changed' end;
    insert into public.subscription_events (tenant_id, actor_id, event_type, from_status, to_status,
      plan_version_id, idempotency_key, metadata)
    values (p_tenant_id, v_order.actor_id, v_sub_event,
      case when v_had_subscription then 'active' else null end, 'active', v_order.plan_version_id,
      'cf:' || left(p_provider_event_key, 124),
      jsonb_build_object('orderId', p_order_id, 'paymentId', p_payment_id, 'amountPaise', p_amount_paise));
    update public.cashfree_order_intents set status = 'paid', payment_id = p_payment_id,
      updated_at = statement_timestamp() where id = v_order.id returning * into v_order;
  else
    if v_order.status not in ('paid','failed','expired') then
      update public.cashfree_order_intents set status = 'failed', payment_id = p_payment_id,
        updated_at = statement_timestamp() where id = v_order.id returning * into v_order;
      select * into v_subscription from public.subscriptions s where s.tenant_id = p_tenant_id for update;
      if found and v_subscription.status = 'active'
        and (v_subscription.current_period_end is null or v_subscription.current_period_end <= statement_timestamp()) then
        update public.subscriptions set status = 'grace_period',
          grace_ends_at = statement_timestamp() + interval '7 days'
          where tenant_id = p_tenant_id returning * into v_subscription;
        insert into public.subscription_events (tenant_id, actor_id, event_type, from_status, to_status,
          plan_version_id, idempotency_key, metadata)
        values (p_tenant_id, v_order.actor_id, 'grace_started', 'active', 'grace_period',
          v_subscription.plan_version_id, 'cf:' || left(p_provider_event_key, 124),
          jsonb_build_object('orderId', p_order_id, 'paymentId', p_payment_id));
      else
        insert into public.subscription_events (tenant_id, actor_id, event_type, from_status, to_status,
          plan_version_id, idempotency_key, metadata)
        values (p_tenant_id, v_order.actor_id, 'payment_failed',
          case when found then v_subscription.status else null end,
          case when found then v_subscription.status else null end,
          case when found then v_subscription.plan_version_id else v_order.plan_version_id end,
          'cf:' || left(p_provider_event_key, 124),
          jsonb_build_object('orderId', p_order_id, 'paymentId', p_payment_id));
      end if;
    else
      v_outcome := 'ignored';
    end if;
  end if;
  insert into public.cashfree_webhook_events (tenant_id, order_id, provider_event_key, event_type,
    payment_id, amount_paise, currency, payload_sha256, outcome)
  values (p_tenant_id, p_order_id, p_provider_event_key, p_event_type,
    p_payment_id, p_amount_paise, p_currency, p_payload_sha256, v_outcome);
  return jsonb_build_object('ok', true, 'duplicate', false, 'outcome', v_outcome,
    'orderStatus', v_order.status, 'subscriptionStatus',
    (select s.status from public.subscriptions s where s.tenant_id = p_tenant_id));
end;
$$;

create or replace function public.recruitos_reject_billing_history_mutation()
returns trigger language plpgsql security invoker set search_path = pg_catalog, pg_temp as $$
begin
  raise exception 'Billing history is append-only' using errcode = '55000';
end;
$$;
revoke all on function public.recruitos_reject_billing_history_mutation() from public, anon, authenticated, service_role;
drop trigger if exists subscription_events_append_only on public.subscription_events;
create trigger subscription_events_append_only before update or delete on public.subscription_events
for each row execute function public.recruitos_reject_billing_history_mutation();
drop trigger if exists cashfree_webhook_events_append_only on public.cashfree_webhook_events;
create trigger cashfree_webhook_events_append_only before update or delete on public.cashfree_webhook_events
for each row execute function public.recruitos_reject_billing_history_mutation();

revoke all on function public.recruitos_subscription_read(uuid,text) from public, anon, authenticated;
revoke all on function public.recruitos_subscription_start_trial(uuid,text,uuid,text) from public, anon, authenticated;
revoke all on function public.recruitos_subscription_cancel(uuid,text,boolean,text) from public, anon, authenticated;
revoke all on function public.recruitos_cashfree_create_order_intent(uuid,text,uuid,text,text) from public, anon, authenticated;
revoke all on function public.recruitos_cashfree_attach_provider_order(uuid,text,text,text) from public, anon, authenticated;
revoke all on function public.recruitos_cashfree_resolve_webhook_order(text) from public, anon, authenticated;
revoke all on function public.recruitos_cashfree_apply_payment_event(uuid,text,text,text,text,bigint,text,text) from public, anon, authenticated;
grant execute on function public.recruitos_subscription_read(uuid,text) to service_role;
grant execute on function public.recruitos_subscription_start_trial(uuid,text,uuid,text) to service_role;
grant execute on function public.recruitos_subscription_cancel(uuid,text,boolean,text) to service_role;
grant execute on function public.recruitos_cashfree_create_order_intent(uuid,text,uuid,text,text) to service_role;
grant execute on function public.recruitos_cashfree_attach_provider_order(uuid,text,text,text) to service_role;
grant execute on function public.recruitos_cashfree_resolve_webhook_order(text) to service_role;
grant execute on function public.recruitos_cashfree_apply_payment_event(uuid,text,text,text,text,bigint,text,text) to service_role;

comment on table public.cashfree_order_intents is 'Tenant-scoped immutable-price Cashfree sandbox order intents; amount is derived from a published plan version.';
comment on table public.cashfree_webhook_events is 'Append-only tenant-scoped Cashfree webhook idempotency/audit records; raw payload and secrets are never stored.';
