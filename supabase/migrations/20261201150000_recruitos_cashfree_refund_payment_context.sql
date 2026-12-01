-- Atomically prepare a Cashfree refund from one exactly reconciled, signed payment.
-- Source-only migration. Do not apply to Production or shared Preview.
-- The function verifies the applied PAYMENT_SUCCESS webhook, immutable invoice/payment
-- registry facts, cross-tenant uniqueness and the provider's six-month refund window.
-- It registers the immutable refund-account snapshot in the same transaction.

begin;

create or replace function public.recruitos_prepare_cashfree_refund(
  p_tenant_id uuid,
  p_actor_id text,
  p_invoice_id uuid,
  p_requested_amount_paise bigint default null
) returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_actor_id uuid;
  v_match_count integer := 0;
  v_global_payment_count integer := 0;
  v_global_order_count integer := 0;
  v_payment public.billing_payments%rowtype;
  v_invoice public.billing_invoices%rowtype;
  v_order public.cashfree_order_intents%rowtype;
  v_account public.billing_refund_accounts%rowtype;
  v_inserted integer := 0;
  v_now timestamptz := pg_catalog.clock_timestamp();
  v_window_eligible boolean := false;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception using errcode = '42501', message = 'Service role is required';
  end if;

  if p_tenant_id is null
     or p_actor_id is null
     or p_actor_id !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
     or p_invoice_id is null
     or (p_requested_amount_paise is not null and (p_requested_amount_paise < 1 or p_requested_amount_paise > 9007199254740991)) then
    raise exception using errcode = '22023', message = 'Invalid Cashfree refund preparation scope';
  end if;

  v_actor_id := p_actor_id::uuid;
  perform public.recruitos_assert_subscription_owner(p_tenant_id, v_actor_id::text);

  select count(*)::integer
    into v_match_count
  from public.billing_payments payment
  join public.billing_invoices invoice
    on invoice.tenant_id = payment.tenant_id
   and invoice.id = payment.invoice_id
  join public.cashfree_order_intents order_intent
    on order_intent.tenant_id = payment.tenant_id
   and order_intent.order_id = payment.provider_order_reference
   and order_intent.payment_id = payment.payment_reference
  where payment.tenant_id = p_tenant_id
    and payment.invoice_id = p_invoice_id
    and payment.provider_code = 'cashfree'
    and payment.currency = 'INR'
    and payment.payment_reference ~ '^[0-9]{1,32}$'
    and payment.provider_order_reference ~ '^rco_[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
    and invoice.currency = 'INR'
    and invoice.total_amount_paise = payment.paid_amount_paise
    and invoice.subtotal_paise = order_intent.subtotal_paise
    and invoice.gst_amount_paise = payment.gst_amount_paise
    and payment.paid_amount_paise = order_intent.amount_paise
    and payment.gst_amount_paise = order_intent.gst_amount_paise
    and order_intent.gst_rate_basis_points = 1800
    and order_intent.status = 'paid'
    and exists (
      select 1
      from public.cashfree_webhook_events webhook_event
      where webhook_event.tenant_id = payment.tenant_id
        and webhook_event.order_id = order_intent.order_id
        and webhook_event.payment_id = payment.payment_reference
        and webhook_event.event_type = 'PAYMENT_SUCCESS'
        and webhook_event.outcome = 'applied'
        and webhook_event.amount_paise = payment.paid_amount_paise
        and webhook_event.currency = 'INR'
    );

  if v_match_count = 0 then
    return pg_catalog.jsonb_build_object('found', false, 'reason', 'payment_not_exactly_reconciled');
  end if;
  if v_match_count <> 1 then
    raise exception using errcode = '23505', message = 'Invoice has an ambiguous Cashfree payment mapping';
  end if;

  select payment.*
    into v_payment
  from public.billing_payments payment
  join public.billing_invoices invoice
    on invoice.tenant_id = payment.tenant_id
   and invoice.id = payment.invoice_id
  join public.cashfree_order_intents order_intent
    on order_intent.tenant_id = payment.tenant_id
   and order_intent.order_id = payment.provider_order_reference
   and order_intent.payment_id = payment.payment_reference
  where payment.tenant_id = p_tenant_id
    and payment.invoice_id = p_invoice_id
    and payment.provider_code = 'cashfree'
    and payment.currency = 'INR'
    and payment.payment_reference ~ '^[0-9]{1,32}$'
    and payment.provider_order_reference ~ '^rco_[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
    and invoice.currency = 'INR'
    and invoice.total_amount_paise = payment.paid_amount_paise
    and invoice.subtotal_paise = order_intent.subtotal_paise
    and invoice.gst_amount_paise = payment.gst_amount_paise
    and payment.paid_amount_paise = order_intent.amount_paise
    and payment.gst_amount_paise = order_intent.gst_amount_paise
    and order_intent.gst_rate_basis_points = 1800
    and order_intent.status = 'paid'
    and exists (
      select 1
      from public.cashfree_webhook_events webhook_event
      where webhook_event.tenant_id = payment.tenant_id
        and webhook_event.order_id = order_intent.order_id
        and webhook_event.payment_id = payment.payment_reference
        and webhook_event.event_type = 'PAYMENT_SUCCESS'
        and webhook_event.outcome = 'applied'
        and webhook_event.amount_paise = payment.paid_amount_paise
        and webhook_event.currency = 'INR'
    )
  for key share of payment;

  select invoice.*
    into v_invoice
  from public.billing_invoices invoice
  where invoice.tenant_id = p_tenant_id
    and invoice.id = p_invoice_id
  for key share;

  if not found then
    return pg_catalog.jsonb_build_object('found', false, 'reason', 'invoice_not_found');
  end if;

  if p_requested_amount_paise is not null and p_requested_amount_paise > v_payment.paid_amount_paise then
    return pg_catalog.jsonb_build_object(
      'found', true,
      'eligible', false,
      'reason', 'refund_amount_exceeds_payment',
      'invoiceId', p_invoice_id,
      'invoiceNumber', v_invoice.invoice_number
    );
  end if;

  select order_intent.*
    into v_order
  from public.cashfree_order_intents order_intent
  where order_intent.tenant_id = p_tenant_id
    and order_intent.order_id = v_payment.provider_order_reference
    and order_intent.payment_id = v_payment.payment_reference
    and order_intent.status = 'paid'
  for key share;

  if not found
     or v_order.amount_paise is distinct from v_payment.paid_amount_paise
     or v_order.gst_amount_paise is distinct from v_payment.gst_amount_paise then
    return pg_catalog.jsonb_build_object('found', false, 'reason', 'payment_not_exactly_reconciled');
  end if;

  select count(*)::integer
    into v_global_payment_count
  from public.billing_payments payment
  where payment.provider_code = 'cashfree'
    and payment.provider_order_reference = v_payment.provider_order_reference
    and payment.payment_reference = v_payment.payment_reference;

  select count(*)::integer
    into v_global_order_count
  from public.cashfree_order_intents order_intent
  where order_intent.order_id = v_payment.provider_order_reference
    and order_intent.payment_id = v_payment.payment_reference
    and order_intent.status = 'paid';

  if v_global_payment_count <> 1 or v_global_order_count <> 1 then
    raise exception using errcode = '23505', message = 'Cashfree refund payment identity is ambiguous across tenants';
  end if;

  v_window_eligible := v_payment.paid_at <= v_now
    and v_payment.paid_at >= v_now - interval '6 months';
  if not v_window_eligible then
    return pg_catalog.jsonb_build_object(
      'found', true,
      'eligible', false,
      'reason', 'outside_provider_refund_window',
      'invoiceId', p_invoice_id,
      'invoiceNumber', v_invoice.invoice_number,
      'paidAt', v_payment.paid_at
    );
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
    'billing-refund-account:' || p_tenant_id::text || ':' || p_invoice_id::text || ':' || v_payment.payment_reference, 0
  ));

  insert into public.billing_refund_accounts (
    tenant_id, invoice_id, payment_reference, currency,
    paid_amount_paise, gst_amount_paise, registered_by
  ) values (
    p_tenant_id, p_invoice_id, v_payment.payment_reference, 'INR',
    v_payment.paid_amount_paise, v_payment.gst_amount_paise, v_actor_id
  ) on conflict (tenant_id, invoice_id, payment_reference) do nothing;
  get diagnostics v_inserted = row_count;

  select * into v_account
  from public.billing_refund_accounts
  where tenant_id = p_tenant_id
    and invoice_id = p_invoice_id
    and payment_reference = v_payment.payment_reference
  for update;

  if not found
     or v_account.currency is distinct from 'INR'
     or v_account.paid_amount_paise is distinct from v_payment.paid_amount_paise
     or v_account.gst_amount_paise is distinct from v_payment.gst_amount_paise then
    raise exception using errcode = '23514', message = 'Refund account does not match the verified payment snapshot';
  end if;

  return pg_catalog.jsonb_build_object(
    'found', true,
    'eligible', true,
    'invoiceId', p_invoice_id,
    'invoiceNumber', v_invoice.invoice_number,
    'paymentReference', v_payment.payment_reference,
    'providerOrderReference', v_payment.provider_order_reference,
    'paidAmountPaise', v_payment.paid_amount_paise,
    'gstAmountPaise', v_payment.gst_amount_paise,
    'paidAt', v_payment.paid_at,
    'refundAccountDuplicate', v_inserted = 0
  );
