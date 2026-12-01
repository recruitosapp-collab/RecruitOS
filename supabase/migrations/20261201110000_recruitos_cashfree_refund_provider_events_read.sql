-- Tenant-owner read projection for restricted Cashfree refund webhook evidence.
-- Source-only migration. Do not apply to Production or shared Preview.
-- The provider evidence table intentionally has no direct table grants; this RPC is the only read path.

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
      event.id,
      event.event_kind,
      event.provider_status,
      event.amount_paise,
      event.currency,
      event.event_time,
      event.outcome,
      event.received_at,
      row_number() over (
        order by event.event_time desc, event.received_at desc, event.id desc
      ) as row_number,
      count(*) over () as total_count
    from public.billing_refund_provider_events event
    where event.tenant_id = p_tenant_id
      and event.invoice_id = p_invoice_id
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
