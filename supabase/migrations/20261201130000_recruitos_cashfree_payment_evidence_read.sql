-- Read-only Owner projection of signed Cashfree subscription payments that still
-- need an immutable invoice/payment registry link. This never issues an invoice,
-- changes payment state, or grants AI credits.
begin;

create or replace function public.recruitos_billing_cashfree_payment_evidence_read(
  p_tenant_id uuid,
  p_actor_id text,
  p_limit integer
) returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_result jsonb;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception using errcode = '42501', message = 'Service role is required';
  end if;
  if p_tenant_id is null or p_actor_id is null
    or p_limit is null or p_limit not between 1 and 100 then
    raise exception using errcode = '22023', message = 'Invalid Cashfree payment evidence read';
  end if;

  perform public.recruitos_assert_subscription_owner(p_tenant_id, p_actor_id);

  with candidates as (
    select
      webhook_event.id as event_id,
      webhook_event.created_at as received_at,
      webhook_event.amount_paise,
      webhook_event.currency,
      order_intent.order_id,
      webhook_event.payment_id,
      order_intent.billing_interval,
      order_intent.subtotal_paise,
      order_intent.gst_amount_paise,
      order_intent.gst_rate_basis_points,
      order_intent.amount_paise as intent_amount_paise,
      payment.payment_reference,
      payment.provider_order_reference,
      payment.currency as registered_currency,
      payment.paid_amount_paise as registered_amount_paise,
      payment.gst_amount_paise as registered_gst_amount_paise,
      invoice.invoice_number
    from public.cashfree_webhook_events webhook_event
    join public.cashfree_order_intents order_intent
      on order_intent.tenant_id = webhook_event.tenant_id
     and order_intent.order_id = webhook_event.order_id
    left join public.billing_payments payment
      on payment.tenant_id = webhook_event.tenant_id
     and payment.provider_code = 'cashfree'
     and payment.payment_reference = webhook_event.payment_id
    left join public.billing_invoices invoice
      on invoice.tenant_id = payment.tenant_id
     and invoice.id = payment.invoice_id
    where webhook_event.tenant_id = p_tenant_id
      and webhook_event.event_type = 'PAYMENT_SUCCESS'
      and webhook_event.outcome = 'applied'
      and order_intent.status = 'paid'
      and order_intent.payment_id = webhook_event.payment_id
  ),
  classified as (
    select *,
      case
        when subtotal_paise is null
          or gst_amount_paise is null
          or gst_rate_basis_points is distinct from 1800
          or subtotal_paise <= 0
          or gst_amount_paise < 0
          or intent_amount_paise::numeric <> subtotal_paise::numeric + gst_amount_paise::numeric
          then 'tax_snapshot_invalid'
        when amount_paise <> intent_amount_paise or currency <> 'INR'
          then 'payment_amount_mismatch'
        when payment_reference is null
          then 'payment_registry_missing'
        when provider_order_reference is distinct from order_id
          or registered_currency is distinct from currency
          or registered_amount_paise is distinct from amount_paise
          or registered_gst_amount_paise is distinct from gst_amount_paise
          then 'payment_registry_conflict'
        else null
      end as attention_reason
    from candidates
  ),
  page as (
    select *
    from classified
    where attention_reason is not null
    order by received_at desc, event_id desc
    limit p_limit + 1
  ),
  display as (
    select *
    from page
    order by received_at desc, event_id desc
    limit p_limit
  )
  select pg_catalog.jsonb_build_object(
    'events',
    coalesce((
      select pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'invoiceNumber', invoice_number,
          'billingInterval', billing_interval,
          'subtotalPaise', case when attention_reason = 'tax_snapshot_invalid' then null else subtotal_paise end,
          'gstAmountPaise', case when attention_reason = 'tax_snapshot_invalid' then null else gst_amount_paise end,
          'expectedAmountPaise', case when attention_reason = 'tax_snapshot_invalid' then null else intent_amount_paise end,
          'amountPaise', amount_paise,
          'currency', currency,
          'receivedAt', received_at,
          'outcome', case when attention_reason = 'payment_registry_missing' then 'unregistered' else 'conflict' end,
          'reason', attention_reason
        ) order by received_at desc, event_id desc
      )
      from display
    ), '[]'::jsonb),
    'truncated', (select count(*) > p_limit from page)
  ) into v_result;

  return v_result;
end;
$$;

revoke all on function public.recruitos_billing_cashfree_payment_evidence_read(uuid, text, integer)
  from public, anon, authenticated;
grant execute on function public.recruitos_billing_cashfree_payment_evidence_read(uuid, text, integer)
  to service_role;

comment on function public.recruitos_billing_cashfree_payment_evidence_read(uuid, text, integer) is
  'Read-only, current-Owner-authorized and tenant-pinned projection of applied Cashfree subscription payment evidence not yet exactly reconciled to the immutable invoice/payment registry. Returns no provider IDs, tenant/actor IDs, idempotency keys or raw payload hashes.';

commit;