end;
$$;

revoke all on function public.recruitos_prepare_cashfree_refund(uuid, text, uuid, bigint)
  from public, anon, authenticated, service_role;
grant execute on function public.recruitos_prepare_cashfree_refund(uuid, text, uuid, bigint)
  to service_role;

comment on function public.recruitos_prepare_cashfree_refund(uuid, text, uuid, bigint) is
  'Atomically prepares a tenant-scoped refund account only from one exactly reconciled, signed Cashfree PAYMENT_SUCCESS and immutable invoice/payment snapshot. Enforces cross-tenant provider identity uniqueness and the six-month refund window. No provider request is performed.';

commit;

    and invoice.currency = 'INR'
    and invoice.total_amount_paise = payment.paid_amount_paise
    and invoice.subtotal_paise = order_intent.subtotal_paise
    and invoice.gst_amount_paise = payment.gst_amount_paise
    and payment.paid_amount_paise = order_intent.amount_paise
    and payment.gst_amount_paise = order_intent.gst_amount_paise
    and order_intent.gst_rate_basis_points = 1800
    and order_intent.status = 'paid'
    and exists (
      select 1
      from public.cashfree_webhook_events webhook_event
      where webhook_event.tenant_id = payment.tenant_id
        and webhook_event.order_id = order_intent.order_id
        and webhook_event.payment_id = payment.payment_reference
        and webhook_event.event_type = 'PAYMENT_SUCCESS'
        and webhook_event.outcome = 'applied'
        and webhook_event.amount_paise = payment.paid_amount_paise
        and webhook_event.currency = 'INR'
    );

  if v_match_count = 0 then
    return pg_catalog.jsonb_build_object('found', false, 'reason', 'payment_not_exactly_reconciled');
  end if;
  if v_match_count <> 1 then
    raise exception using errcode = '23505', message = 'Invoice has an ambiguous Cashfree payment mapping';
  end if;

  select payment.*
    into v_payment
  from public.billing_payments payment
  join public.billing_invoices invoice
    on invoice.tenant_id = payment.tenant_id
   and invoice.id = payment.invoice_id
  join public.cashfree_order_intents order_intent
    on order_intent.tenant_id = payment.tenant_id
   and order_intent.order_id = payment.provider_order_reference
   and order_intent.payment_id = payment.payment_reference
  where payment.tenant_id = p_tenant_id
    and payment.invoice_id = p_invoice_id
    and payment.provider_code = 'cashfree'
    and payment.currency = 'INR'
    and payment.payment_reference ~ '^[0-9]{1,32}$'
    and payment.provider_order_reference ~ '^rco_[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
    and invoice.currency = 'INR'
    and invoice.total_amount_paise = payment.paid_amount_paise
    and invoice.subtotal_paise = order_intent.subtotal_paise
    and invoice.gst_amount_paise = payment.gst_amount_paise
    and payment.paid_amount_paise = order_intent.amount_paise
    and payment.gst_amount_paise = order_intent.gst_amount_paise
    and order_intent.gst_rate_basis_points = 1800
    and order_intent.status = 'paid'
    and exists (
      select 1
      from public.cashfree_webhook_events webhook_event
      where webhook_event.tenant_id = payment.tenant_id
        and webhook_event.order_id = order_intent.order_id
        and webhook_event.payment_id = payment.payment_reference
        and webhook_event.event_type = 'PAYMENT_SUCCESS'
        and webhook_event.outcome = 'applied'
        and webhook_event.amount_paise = payment.paid_amount_paise
        and webhook_event.currency = 'INR'
    )
  for key share of payment;

  select invoice.*
    into v_invoice
  from public.billing_invoices invoice
  where invoice.tenant_id = p_tenant_id
    and invoice.id = p_invoice_id
  for key share;

  if p_requested_amount_paise is not null and p_requested_amount_paise > v_payment.paid_amount_paise then
    return pg_catalog.jsonb_build_object(
      'found', true,
      'eligible', false,
      'reason', 'refund_amount_exceeds_payment',
      'invoiceId', p_invoice_id,
      'invoiceNumber', v_invoice.invoice_number
    );
  end if;

  select order_intent.*
    into v_order
  from public.cashfree_order_intents order_intent
  where order_intent.tenant_id = p_tenant_id
    and order_intent.order_id = v_payment.provider_order_reference
    and order_intent.payment_id = v_payment.payment_reference
    and order_intent.status = 'paid'
  for key share;

  select count(*)::integer
    into v_global_payment_count
  from public.billing_payments payment
  where payment.provider_code = 'cashfree'
    and payment.provider_order_reference = v_payment.provider_order_reference
    and payment.payment_reference = v_payment.payment_reference;

  select count(*)::integer
    into v_global_order_count
  from public.cashfree_order_intents order_intent
  where order_intent.order_id = v_payment.provider_order_reference
    and order_intent.payment_id = v_payment.payment_reference
    and order_intent.status = 'paid';

  if v_global_payment_count <> 1 or v_global_order_count <> 1 then
    raise exception using errcode = '23505', message = 'Cashfree refund payment identity is ambiguous across tenants';
  end if;

  v_window_eligible := v_payment.paid_at <= v_now
    and v_payment.paid_at >= v_now - interval '6 months';
  if not v_window_eligible then
    return pg_catalog.jsonb_build_object(
      'found', true,
      'eligible', false,
      'reason', 'outside_provider_refund_window',
      'invoiceId', p_invoice_id,
      'invoiceNumber', v_invoice.invoice_number,
      'paidAt', v_payment.paid_at
    );
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
    'billing-refund-account:' || p_tenant_id::text || ':' || p_invoice_id::text || ':' || v_payment.payment_reference, 0
  ));

  insert into public.billing_refund_accounts (
    tenant_id, invoice_id, payment_reference, currency,
    paid_amount_paise, gst_amount_paise, registered_by
  ) values (
    p_tenant_id, p_invoice_id, v_payment.payment_reference, 'INR',
    v_payment.paid_amount_paise, v_payment.gst_amount_paise, v_actor_id
  ) on conflict (tenant_id, invoice_id, payment_reference) do nothing;
  get diagnostics v_inserted = row_count;

  select * into v_account
  from public.billing_refund_accounts
  where tenant_id = p_tenant_id
    and invoice_id = p_invoice_id
    and payment_reference = v_payment.payment_reference
  for update;

  if not found
     or v_account.currency is distinct from 'INR'
     or v_account.paid_amount_paise is distinct from v_payment.paid_amount_paise
     or v_account.gst_amount_paise is distinct from v_payment.gst_amount_paise then
    raise exception using errcode = '23514', message = 'Refund account does not match the verified payment snapshot';
  end if;

  return pg_catalog.jsonb_build_object(
    'found', true,
    'eligible', true,
    'invoiceId', p_invoice_id,
    'invoiceNumber', v_invoice.invoice_number,
    'paymentReference', v_payment.payment_reference,
    'providerOrderReference', v_payment.provider_order_reference,
    'paidAmountPaise', v_payment.paid_amount_paise,
    'gstAmountPaise', v_payment.gst_amount_paise,
    'paidAt', v_payment.paid_at,
    'refundAccountDuplicate', v_inserted = 0
  );
