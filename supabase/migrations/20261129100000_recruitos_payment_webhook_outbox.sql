-- Emit normalized payment receipt and void lifecycle events in the same transaction.
-- The workspace snapshot remains a compatibility surface; payment_events is the precise
-- lifecycle source for receipts already projected into the immutable payment ledger.

do $preflight$
begin
  if to_regclass('public.agencies') is null
    or to_regclass('public.workspace_stores') is null
    or to_regclass('public.payments') is null
    or to_regclass('public.payment_allocations') is null
    or to_regclass('public.payment_events') is null
    or to_regclass('public.recruitos_webhook_events') is null
    or to_regclass('public.recruitos_webhook_deliveries') is null
    or to_regclass('public.recruitos_webhook_delivery_attempts') is null
    or to_regprocedure('public.recruitos_enqueue_webhook_event(uuid,uuid,uuid,text,text,text,text,jsonb)') is null
    or to_regprocedure('public.recruitos_emit_webhook_array_changes(uuid,timestamptz,text,text,text,jsonb,jsonb)') is null
    or not exists (
      select 1 from pg_catalog.pg_trigger
      where tgrelid = 'public.workspace_stores'::regclass
        and tgname = 'recruitos_workspace_webhook_outbox'
        and not tgisinternal
    ) then
    raise exception 'RecruitOS payment webhook prerequisites are missing';
  end if;
end;
$preflight$;

alter table public.recruitos_webhook_events
  drop constraint if exists recruitos_webhook_event_type_check;

alter table public.recruitos_webhook_events
  add constraint recruitos_webhook_event_type_check check (event_type in (
    'client.created', 'client.updated', 'agreement.created', 'agreement.updated', 'agreement.status_changed',
    'requirement.created', 'requirement.updated', 'candidate.created', 'candidate.updated',
    'candidate.consent_withdrawn', 'submission.created', 'submission.stage_changed',
    'interview.scheduled', 'interview.updated', 'interview.completed',
    'placement.created', 'placement.updated', 'placement.joined',
    'invoice.created', 'invoice.updated', 'invoice.status_changed',
    'collection.received', 'collection.voided', 'recruiter.updated', 'vendor.updated', 'test.ping'
  ));

