-- Immutable subscription checkout tax snapshot.
-- Source-only migration. Do not apply to Production or shared Preview.
-- Existing order intents are deliberately not backfilled; legacy subscription
-- orders without a tax snapshot fail closed for new success-webhook settlement.

begin;

do $migration$
begin
  if pg_catalog.to_regclass('public.cashfree_order_intents') is null
    or pg_catalog.to_regclass('public.cashfree_ai_credit_topup_order_intents') is null
    or pg_catalog.to_regclass('public.cashfree_webhook_events') is null
    or pg_catalog.to_regclass('public.plan_versions') is null
    or pg_catalog.to_regprocedure('public.recruitos_assert_subscription_owner(uuid,text)') is null then
    raise exception 'Cashfree billing lifecycle dependencies must exist before the tax snapshot migration';
  end if;
end;
$migration$;

alter table public.cashfree_order_intents
  add column if not exists subtotal_paise bigint,
  add column if not exists gst_amount_paise bigint,
  add column if not exists gst_rate_basis_points integer;

do $constraint$
begin
  if not exists (
    select 1 from pg_catalog.pg_constraint
    where conrelid = 'public.cashfree_order_intents'::regclass
      and conname = 'cashfree_order_intents_tax_snapshot_ck'
  ) then
    alter table public.cashfree_order_intents
      add constraint cashfree_order_intents_tax_snapshot_ck check (
        (subtotal_paise is null and gst_amount_paise is null and gst_rate_basis_points is null)
        or (
          subtotal_paise between 1 and 1000000000
          and gst_amount_paise between 0 and 1000000000
          and gst_rate_basis_points = 1800
          and amount_paise = subtotal_paise + gst_amount_paise
          and gst_amount_paise = (round(subtotal_paise::numeric * 18 / 10000) * 100)::bigint
          and amount_paise between 1 and 1000000000
        )
      ) not valid;
  end if;
end;
$constraint$;

alter table public.cashfree_order_intents
  validate constraint cashfree_order_intents_tax_snapshot_ck;

create or replace function public.recruitos_cashfree_create_order_intent(
  p_tenant_id uuid, p_actor_id text, p_plan_version_id uuid, p_billing_interval text, p_idempotency_key text
) returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_plan public.plan_versions%rowtype;
  v_subtotal bigint;
  v_gst bigint;
  v_amount bigint;
  v_existing public.cashfree_order_intents%rowtype;
  v_order_id text;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception using errcode = '42501', message = 'Service role is required';
  end if;
  if p_tenant_id is null or p_plan_version_id is null
    or p_billing_interval is null or p_billing_interval not in ('monthly','annual')
    or p_idempotency_key is null or p_idempotency_key !~ '^[A-Za-z0-9._:-]{8,128}$' then
    raise exception 'Invalid Cashfree order intent' using errcode = '22023';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('ai-credit-ledger:' || p_tenant_id::text));
  perform public.recruitos_assert_subscription_owner(p_tenant_id, p_actor_id);

  select * into v_existing
  from public.cashfree_order_intents o
  where o.tenant_id = p_tenant_id and o.idempotency_key = p_idempotency_key
  for update;

  if found then
    if v_existing.actor_id <> p_actor_id
      or v_existing.plan_version_id <> p_plan_version_id
      or v_existing.billing_interval <> p_billing_interval then
      raise exception 'Cashfree order idempotency conflict' using errcode = '23505';
    end if;
    if v_existing.subtotal_paise is null
      or v_existing.gst_amount_paise is null
      or v_existing.gst_rate_basis_points is distinct from 1800
      or v_existing.amount_paise <> v_existing.subtotal_paise + v_existing.gst_amount_paise then
      raise exception 'Legacy Cashfree order has no immutable tax snapshot; start a new checkout' using errcode = '23514';
    end if;
    return pg_catalog.jsonb_build_object(
      'ok', true, 'duplicate', true, 'orderId', v_existing.order_id,
      'subtotalPaise', v_existing.subtotal_paise, 'gstAmountPaise', v_existing.gst_amount_paise,
      'gstRateBasisPoints', v_existing.gst_rate_basis_points,
      'amountPaise', v_existing.amount_paise, 'currency', v_existing.currency, 'status', v_existing.status
    );
  end if;

  select pv.* into v_plan
  from public.plan_versions pv
  join public.plans p on p.id = pv.plan_id
  where pv.id = p_plan_version_id
    and pv.status = 'published'
    and pv.is_public = true
    and pv.signup_enabled = true
    and pv.published_at is not null
    and length(pg_catalog.btrim(pv.display_name)) between 2 and 120
    and length(pg_catalog.btrim(pv.published_by)) between 3 and 320
    and length(pg_catalog.btrim(pv.publication_reason)) between 3 and 500
    and pv.published_at <= statement_timestamp()
    and p.status = 'active'
    and pv.effective_at <= statement_timestamp();

  if not found then
    raise exception 'Published signup-enabled plan version is unavailable' using errcode = 'P0002';
  end if;

  v_subtotal := case
    when p_billing_interval = 'monthly' then v_plan.monthly_price_paise
    else v_plan.annual_price_paise
  end;
  if v_subtotal is null or v_subtotal <= 0 or v_subtotal > 1000000000 then
    raise exception 'Plan price is not configured for this billing interval' using errcode = '23514';
  end if;

  -- Match the existing Billing UI's 18% GST calculation: round to whole INR,
  -- then store the result in integer paise.
  v_gst := (round(v_subtotal::numeric * 18 / 10000) * 100)::bigint;
  v_amount := v_subtotal + v_gst;
  if v_amount <= 0 or v_amount > 1000000000 then
    raise exception 'Tax-inclusive subscription amount exceeds the Cashfree order limit' using errcode = '23514';
  end if;

  v_order_id := 'rco_' || pg_catalog.gen_random_uuid()::text;
  insert into public.cashfree_order_intents (
    tenant_id, actor_id, order_id, plan_version_id, billing_interval,
    amount_paise, subtotal_paise, gst_amount_paise, gst_rate_basis_points, idempotency_key
  ) values (
    p_tenant_id, p_actor_id, v_order_id, p_plan_version_id, p_billing_interval,
    v_amount, v_subtotal, v_gst, 1800, p_idempotency_key
  ) returning * into v_existing;

  return pg_catalog.jsonb_build_object(
    'ok', true, 'duplicate', false, 'orderId', v_existing.order_id,
    'subtotalPaise', v_existing.subtotal_paise, 'gstAmountPaise', v_existing.gst_amount_paise,
    'gstRateBasisPoints', v_existing.gst_rate_basis_points,
    'amountPaise', v_existing.amount_paise, 'currency', v_existing.currency, 'status', v_existing.status
  );