end;
$$;

revoke all on function public.recruitos_prepare_cashfree_refund(uuid, text, uuid, bigint)
  from public, anon, authenticated, service_role;
grant execute on function public.recruitos_prepare_cashfree_refund(uuid, text, uuid, bigint)
  to service_role;

comment on function public.recruitos_prepare_cashfree_refund(uuid, text, uuid, bigint) is
  'Atomically prepares a tenant-scoped refund account only from one exactly reconciled, signed Cashfree PAYMENT_SUCCESS and immutable invoice/payment snapshot. Enforces cross-tenant provider identity uniqueness and the six-month refund window. No provider request is performed.';

commit;

    and invoice.currency = 'INR'
    and invoice.total_amount_paise = payment.paid_amount_paise
    and invoice.subtotal_paise = order_intent.subtotal_paise
    and invoice.gst_amount_paise = payment.gst_amount_paise
    and payment.paid_amount_paise = order_intent.amount_paise
    and payment.gst_amount_paise = order_intent.gst_amount_paise
    and order_intent.gst_rate_basis_points = 1800
    and order_intent.status = 'paid'
    and exists (
      select 1
      from public.cashfree_webhook_events webhook_event
      where webhook_event.tenant_id = payment.tenant_id
        and webhook_event.order_id = order_intent.order_id
        and webhook_event.payment_id = payment.payment_reference
        and webhook_event.event_type = 'PAYMENT_SUCCESS'
        and webhook_event.outcome = 'applied'
        and webhook_event.amount_paise = payment.paid_amount_paise
        and webhook_event.currency = 'INR'
    )
  for key share of payment;

  select invoice.*
    into v_invoice
  from public.billing_invoices invoice
  where invoice.tenant_id = p_tenant_id
    and invoice.id = p_invoice_id
  for key share;

  if p_requested_amount_paise is not null and p_requested_amount_paise > v_payment.paid_amount_paise then
    return pg_catalog.jsonb_build_object(
      'found', true,
      'eligible', false,
      'reason', 'refund_amount_exceeds_payment',
      'invoiceId', p_invoice_id,
      'invoiceNumber', v_invoice.invoice_number
    );
  end if;

  select order_intent.*
    into v_order
  from public.cashfree_order_intents order_intent
  where order_intent.tenant_id = p_tenant_id
    and order_intent.order_id = v_payment.provider_order_reference
    and order_intent.payment_id = v_payment.payment_reference
    and order_intent.status = 'paid'
  for key share;

  select count(*)::integer
    into v_global_payment_count
  from public.billing_payments payment
  where payment.provider_code = 'cashfree'
    and payment.provider_order_reference = v_payment.provider_order_reference
    and payment.payment_reference = v_payment.payment_reference;

  select count(*)::integer
    into v_global_order_count
  from public.cashfree_order_intents order_intent
  where order_intent.order_id = v_payment.provider_order_reference
    and order_intent.payment_id = v_payment.payment_reference
    and order_intent.status = 'paid';

  if v_global_payment_count <> 1 or v_global_order_count <> 1 then
    raise exception using errcode = '23505', message = 'Cashfree refund payment identity is ambiguous across tenants';
  end if;

  v_window_eligible := v_payment.paid_at <= v_now
    and v_payment.paid_at >= v_now - interval '6 months';
  if not v_window_eligible then
    return pg_catalog.jsonb_build_object(
      'found', true,
      'eligible', false,
      'reason', 'outside_provider_refund_window',
      'invoiceId', p_invoice_id,
      'invoiceNumber', v_invoice.invoice_number,
      'paidAt', v_payment.paid_at
    );
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
    'billing-refund-account:' || p_tenant_id::text || ':' || p_invoice_id::text || ':' || v_payment.payment_reference, 0
  ));

  insert into public.billing_refund_accounts (
    tenant_id, invoice_id, payment_reference, currency,
    paid_amount_paise, gst_amount_paise, registered_by
  ) values (
    p_tenant_id, p_invoice_id, v_payment.payment_reference, 'INR',
    v_payment.paid_amount_paise, v_payment.gst_amount_paise, v_actor_id
  ) on conflict (tenant_id, invoice_id, payment_reference) do nothing;
  get diagnostics v_inserted = row_count;

  select * into v_account
  from public.billing_refund_accounts
  where tenant_id = p_tenant_id
    and invoice_id = p_invoice_id
    and payment_reference = v_payment.payment_reference
  for update;

  if not found
     or v_account.currency is distinct from 'INR'
     or v_account.paid_amount_paise is distinct from v_payment.paid_amount_paise
     or v_account.gst_amount_paise is distinct from v_payment.gst_amount_paise then
    raise exception using errcode = '23514', message = 'Refund account does not match the verified payment snapshot';
  end if;

  return pg_catalog.jsonb_build_object(
    'found', true,
    'eligible', true,
    'invoiceId', p_invoice_id,
    'invoiceNumber', v_invoice.invoice_number,
    'paymentReference', v_payment.payment_reference,
    'providerOrderReference', v_payment.provider_order_reference,
    'paidAmountPaise', v_payment.paid_amount_paise,
    'gstAmountPaise', v_payment.gst_amount_paise,
    'paidAt', v_payment.paid_at,
    'refundAccountDuplicate', v_inserted = 0
  );
end;
$$;

revoke all on function public.recruitos_prepare_cashfree_refund(uuid, text, uuid, bigint)
  from public, anon, authenticated, service_role;
grant execute on function public.recruitos_prepare_cashfree_refund(uuid, text, uuid, bigint)
  to service_role;

comment on function public.recruitos_prepare_cashfree_refund(uuid, text, uuid, bigint) is
  'Atomically prepares a tenant-scoped refund account only from one exactly reconciled, signed Cashfree PAYMENT_SUCCESS and immutable invoice/payment snapshot. Enforces cross-tenant provider identity uniqueness and the six-month refund window. No provider request is performed.';

commit;
