-- Tenant-owner read projection for restricted Cashfree refund provider evidence.
-- Source-only migration. Do not apply to Production or shared Preview.
-- The provider evidence table intentionally has no direct table grants; this RPC is the only read path.

do $migration$
begin
  if pg_catalog.to_regclass('public.billing_refund_provider_events') is null
    or pg_catalog.to_regclass('public.billing_invoices') is null
    or pg_catalog.to_regprocedure('public.recruitos_assert_subscription_owner(uuid,text)') is null then
    raise exception 'Apply Cashfree refund reconciliation, invoice registry and Owner assertion migrations first';
  end if;
end;
$migration$;

create or replace function public.recruitos_billing_refund_provider_events_read(
  p_tenant_id uuid,
  p_actor_id uuid,
  p_invoice_id uuid,
  p_limit integer default 50
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_events jsonb := '[]'::jsonb;
  v_truncated boolean := false;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception using errcode = '42501', message = 'Service role is required';
  end if;
  if p_tenant_id is null or p_actor_id is null or p_invoice_id is null
     or p_limit is null or p_limit < 1 or p_limit > 100 then
    raise exception using errcode = '22023', message = 'Invalid refund provider event read request';
  end if;

  perform public.recruitos_assert_subscription_owner(p_tenant_id, p_actor_id::text);

  if not exists (
    select 1
    from public.billing_invoices invoice
    where invoice.tenant_id = p_tenant_id and invoice.id = p_invoice_id
  ) then
    raise exception using errcode = 'P0002', message = 'Issued invoice was not found';
  end if;

  with page as (
    select
      provider_event.id,
      provider_event.event_kind,
      provider_event.provider_status,
      provider_event.amount_paise,
      provider_event.currency,
      provider_event.event_time,
      provider_event.outcome,
      provider_event.received_at,
      row_number() over (
        order by provider_event.event_time desc, provider_event.received_at desc, provider_event.id desc
      ) as row_number,
      count(*) over () as total_count
    from public.billing_refund_provider_events provider_event
    where provider_event.tenant_id = p_tenant_id
      and provider_event.invoice_id = p_invoice_id
  )
  select
    coalesce(jsonb_agg(jsonb_build_object(
      'id', page.id,
      'eventKind', page.event_kind,
      'providerStatus', page.provider_status,
      'amountPaise', page.amount_paise,
      'currency', page.currency,
      'eventTime', page.event_time,
      'outcome', page.outcome,
      'receivedAt', page.received_at
    ) order by page.row_number) filter (where page.row_number <= p_limit), '[]'::jsonb),
    coalesce(bool_or(page.total_count > p_limit), false)
  into v_events, v_truncated
  from page;

  return jsonb_build_object('events', v_events, 'truncated', v_truncated);
end;
$$;

revoke all on function public.recruitos_billing_refund_provider_events_read(uuid, uuid, uuid, integer)
  from public, anon, authenticated;
grant execute on function public.recruitos_billing_refund_provider_events_read(uuid, uuid, uuid, integer)
  to service_role;

comment on function public.recruitos_billing_refund_provider_events_read(uuid, uuid, uuid, integer) is
  'Current tenant Owner-only, invoice-scoped read projection for restricted Cashfree refund provider evidence. Returns no provider IDs, order/payment references, payload hash or raw payload.';