end;
$$;

create or replace function public.recruitos_cashfree_resolve_webhook_order(p_order_id text)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_topup public.cashfree_ai_credit_topup_order_intents%rowtype;
  v_order public.cashfree_order_intents%rowtype;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception using errcode = '42501', message = 'Service role is required';
  end if;
  if p_order_id is null or length(pg_catalog.btrim(p_order_id)) not between 1 and 128 then
    raise exception 'Invalid Cashfree webhook order ID' using errcode = '22023';
  end if;

  select * into v_topup
  from public.cashfree_ai_credit_topup_order_intents o
  where o.order_id = p_order_id;
  if found then
    return pg_catalog.jsonb_build_object(
      'found', true, 'orderKind', 'ai_credit_topup', 'tenantId', v_topup.tenant_id,
      'orderId', v_topup.order_id, 'amountPaise', v_topup.amount_paise, 'currency', v_topup.currency,
      'providerOrderId', v_topup.provider_order_id, 'status', v_topup.status
    );
  end if;

  select * into v_order
  from public.cashfree_order_intents o
  where o.order_id = p_order_id;
  if not found then return pg_catalog.jsonb_build_object('found', false); end if;

  return pg_catalog.jsonb_build_object(
    'found', true, 'orderKind', 'subscription', 'tenantId', v_order.tenant_id,
    'actorId', v_order.actor_id, 'orderId', v_order.order_id,
    'amountPaise', v_order.amount_paise, 'subtotalPaise', v_order.subtotal_paise,
    'gstAmountPaise', v_order.gst_amount_paise, 'gstRateBasisPoints', v_order.gst_rate_basis_points,
    'currency', v_order.currency, 'providerOrderId', v_order.provider_order_id,
    'status', v_order.status, 'planVersionId', v_order.plan_version_id,
    'billingInterval', v_order.billing_interval
  );
end;
$$;

