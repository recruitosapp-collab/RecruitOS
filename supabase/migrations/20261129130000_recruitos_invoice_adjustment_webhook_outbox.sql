-- Emit precise invoice and credit/debit adjustment lifecycle events from the
-- normalized finance projection. Workspace JSONB remains a compatibility write
-- surface; invoice_events and invoice_adjustment_events are the event sources.

do $preflight$
begin
  if to_regclass('public.agencies') is null
    or to_regclass('public.workspace_stores') is null
    or to_regclass('public.invoices') is null
    or to_regclass('public.invoice_events') is null
    or to_regclass('public.invoice_adjustments') is null
    or to_regclass('public.invoice_adjustment_events') is null
    or to_regclass('public.recruitos_webhook_events') is null
    or to_regclass('public.recruitos_webhook_deliveries') is null
    or to_regclass('public.recruitos_webhook_delivery_attempts') is null
    or to_regprocedure('public.recruitos_enqueue_webhook_event(uuid,uuid,uuid,text,text,text,text,jsonb)') is null
    or to_regprocedure('public.recruitos_emit_webhook_array_changes(uuid,timestamptz,text,text,text,jsonb,jsonb)') is null
    or to_regprocedure('public.recruitos_emit_agreement_workspace_changes(uuid,timestamptz,jsonb,jsonb)') is null
    or to_regprocedure('public.recruitos_emit_placement_workspace_changes(uuid,timestamptz,jsonb,jsonb)') is null
    or to_regprocedure('public.recruitos_emit_collection_workspace_changes(uuid,timestamptz,jsonb,jsonb)') is null
    or to_regprocedure('public.recruitos_emit_interview_workspace_changes(uuid,timestamptz,jsonb,jsonb)') is null
    or to_regprocedure('public.recruitos_emit_submission_workspace_changes(uuid,timestamptz,jsonb,jsonb)') is null
    or to_regprocedure('public.recruitos_flatten_workspace_submissions(jsonb)') is null
    or not exists (
      select 1 from pg_catalog.pg_trigger
      where tgrelid = 'public.workspace_stores'::regclass
        and tgname = 'recruitos_workspace_webhook_outbox'
        and not tgisinternal
    ) then
    raise exception 'RecruitOS invoice webhook prerequisites are missing';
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
    'invoice.created', 'invoice.updated', 'invoice.status_changed', 'invoice.adjustment.status_changed',
    'collection.received', 'collection.voided', 'recruiter.updated', 'vendor.updated', 'test.ping'
  ));

-- Keep the database enqueue allowlist in lockstep with the table constraint.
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
    'invoice.created', 'invoice.updated', 'invoice.status_changed', 'invoice.adjustment.status_changed',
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

