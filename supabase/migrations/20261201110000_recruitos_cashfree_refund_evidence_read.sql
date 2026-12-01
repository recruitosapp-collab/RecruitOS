-- Owner-authorized, read-only projection of pending/conflicting Cashfree refund evidence.
-- Source-only migration. Do not apply to Production or shared Preview.
-- Provider references and raw payload hashes are intentionally not returned.

begin;

create or replace function public.recruitos_billing_refund_provider_evidence_read(
  p_tenant_id uuid,
  p_actor_id text,
  p_limit integer default 50
) returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_result jsonb;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Service role is required' using errcode = '42501';
  end if;

  if p_tenant_id is null
    or p_actor_id is null
    or length(btrim(p_actor_id)) not between 1 and 128
    or p_limit is null
    or p_limit not between 1 and 100 then
    raise exception 'Invalid refund evidence read scope' using errcode = '22023';
  end if;

  -- Re-check current Owner membership inside the same read transaction.
  perform public.recruitos_assert_subscription_owner(p_tenant_id, p_actor_id);

  with scoped as (
    select
      provider.id as sort_id,
      invoice.invoice_number,
      provider.provider_status,
      provider.outcome,
      provider.amount_paise,
      provider.currency,
      provider.event_time,
      provider.received_at
    from public.billing_refund_provider_events provider
    join public.billing_invoices invoice
      on invoice.tenant_id = provider.tenant_id
     and invoice.id = provider.invoice_id
    where provider.tenant_id = p_tenant_id
      and provider.outcome in ('pending', 'conflict')
    order by provider.received_at desc, provider.id desc
    limit p_limit + 1
  ),
  numbered as (
    select
      scoped.*,
      row_number() over (order by scoped.received_at desc, scoped.sort_id desc) as row_no
    from scoped
  )
  select pg_catalog.jsonb_build_object(
    'events',
    coalesce(
      pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'invoiceNumber', numbered.invoice_number,
          'providerStatus', numbered.provider_status,
          'outcome', numbered.outcome,
          'amountPaise', numbered.amount_paise,
          'currency', numbered.currency,
          'eventTime', numbered.event_time,
          'receivedAt', numbered.received_at
        ) order by numbered.row_no
      ) filter (where numbered.row_no <= p_limit),
      '[]'::jsonb
    ),
    'truncated',
    pg_catalog.count(*) > p_limit
  )
  into v_result
  from numbered;

  return coalesce(v_result, pg_catalog.jsonb_build_object('events', '[]'::jsonb, 'truncated', false));
end;
$$;

revoke all on function public.recruitos_billing_refund_provider_evidence_read(uuid, text, integer)
  from public, anon, authenticated;
grant execute on function public.recruitos_billing_refund_provider_evidence_read(uuid, text, integer)
  to service_role;

comment on function public.recruitos_billing_refund_provider_evidence_read(uuid, text, integer) is
  'Service-role transport for a current-Owner-authorized, tenant-pinned read-only projection of pending/conflicting Cashfree refund evidence. Never returns provider references, tenant/actor IDs or payload hashes.';

commit;