create or replace function public.recruitos_enqueue_webhook_event(
  p_tenant_id uuid,
  p_subscription_id uuid,
  p_event_id uuid,
  p_event_type text,
  p_resource_type text,
  p_resource_id text,
  p_idempotency_key text,
  p_payload jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_event_id uuid;
  v_queued integer := 0;
  v_allowed text[] := array[
    'client.created', 'client.updated', 'agreement.created', 'agreement.updated', 'agreement.status_changed',
    'requirement.created', 'requirement.updated', 'candidate.created', 'candidate.updated',
    'candidate.consent_withdrawn', 'submission.created', 'submission.stage_changed',
    'interview.scheduled', 'interview.updated', 'interview.completed',
    'placement.created', 'placement.updated', 'placement.joined',
    'invoice.created', 'invoice.updated', 'invoice.status_changed',
    'collection.received', 'collection.voided', 'recruiter.updated', 'vendor.updated', 'test.ping'
  ];
begin
  if p_tenant_id is null or p_event_id is null or p_event_type is null or p_event_type <> all(v_allowed)
    or p_resource_type is null or char_length(p_resource_type) not between 1 and 80
    or p_resource_id is null or char_length(p_resource_id) not between 1 and 256
    or p_idempotency_key is null or char_length(p_idempotency_key) not between 1 and 200
    or jsonb_typeof(p_payload) is distinct from 'object'
    or octet_length(p_payload::text) > 262144
    or not exists (select 1 from public.agencies a where a.id = p_tenant_id) then
    raise exception using errcode = '22023', message = 'webhook event payload is invalid';
  end if;
  if p_subscription_id is not null and not exists (
    select 1 from public.recruitos_webhook_subscriptions s
    where s.tenant_id = p_tenant_id and s.id = p_subscription_id and s.active = true and s.revoked_at is null
      and p_event_type = any(s.event_types)
  ) then
    raise exception using errcode = '42501', message = 'active matching webhook subscription is required';
  end if;
  insert into public.recruitos_webhook_events (
    id, tenant_id, event_type, resource_type, resource_id, idempotency_key, payload
  ) values (
    p_event_id, p_tenant_id, p_event_type, p_resource_type, p_resource_id, p_idempotency_key, p_payload
  ) on conflict (tenant_id, idempotency_key) do nothing returning id into v_event_id;
  if v_event_id is null then
    select id into v_event_id from public.recruitos_webhook_events
    where tenant_id = p_tenant_id and idempotency_key = p_idempotency_key;
    if not found then raise exception using errcode = '23505', message = 'webhook event idempotency conflict'; end if;
    if exists (
      select 1 from public.recruitos_webhook_events
      where tenant_id = p_tenant_id and id = v_event_id
        and (event_type <> p_event_type or payload <> p_payload or resource_type <> p_resource_type or resource_id <> p_resource_id)
    ) then
      raise exception using errcode = '23505', message = 'webhook idempotency key was reused with different event data';
    end if;
    return jsonb_build_object('event_id', v_event_id, 'queued', 0, 'duplicate', true);
  end if;

  insert into public.recruitos_webhook_deliveries (id, tenant_id, subscription_id, event_id)
  select gen_random_uuid(), p_tenant_id, s.id, v_event_id
  from public.recruitos_webhook_subscriptions s
  where s.tenant_id = p_tenant_id and s.active = true and s.revoked_at is null
    and p_event_type = any(s.event_types)
    and (p_subscription_id is null or s.id = p_subscription_id)
  on conflict (subscription_id, event_id) do nothing;
  get diagnostics v_queued = row_count;
  if p_event_type = 'test.ping' then
    insert into public.recruitos_integration_audit_events (tenant_id, action, resource_id, metadata)
    values (p_tenant_id, 'webhook.test_enqueued', p_subscription_id, jsonb_build_object('event_id', v_event_id, 'queued', v_queued));
  end if;
  return jsonb_build_object('event_id', v_event_id, 'queued', v_queued, 'duplicate', v_queued = 0);
end;
$function$;

revoke all on function public.recruitos_enqueue_webhook_event(uuid,uuid,uuid,text,text,text,text,jsonb)
  from public, anon, authenticated;
grant execute on function public.recruitos_enqueue_webhook_event(uuid,uuid,uuid,text,text,text,text,jsonb)
  to service_role;

create or replace function public.recruitos_emit_collection_workspace_changes(
  p_tenant_id uuid,
  p_updated_at timestamptz,
  p_old_rows jsonb,
  p_new_rows jsonb
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_old_rows jsonb;
  v_new_rows jsonb;
begin
  if p_tenant_id is null then return; end if;

  -- Payment-backed receipts are emitted from payment_events. Keep only legacy
  -- workspace-only collections in the generic compatibility event producer.
  select coalesce(jsonb_agg(entry.value order by entry.ordinality), '[]'::jsonb)
    into v_old_rows
  from jsonb_array_elements(
    case when jsonb_typeof(p_old_rows) = 'array' then p_old_rows else '[]'::jsonb end
  ) with ordinality as entry(value, ordinality)
  where not exists (
    select 1
    from public.payment_events pe
    join public.payments p
      on p.tenant_id = pe.tenant_id and p.payment_id = pe.payment_id
    where pe.tenant_id = p_tenant_id
      and pe.payment_id = coalesce(entry.value->>'id', entry.value->>'paymentId')
      and (
        (pe.action = 'recorded' and p.created_by = 'legacy-import')
        or exists (
          select 1 from public.recruitos_webhook_events e
          where e.tenant_id = pe.tenant_id
            and e.idempotency_key = 'payment-event:' || pe.event_id::text
        )
      )
  );

  select coalesce(jsonb_agg(entry.value order by entry.ordinality), '[]'::jsonb)
    into v_new_rows
  from jsonb_array_elements(
    case when jsonb_typeof(p_new_rows) = 'array' then p_new_rows else '[]'::jsonb end
  ) with ordinality as entry(value, ordinality)
  where not exists (
    select 1
    from public.payment_events pe
    join public.payments p
      on p.tenant_id = pe.tenant_id and p.payment_id = pe.payment_id
    where pe.tenant_id = p_tenant_id
      and pe.payment_id = coalesce(entry.value->>'id', entry.value->>'paymentId')
      and (
        (pe.action = 'recorded' and p.created_by = 'legacy-import')
        or exists (
          select 1 from public.recruitos_webhook_events e
          where e.tenant_id = pe.tenant_id
            and e.idempotency_key = 'payment-event:' || pe.event_id::text
        )
      )
  );

  perform public.recruitos_emit_webhook_array_changes(
    p_tenant_id, p_updated_at, 'Collection', 'collection.received', 'collection.received',
    v_old_rows, v_new_rows
  );
end;
$function$;

create or replace function public.recruitos_payment_event_webhook_outbox_trigger()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_payment public.payments%rowtype;
  v_event_type text;
  v_invoice_ids jsonb;
  v_generic_event_id uuid;
begin
  if new.action not in ('recorded', 'voided') then return new; end if;

  select p.* into v_payment
  from public.payments p
  where p.tenant_id = new.tenant_id and p.payment_id = new.payment_id
  for share;
  if not found then
    raise exception using errcode = '23503', message = 'Payment event has no matching tenant payment.';
  end if;

  if new.action = 'recorded' then
    v_event_type := 'collection.received';

    -- If a workspace-first transaction emitted the generic compatibility event,
    -- remove only its unattempted deliveries before inserting the precise event.
    for v_generic_event_id in
      select e.id
      from public.recruitos_webhook_events e
      where e.tenant_id = new.tenant_id
        and e.resource_type = 'Collection'
        and e.resource_id = new.payment_id
        and e.event_type = 'collection.received'
        and e.idempotency_key like 'ws:%'
        and e.created_at = transaction_timestamp()
      for update
    loop
      if exists (
        select 1
        from public.recruitos_webhook_deliveries d
        where d.tenant_id = new.tenant_id and d.event_id = v_generic_event_id
          and (
            d.attempt_count <> 0 or d.status <> 'pending' or d.claim_token is not null
            or exists (
              select 1 from public.recruitos_webhook_delivery_attempts a
              where a.tenant_id = d.tenant_id and a.delivery_id = d.id
            )
          )
      ) then
        raise exception using errcode = '55000', message = 'An attempted generic collection event cannot be replaced.';
      end if;
      delete from public.recruitos_webhook_deliveries d
      where d.tenant_id = new.tenant_id and d.event_id = v_generic_event_id;
      delete from public.recruitos_webhook_events e
      where e.tenant_id = new.tenant_id and e.id = v_generic_event_id;
    end loop;

    -- The first ledger projection of an older workspace receipt is not a new
    -- customer event. Its created_by marker is explicit in the payment ledger.
    if v_payment.created_by = 'legacy-import' then return new; end if;
  elsif new.action = 'voided' then
    v_event_type := 'collection.voided';
  else
    return new;
  end if;

  select coalesce(jsonb_agg(a.invoice_id order by a.invoice_id), '[]'::jsonb)
    into v_invoice_ids
  from public.payment_allocations a
  where a.tenant_id = new.tenant_id and a.payment_id = new.payment_id;

  perform public.recruitos_enqueue_webhook_event(
    new.tenant_id,
    null::uuid,
    new.event_id,
    v_event_type,
    'Collection',
    new.payment_id,
    'payment-event:' || new.event_id::text,
    jsonb_build_object(
      'id', new.payment_id,
      'action', new.action,
      'client_id', v_payment.client_id,
      'amount_minor', v_payment.amount_minor,
      'currency', v_payment.currency,
      'payment_method', v_payment.payment_method,
      'received_on', v_payment.received_on,
      'status', v_payment.status,
      'invoice_ids', v_invoice_ids,
      'occurred_at', new.occurred_at
    )
  );

  return new;
end;
$function$;

drop trigger if exists recruitos_payment_event_webhook_outbox on public.payment_events;
create trigger recruitos_payment_event_webhook_outbox
after insert on public.payment_events
for each row
execute function public.recruitos_payment_event_webhook_outbox_trigger();

create or replace function public.recruitos_workspace_webhook_outbox_trigger()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_old jsonb := '{}'::jsonb;
  v_new jsonb;
  v_old_data jsonb;
  v_new_data jsonb;
begin
  if new.store_key <> 'workspace' or jsonb_typeof(new.payload) is distinct from 'object' then
    return new;
  end if;
  if tg_op = 'UPDATE' then v_old := old.payload; end if;
  v_new := new.payload;
  v_old_data := case when jsonb_typeof(v_old->'workspaceData') = 'object' then v_old->'workspaceData' else '{}'::jsonb end;
  v_new_data := case when jsonb_typeof(v_new->'workspaceData') = 'object' then v_new->'workspaceData' else '{}'::jsonb end;

  perform public.recruitos_emit_webhook_array_changes(new.tenant_id, new.updated_at, 'Client', 'client.created', 'client.updated', v_old->'clients', v_new->'clients');
  perform public.recruitos_emit_webhook_array_changes(new.tenant_id, new.updated_at, 'Requirement', 'requirement.created', 'requirement.updated', v_old->'requirements', v_new->'requirements');
  perform public.recruitos_emit_webhook_array_changes(new.tenant_id, new.updated_at, 'Candidate', 'candidate.created', 'candidate.updated', v_old->'candidates', v_new->'candidates');
  perform public.recruitos_emit_interview_workspace_changes(new.tenant_id, new.updated_at, v_old->'interviews', v_new->'interviews');
  perform public.recruitos_emit_submission_workspace_changes(
    new.tenant_id, new.updated_at,
    public.recruitos_flatten_workspace_submissions(v_old),
    public.recruitos_flatten_workspace_submissions(v_new)
  );
  perform public.recruitos_emit_agreement_workspace_changes(new.tenant_id, new.updated_at, v_old_data->'Agreements', v_new_data->'Agreements');
  perform public.recruitos_emit_placement_workspace_changes(new.tenant_id, new.updated_at, v_old_data->'Placements', v_new_data->'Placements');
  perform public.recruitos_emit_webhook_array_changes(new.tenant_id, new.updated_at, 'Invoice', 'invoice.created', 'invoice.updated', v_old_data->'Invoices', v_new_data->'Invoices');
  perform public.recruitos_emit_collection_workspace_changes(new.tenant_id, new.updated_at, v_old_data->'Collections', v_new_data->'Collections');
  perform public.recruitos_emit_webhook_array_changes(new.tenant_id, new.updated_at, 'Recruiter', 'recruiter.updated', 'recruiter.updated', v_old_data->'Recruiters', v_new_data->'Recruiters');
  perform public.recruitos_emit_webhook_array_changes(new.tenant_id, new.updated_at, 'Vendor', 'vendor.updated', 'vendor.updated', v_old_data->'Vendors', v_new_data->'Vendors');
  return new;
end;
$function$;

revoke all on function public.recruitos_emit_collection_workspace_changes(uuid,timestamptz,jsonb,jsonb)
  from public, anon, authenticated, service_role;
revoke all on function public.recruitos_payment_event_webhook_outbox_trigger()
  from public, anon, authenticated, service_role;
revoke all on function public.recruitos_workspace_webhook_outbox_trigger()
  from public, anon, authenticated, service_role;

comment on trigger recruitos_payment_event_webhook_outbox on public.payment_events is
  'Emits collection.received and collection.voided from immutable normalized payment events in the same transaction as the payment lifecycle write.';
comment on trigger recruitos_workspace_webhook_outbox on public.workspace_stores is
  'Keeps legacy workspace-only collection events while excluding payment-backed receipts handled by the normalized payment event outbox.';
