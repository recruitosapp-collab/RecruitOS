-- Read-only, tenant-scoped Cashfree order status projection.
-- Source-only migration: replay only in disposable PostgreSQL after billing lifecycle/top-up migrations.
-- Payment state remains authoritative only when the signed webhook RPC commits it.
do $migration$
begin
  if pg_catalog.to_regclass('public.cashfree_order_intents') is null
    or pg_catalog.to_regclass('public.cashfree_ai_credit_topup_order_intents') is null
    or pg_catalog.to_regprocedure('public.recruitos_assert_subscription_owner(uuid,text)') is null then
    raise exception 'Apply Cashfree subscription/top-up lifecycle migrations before order-status read projection';
  end if;
end;
$migration$;

create or replace function public.recruitos_cashfree_read_order_status(p_tenant_id uuid, p_actor_id text, p_order_id text)
returns jsonb language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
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
revoke all on function public.recruitos_cashfree_read_order_status(uuid,text,text) from public, anon, authenticated, service_role;
grant execute on function public.recruitos_cashfree_read_order_status(uuid,text,text) to service_role;
comment on function public.recruitos_cashfree_read_order_status(uuid,text,text) is
  'Owner-authorized tenant-scoped read-only projection of subscription or AI top-up order status. Only signed webhook settlement RPCs change payment state.';