-- The subscription RPC has its own allowlist; update it as well as the event
-- table and enqueue function so a tenant can actually subscribe to the new type.
create or replace function public.recruitos_create_webhook_subscription(
  p_tenant_id uuid,
  p_actor_id uuid,
  p_subscription_id uuid,
  p_environment text,
  p_name text,
  p_endpoint_url text,
  p_event_types text[],
  p_secret_ciphertext text,
  p_secret_iv text,
  p_secret_fingerprint text,
  p_secret_key_version integer
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_row public.recruitos_webhook_subscriptions%rowtype;
  v_allowed text[] := array[
    'client.created', 'client.updated', 'agreement.created', 'agreement.updated', 'agreement.status_changed',
    'requirement.created', 'requirement.updated', 'candidate.created', 'candidate.updated',
    'candidate.consent_withdrawn', 'submission.created', 'submission.stage_changed',
    'interview.scheduled', 'interview.updated', 'interview.completed',
    'placement.created', 'placement.updated', 'placement.joined',
    'invoice.created', 'invoice.updated', 'invoice.status_changed', 'invoice.adjustment.status_changed',
    'collection.received', 'collection.voided', 'recruiter.updated', 'vendor.updated', 'test.ping'
  ];
begin
  perform public.recruitos_assert_integration_owner(p_tenant_id, p_actor_id);
  if p_subscription_id is null or p_environment is null or p_environment not in ('production', 'preview')
    or p_name is null or char_length(trim(p_name)) not between 1 and 80
    or p_endpoint_url is null or p_endpoint_url not like 'https://%'
    or p_endpoint_url like '%?%' or p_endpoint_url like '%#%'
    or char_length(p_endpoint_url) not between 9 and 2048
    or coalesce(cardinality(p_event_types), 0) not between 1 and 20
    or exists (select 1 from unnest(p_event_types) event_type where event_type <> all(v_allowed))
    or (select count(distinct event_type) from unnest(p_event_types) event_type) <> cardinality(p_event_types)
    or p_secret_ciphertext is null or char_length(p_secret_ciphertext) not between 16 and 1024
    or p_secret_iv is null or char_length(p_secret_iv) not between 8 and 64
    or p_secret_fingerprint !~ '^[0-9a-f]{64}$'
    or p_secret_key_version <> 1 then
    raise exception using errcode = '22023', message = 'webhook subscription payload is invalid';
  end if;
  insert into public.recruitos_webhook_subscriptions (
    id, tenant_id, environment, name, endpoint_url, event_types, secret_ciphertext, secret_iv,
    secret_fingerprint, secret_key_version, created_by
  ) values (
    p_subscription_id, p_tenant_id, p_environment, trim(p_name), p_endpoint_url, p_event_types,
    p_secret_ciphertext, p_secret_iv, p_secret_fingerprint, p_secret_key_version, p_actor_id
  ) returning * into v_row;
  insert into public.recruitos_integration_audit_events (tenant_id, actor_id, action, resource_id, metadata)
  values (p_tenant_id, p_actor_id, 'webhook.created', p_subscription_id,
    jsonb_build_object('name', v_row.name, 'event_types', v_row.event_types, 'host', split_part(split_part(v_row.endpoint_url, '://', 2), '/', 1)));
  return jsonb_build_object(
    'id', v_row.id, 'environment', v_row.environment, 'name', v_row.name, 'endpoint_url', v_row.endpoint_url,
    'event_types', v_row.event_types, 'secret_fingerprint', v_row.secret_fingerprint,
    'active', v_row.active, 'created_at', v_row.created_at
  );
end;
$function$;
revoke all on function public.recruitos_create_webhook_subscription(uuid,uuid,uuid,text,text,text,text[],text,text,text,integer)
  from public, anon, authenticated;
grant execute on function public.recruitos_create_webhook_subscription(uuid,uuid,uuid,text,text,text,text[],text,text,text,integer)
  to service_role;

-- Replace only generic events from the same transaction. A claimed, attempted,
-- or logged delivery is never deleted or rewritten.
create or replace function public.recruitos_replace_generic_invoice_webhook_events(
  p_tenant_id uuid,
  p_invoice_id text
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_event_id uuid;
begin
  for v_event_id in
    select e.id
    from public.recruitos_webhook_events e
    where e.tenant_id = p_tenant_id
      and e.resource_type = 'Invoice'
      and e.resource_id = p_invoice_id
      and e.created_at = transaction_timestamp()
      and e.idempotency_key like 'ws:%'
      and e.event_type in ('invoice.created', 'invoice.updated', 'invoice.status_changed')
    order by e.created_at, e.id
    for update
  loop
    if exists (
      select 1 from public.recruitos_webhook_deliveries d
      where d.tenant_id = p_tenant_id and d.event_id = v_event_id
        and (d.attempt_count <> 0 or d.status <> 'pending' or d.claim_token is not null or d.claimed_until is not null)
    ) or exists (
      select 1 from public.recruitos_webhook_delivery_attempts a
      join public.recruitos_webhook_deliveries d on d.id = a.delivery_id and d.tenant_id = a.tenant_id
      where d.tenant_id = p_tenant_id and d.event_id = v_event_id
    ) then
      raise exception using errcode = '55000', message = 'An attempted generic invoice event cannot be replaced.';
    end if;
    delete from public.recruitos_webhook_deliveries d
    where d.tenant_id = p_tenant_id and d.event_id = v_event_id;
    delete from public.recruitos_webhook_events e
    where e.tenant_id = p_tenant_id and e.id = v_event_id;
  end loop;
end;
$function$;

create or replace function public.recruitos_invoice_event_webhook_outbox_trigger()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_invoice public.invoices%rowtype;
  v_event_type text;
begin
  select i.* into v_invoice
  from public.invoices i
  where i.tenant_id = new.tenant_id and i.invoice_id = new.invoice_id
  for share;
  if not found then
    raise exception using errcode = '23503', message = 'Invoice history has no matching tenant invoice.';
  end if;

  if new.action = 'created' then
    v_event_type := 'invoice.created';
  elsif 'status' = any(new.changed_fields) then
    v_event_type := 'invoice.status_changed';
  else
    v_event_type := 'invoice.updated';
  end if;

  perform public.recruitos_replace_generic_invoice_webhook_events(new.tenant_id, new.invoice_id);
  perform public.recruitos_enqueue_webhook_event(
    new.tenant_id, null::uuid, new.event_id, v_event_type, 'Invoice', new.invoice_id,
    'invoice-event:' || new.event_id::text,
    jsonb_build_object(
      'id', v_invoice.invoice_id,
      'invoice_number', v_invoice.invoice_number,
      'client_id', v_invoice.client_id,
      'agreement_id', v_invoice.agreement_id,
      'issue_date', v_invoice.issue_date,
      'due_date', v_invoice.due_date,
      'currency', v_invoice.currency,
      'subtotal_minor', v_invoice.subtotal_minor,
      'tax_minor', v_invoice.tax_minor,
      'tds_minor', v_invoice.tds_minor,
      'total_minor', v_invoice.total_minor,
      'status', v_invoice.status,
      'changed_fields', to_jsonb(new.changed_fields),
      'occurred_at', new.occurred_at
    )
  );
  return new;
end;
$function$;

create or replace function public.recruitos_invoice_adjustment_event_webhook_outbox_trigger()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_invoice public.invoices%rowtype;
  v_adjustment public.invoice_adjustments%rowtype;
  v_previous_status text;
begin
  select i.* into v_invoice
  from public.invoices i
  where i.tenant_id = new.tenant_id and i.invoice_id = new.invoice_id
  for share;
  if not found then
    raise exception using errcode = '23503', message = 'Invoice adjustment history has no matching tenant invoice.';
  end if;
  select a.* into v_adjustment
  from public.invoice_adjustments a
  where a.tenant_id = new.tenant_id and a.invoice_id = new.invoice_id and a.adjustment_id = new.adjustment_id
  for share;
  if not found then
    raise exception using errcode = '23503', message = 'Invoice adjustment history has no matching tenant adjustment.';
  end if;

  select e.status into v_previous_status
  from public.invoice_adjustment_events e
  where e.tenant_id = new.tenant_id and e.invoice_id = new.invoice_id
    and e.adjustment_id = new.adjustment_id and e.event_id <> new.event_id
  order by e.occurred_at desc, e.event_id desc
  limit 1;
  if v_previous_status is not null and v_previous_status = new.status then return new; end if;

  perform public.recruitos_replace_generic_invoice_webhook_events(new.tenant_id, new.invoice_id);
  perform public.recruitos_enqueue_webhook_event(
    new.tenant_id, null::uuid, new.event_id, 'invoice.adjustment.status_changed',
    'InvoiceAdjustment', new.invoice_id || ':' || new.adjustment_id,
    'invoice-adjustment-event:' || new.event_id::text,
    jsonb_build_object(
      'invoice_id', v_invoice.invoice_id,
      'invoice_number', v_invoice.invoice_number,
      'adjustment_id', v_adjustment.adjustment_id,
      'adjustment_number', v_adjustment.adjustment_number,
      'kind', v_adjustment.kind,
      'amount_minor', v_adjustment.amount_minor,
      'currency', v_invoice.currency,
      'status', new.status,
      'occurred_at', new.occurred_at
    )
  );
  return new;
end;
$function$;

drop trigger if exists recruitos_invoice_event_webhook_outbox on public.invoice_events;
create trigger recruitos_invoice_event_webhook_outbox
after insert on public.invoice_events
for each row execute function public.recruitos_invoice_event_webhook_outbox_trigger();

drop trigger if exists recruitos_invoice_adjustment_event_webhook_outbox on public.invoice_adjustment_events;
create trigger recruitos_invoice_adjustment_event_webhook_outbox
after insert on public.invoice_adjustment_events
for each row execute function public.recruitos_invoice_adjustment_event_webhook_outbox_trigger();

-- The generic workspace emitter is retained for legacy-only writes. Once the
-- normalized finance trigger has persisted the matching invoice event, it is
-- suppressed here. The reverse ordering is repaired by the row-event triggers.
create or replace function public.recruitos_emit_invoice_workspace_changes(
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
  v_new jsonb;
  v_old jsonb;
  v_id text;
  v_event_type text;
  v_fields jsonb;
  v_old_status text;
  v_new_status text;
  v_event_id uuid;
  v_key text;
begin
  for v_new in
    select value
    from jsonb_array_elements(case when jsonb_typeof(p_new_rows) = 'array' then p_new_rows else '[]'::jsonb end)
  loop
    v_id := nullif(btrim(v_new->>'id'), '');
    if v_id is null or char_length(v_id) not between 1 and 120 then continue; end if;
    v_old := null;
    select value into v_old
    from jsonb_array_elements(case when jsonb_typeof(p_old_rows) = 'array' then p_old_rows else '[]'::jsonb end)
    where value->>'id' = v_id
    limit 1;
    if v_old is not null and v_old is not distinct from v_new then continue; end if;

    if exists (
      select 1
      from public.invoice_events ie
      join public.recruitos_webhook_events we
        on we.tenant_id = ie.tenant_id
       and we.idempotency_key = 'invoice-event:' || ie.event_id::text
      where ie.tenant_id = p_tenant_id and ie.invoice_id = v_id
        and ie.source_digest = md5(v_new::text)
    ) then
      continue;
    end if;

    v_old_status := lower(coalesce(v_old->>'status', ''));
    v_new_status := lower(coalesce(v_new->>'status', ''));
    if v_old is null then
      v_event_type := 'invoice.created';
    elsif v_old_status is distinct from v_new_status then
      v_event_type := 'invoice.status_changed';
    else
      v_event_type := 'invoice.updated';
    end if;
    select coalesce(jsonb_agg(field_name order by field_name), '[]'::jsonb)
      into v_fields
    from (
      select jsonb_object_keys(coalesce(v_old, '{}'::jsonb) || v_new) as field_name
    ) fields
    where v_old->field_name is distinct from v_new->field_name;

    v_event_id := gen_random_uuid();
    v_key := 'ws:' || md5(concat_ws(':', p_tenant_id::text, p_updated_at::text, 'Invoice', v_id, v_event_type));
    perform public.recruitos_enqueue_webhook_event(
      p_tenant_id, null::uuid, v_event_id, v_event_type, 'Invoice', v_id, v_key,
      jsonb_build_object(
        'id', v_id,
        'invoice_number', coalesce(v_new->>'invoice', v_new->>'invoiceNumber'),
        'client_id', v_new->>'clientId',
        'agreement_id', v_new->>'agreementId',
        'status', v_new->>'status',
        'currency', v_new->>'currency',
        'total', coalesce(v_new->>'amount', v_new->>'total'),
        'changed_fields', v_fields
      )
    );
  end loop;
end;
$function$;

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
  perform public.recruitos_emit_invoice_workspace_changes(new.tenant_id, new.updated_at, v_old_data->'Invoices', v_new_data->'Invoices');
  perform public.recruitos_emit_collection_workspace_changes(new.tenant_id, new.updated_at, v_old_data->'Collections', v_new_data->'Collections');
  perform public.recruitos_emit_webhook_array_changes(new.tenant_id, new.updated_at, 'Recruiter', 'recruiter.updated', 'recruiter.updated', v_old_data->'Recruiters', v_new_data->'Recruiters');
  perform public.recruitos_emit_webhook_array_changes(new.tenant_id, new.updated_at, 'Vendor', 'vendor.updated', 'vendor.updated', v_old_data->'Vendors', v_new_data->'Vendors');
  return new;
end;
$function$;

revoke all on function public.recruitos_replace_generic_invoice_webhook_events(uuid,text)
  from public, anon, authenticated, service_role;
revoke all on function public.recruitos_invoice_event_webhook_outbox_trigger()
  from public, anon, authenticated, service_role;
revoke all on function public.recruitos_invoice_adjustment_event_webhook_outbox_trigger()
  from public, anon, authenticated, service_role;
revoke all on function public.recruitos_emit_invoice_workspace_changes(uuid,timestamptz,jsonb,jsonb)
  from public, anon, authenticated, service_role;
revoke all on function public.recruitos_workspace_webhook_outbox_trigger()
  from public, anon, authenticated, service_role;

comment on trigger recruitos_invoice_event_webhook_outbox on public.invoice_events is
  'Emits minimized invoice.created, invoice.updated and invoice.status_changed events from append-only tenant invoice history in the same transaction.';
comment on trigger recruitos_invoice_adjustment_event_webhook_outbox on public.invoice_adjustment_events is
  'Emits minimized invoice.adjustment.status_changed events from append-only tenant credit/debit approval history in the same transaction.';
comment on trigger recruitos_workspace_webhook_outbox on public.workspace_stores is
  'Emits precise normalized invoice events when available and retains generic invoice events only for workspace-only compatibility writes.';
