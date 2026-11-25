create or replace function public.recruitos_add_cashfree_pending_payment(
  p_tenant_id uuid,
  p_pending_payment jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_payload jsonb;
  v_billing jsonb;
  v_pending jsonb;
  v_order_id text;
begin
  if p_tenant_id is null
     or jsonb_typeof(p_pending_payment) <> 'object'
     or coalesce(p_pending_payment->>'orderId', '') = ''
     or length(p_pending_payment->>'orderId') > 45
     or p_pending_payment->>'status' <> 'pending'
     or coalesce(p_pending_payment->>'paymentSessionId', '') = '' then
    raise exception 'Invalid Cashfree pending payment';
  end if;

  insert into public.workspace_stores (tenant_id, store_key, payload, updated_at)
  values (p_tenant_id, 'settings', '{}'::jsonb, now())
  on conflict (tenant_id, store_key) do nothing;

  select payload into v_payload
  from public.workspace_stores
  where tenant_id = p_tenant_id and store_key = 'settings'
  for update;

  if jsonb_typeof(v_payload) <> 'object' then
    raise exception 'Workspace settings store is invalid';
  end if;

  v_billing := coalesce(v_payload->'billing', '{}'::jsonb);
  v_pending := coalesce(v_billing->'pendingPayments', '[]'::jsonb);
  if jsonb_typeof(v_pending) <> 'array' then
    raise exception 'Workspace pending payments store is invalid';
  end if;

  v_order_id := p_pending_payment->>'orderId';
  if exists (
    select 1
    from jsonb_array_elements(v_pending) item
    where item->>'orderId' = v_order_id
  ) then
    return jsonb_build_object('created', false, 'duplicate', true);
  end if;

  v_billing := jsonb_set(v_billing, '{pendingPayments}', v_pending || jsonb_build_array(p_pending_payment), true);
  v_payload := jsonb_set(v_payload, '{billing}', v_billing, true);

  update public.workspace_stores
  set payload = v_payload, updated_at = now()
  where tenant_id = p_tenant_id and store_key = 'settings';

  return jsonb_build_object('created', true, 'duplicate', false);
end;
$$;

create or replace function public.recruitos_finalize_cashfree_payment(
  p_tenant_id uuid,
  p_order_id text,
  p_payment_reference text,
  p_paid_at timestamptz,
  p_subscription jsonb,
  p_invoice jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_payload jsonb;
  v_billing jsonb;
  v_pending jsonb;
  v_updated_pending jsonb;
  v_invoice_list jsonb;
  v_payment jsonb;
  v_found boolean := false;
  v_already_paid boolean := false;
begin
  if p_tenant_id is null
     or coalesce(trim(p_order_id), '') = ''
     or length(p_order_id) > 45
     or coalesce(trim(p_payment_reference), '') = ''
     or length(p_payment_reference) > 200
     or p_paid_at is null
     or jsonb_typeof(p_subscription) <> 'object'
     or jsonb_typeof(p_invoice) <> 'object'
     or p_invoice->>'status' <> 'paid' then
    raise exception 'Invalid Cashfree payment finalization';
  end if;

  select payload into v_payload
  from public.workspace_stores
  where tenant_id = p_tenant_id and store_key = 'settings'
  for update;

  if not found or jsonb_typeof(v_payload) <> 'object' then
    raise exception 'Workspace settings store is unavailable';
  end if;

  v_billing := coalesce(v_payload->'billing', '{}'::jsonb);
  v_pending := coalesce(v_billing->'pendingPayments', '[]'::jsonb);
  if jsonb_typeof(v_pending) <> 'array' then
    raise exception 'Workspace pending payments store is invalid';
  end if;

  select item into v_payment
  from jsonb_array_elements(v_pending) item
  where item->>'orderId' = p_order_id
  limit 1;

  if v_payment is null then
    raise exception 'Cashfree checkout order was not found';
  end if;

  if v_payment->>'status' = 'paid' then
    return jsonb_build_object('alreadyPaid', true, 'subscription', v_billing->'subscription');
  end if;

  if v_payment->>'status' <> 'pending' then
    raise exception 'Cashfree checkout order is not pending';
  end if;

  select coalesce(jsonb_agg(
    case
      when item->>'orderId' = p_order_id then
        item || jsonb_build_object(
          'status', 'paid',
          'paymentReference', p_payment_reference,
          'paidAt', p_paid_at,
          'verifiedAt', now()
        )
      else item
    end
    order by ordinal
  ), '[]'::jsonb)
  into v_updated_pending
  from jsonb_array_elements(v_pending) with ordinality as items(item, ordinal);

  v_invoice_list := coalesce(v_billing->'invoices', '[]'::jsonb);
  if jsonb_typeof(v_invoice_list) <> 'array' then
    raise exception 'Workspace invoice store is invalid';
  end if;

  if exists (
    select 1 from jsonb_array_elements(v_invoice_list) item
    where item->>'id' = p_invoice->>'id'
  ) then
    v_invoice_list := v_invoice_list;
  else
    v_invoice_list := v_invoice_list || jsonb_build_array(p_invoice);
  end if;

  v_billing := jsonb_set(v_billing, '{pendingPayments}', v_updated_pending, true);
  v_billing := jsonb_set(v_billing, '{subscription}', p_subscription, true);
  v_billing := jsonb_set(v_billing, '{planId}', to_jsonb(p_subscription->>'planId'), true);
  v_billing := jsonb_set(v_billing, '{invoices}', v_invoice_list, true);
  v_payload := jsonb_set(v_payload, '{billing}', v_billing, true);

  update public.workspace_stores
  set payload = v_payload, updated_at = now()
  where tenant_id = p_tenant_id and store_key = 'settings';

  return jsonb_build_object(
    'alreadyPaid', false,
    'subscription', p_subscription,
    'invoice', p_invoice
  );
end;
$$;

revoke all on function public.recruitos_add_cashfree_pending_payment(uuid, jsonb) from public, anon, authenticated;
revoke all on function public.recruitos_finalize_cashfree_payment(uuid, text, text, timestamptz, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.recruitos_add_cashfree_pending_payment(uuid, jsonb) to service_role;
grant execute on function public.recruitos_finalize_cashfree_payment(uuid, text, text, timestamptz, jsonb, jsonb) to service_role;