create or replace function public.recruitos_cashfree_read_order_status(
  p_tenant_id uuid, p_actor_id text, p_order_id text
) returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_subscription_order public.cashfree_order_intents%rowtype;
  v_topup_order public.cashfree_ai_credit_topup_order_intents%rowtype;
  v_subscription_found boolean := false;
  v_topup_found boolean := false;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception using errcode = '42501', message = 'Service role is required';
  end if;
  if p_tenant_id is null or p_actor_id is null or p_order_id is null
    or p_order_id !~ '^rco_[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' then
    raise exception 'Invalid Cashfree order status request' using errcode = '22023';
  end if;
  perform public.recruitos_assert_subscription_owner(p_tenant_id, p_actor_id);

  select * into v_subscription_order from public.cashfree_order_intents o
  where o.tenant_id = p_tenant_id and o.order_id = p_order_id;
  v_subscription_found := found;
  select * into v_topup_order from public.cashfree_ai_credit_topup_order_intents o
  where o.tenant_id = p_tenant_id and o.order_id = p_order_id;
  v_topup_found := found;

  if v_subscription_found and v_topup_found then
    raise exception 'Cashfree order identity is ambiguous across billing order kinds' using errcode = '23505';
  end if;
  if not v_subscription_found and not v_topup_found then
    return pg_catalog.jsonb_build_object('found', false);
  end if;

  if v_subscription_found then
    return pg_catalog.jsonb_build_object(
      'found', true, 'orderId', v_subscription_order.order_id, 'orderKind', 'subscription',
      'status', v_subscription_order.status, 'amountPaise', v_subscription_order.amount_paise,
      'subtotalPaise', v_subscription_order.subtotal_paise,
      'gstAmountPaise', v_subscription_order.gst_amount_paise,
      'gstRateBasisPoints', v_subscription_order.gst_rate_basis_points,
      'currency', v_subscription_order.currency, 'planVersionId', v_subscription_order.plan_version_id,
      'billingInterval', v_subscription_order.billing_interval, 'updatedAt', v_subscription_order.updated_at
    );
  end if;

  return pg_catalog.jsonb_build_object(
    'found', true, 'orderId', v_topup_order.order_id, 'orderKind', 'ai_credit_topup',
    'status', v_topup_order.status, 'amountPaise', v_topup_order.amount_paise,
    'currency', v_topup_order.currency, 'credits', v_topup_order.credits,
    'validityDays', v_topup_order.validity_days, 'updatedAt', v_topup_order.updated_at
  );
end;
$$;

create or replace function public.recruitos_guard_cashfree_subscription_tax_snapshot()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_order public.cashfree_order_intents%rowtype;
begin
  if new.event_type <> 'PAYMENT_SUCCESS' then return new; end if;

  select * into v_order
  from public.cashfree_order_intents o
  where o.tenant_id = new.tenant_id and o.order_id = new.order_id;

  -- AI top-up orders live in a separate table and keep their published package amount.
  if not found then return new; end if;

  if v_order.subtotal_paise is null
    or v_order.gst_amount_paise is null
    or v_order.gst_rate_basis_points is distinct from 1800
    or v_order.amount_paise <> v_order.subtotal_paise + v_order.gst_amount_paise
    or new.amount_paise is distinct from v_order.amount_paise
    or new.currency is distinct from v_order.currency then
    raise exception 'Cashfree subscription payment requires a matching immutable tax snapshot' using errcode = '23514';
  end if;

  return new;
end;
$$;

drop trigger if exists cashfree_subscription_tax_snapshot_guard on public.cashfree_webhook_events;
create trigger cashfree_subscription_tax_snapshot_guard
before insert on public.cashfree_webhook_events
for each row execute function public.recruitos_guard_cashfree_subscription_tax_snapshot();

revoke all on function public.recruitos_cashfree_create_order_intent(uuid,text,uuid,text,text)
  from public, anon, authenticated;
grant execute on function public.recruitos_cashfree_create_order_intent(uuid,text,uuid,text,text)
  to service_role;
revoke all on function public.recruitos_cashfree_resolve_webhook_order(text)
  from public, anon, authenticated;
grant execute on function public.recruitos_cashfree_resolve_webhook_order(text)
  to service_role;
revoke all on function public.recruitos_cashfree_read_order_status(uuid,text,text)
  from public, anon, authenticated;
grant execute on function public.recruitos_cashfree_read_order_status(uuid,text,text)
  to service_role;
revoke all on function public.recruitos_guard_cashfree_subscription_tax_snapshot()
  from public, anon, authenticated, service_role;

comment on column public.cashfree_order_intents.subtotal_paise is
  'Immutable published-plan subscription subtotal captured before Cashfree checkout; null only for legacy intents created before tax snapshots.';
comment on column public.cashfree_order_intents.gst_amount_paise is
  'Immutable 18% GST rounded to whole INR and stored in paise for the subscription order.';
comment on column public.cashfree_order_intents.gst_rate_basis_points is
  'Immutable subscription GST rate in basis points; current approved Billing UI rate is 1800 (18%).';

commit;
