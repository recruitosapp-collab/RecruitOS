-- Emit precise agreement lifecycle events in the same transaction as the
-- normalized agreements write. The workspace snapshot emitter remains the
-- compatibility path and suppresses/replaces duplicates in either write order.
do $preflight$
begin
  if to_regclass('public.agencies') is null
    or to_regclass('public.workspace_stores') is null
    or to_regclass('public.agreements') is null
    or to_regclass('public.recruitos_webhook_events') is null
    or to_regclass('public.recruitos_webhook_deliveries') is null
    or to_regprocedure('public.recruitos_enqueue_webhook_event(uuid,uuid,uuid,text,text,text,text,jsonb)') is null
    or to_regprocedure('public.recruitos_emit_webhook_array_changes(uuid,timestamptz,text,text,text,jsonb,jsonb)') is null
    or not exists (
      select 1 from pg_trigger
      where tgrelid = 'public.workspace_stores'::regclass
        and tgname = 'recruitos_workspace_webhook_outbox'
        and not tgisinternal
    ) then
    raise exception 'RecruitOS agreement webhook prerequisites are missing';
  end if;
end;
$preflight$;

create or replace function public.recruitos_emit_agreement_workspace_changes(
  p_tenant_id uuid,
  p_updated_at timestamptz,
  p_old_rows jsonb,
  p_new_rows jsonb
) returns void
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_new jsonb;
  v_old jsonb;
  v_old_rows jsonb;
  v_id text;
  v_old_status text;
  v_new_status text;
  v_event_type text;
  v_changed_fields jsonb;
  v_payload jsonb;
  v_event_id uuid;
  v_idempotency_key text;
begin
  if p_tenant_id is null or jsonb_typeof(coalesce(p_new_rows, '[]'::jsonb)) is distinct from 'array' then
    return;
  end if;

  v_old_rows := case when jsonb_typeof(p_old_rows) = 'array' then p_old_rows else '[]'::jsonb end;
  for v_new in select value from jsonb_array_elements(coalesce(p_new_rows, '[]'::jsonb)) as rows(value)
  loop
    if jsonb_typeof(v_new) is distinct from 'object' then continue; end if;
    v_id := nullif(btrim(v_new->>'id'), '');
    if v_id is null or char_length(v_id) > 120 then continue; end if;

    v_old := null;
    select item.value into v_old
    from jsonb_array_elements(v_old_rows) as item(value)
    where item.value->>'id' = v_id
    limit 1;
    if v_old is not null and jsonb_typeof(v_old) is distinct from 'object' then v_old := null; end if;

    -- If the normalized row trigger ran first, the precise event already exists
    -- in this transaction. Do not enqueue the compatibility duplicate.
    if exists (
      select 1 from public.recruitos_webhook_events e
      where e.tenant_id = p_tenant_id
        and e.resource_type = 'Agreement'
        and e.resource_id = v_id
        and e.created_at = transaction_timestamp()
        and e.idempotency_key like 'agreement-row:%'
    ) then
      continue;
    end if;

    v_old_status := coalesce(v_old->>'status', '');
    v_new_status := coalesce(v_new->>'status', '');
    if v_old is null then
      v_event_type := 'agreement.created';
    elsif v_old_status <> v_new_status then
      v_event_type := 'agreement.status_changed';
    else
      v_event_type := 'agreement.updated';
    end if;

    select coalesce(jsonb_agg(fields.field_name order by fields.field_name), '[]'::jsonb)
      into v_changed_fields
    from unnest(array[
      'clientId', 'agreement', 'type', 'status', 'currency', 'feeModel',
      'feeRate', 'fixedFee', 'retainerAmount', 'shortlistAmount',
      'completionAmount', 'staffingRate', 'staffingUnit', 'paymentTerms',
      'replacementDays', 'noticePeriod', 'startDate', 'endDate', 'value',
      'currentVersion', 'approvedAt'
    ]::text[]) as fields(field_name)
    where v_old->fields.field_name is distinct from v_new->fields.field_name;

    if jsonb_array_length(v_changed_fields) = 0 then continue; end if;

    v_payload := jsonb_build_object(
      'id', v_id,
      'agreement_code', coalesce(nullif(v_new->>'recordCode', ''), v_id),
      'client_id', nullif(v_new->>'clientId', ''),
      'agreement_name', nullif(v_new->>'agreement', ''),
      'agreement_type', nullif(v_new->>'type', ''),
      'status', v_new_status,
      'currency', coalesce(v_new->'currency', '"INR"'::jsonb),
      'fee_model', v_new->'feeModel',
      'fee_rate_percent', v_new->'feeRate',
      'fixed_fee', v_new->'fixedFee',
      'retainer_amount', v_new->'retainerAmount',
      'shortlist_amount', v_new->'shortlistAmount',
      'completion_amount', v_new->'completionAmount',
      'staffing_rate', v_new->'staffingRate',
      'staffing_unit', v_new->'staffingUnit',
      'payment_terms', v_new->'paymentTerms',
      'replacement_days', v_new->'replacementDays',
      'notice_period', v_new->'noticePeriod',
      'effective_date', v_new->'startDate',
      'expiry_date', v_new->'endDate',
      'annual_value', v_new->'value',
      'current_version', v_new->'currentVersion',
      'approved_at', v_new->'approvedAt',
      'changed_fields', v_changed_fields
    );

    v_event_id := gen_random_uuid();
    v_idempotency_key := 'ws:' || md5(concat_ws(':', p_tenant_id::text, p_updated_at::text, v_id, v_event_type));
    perform public.recruitos_enqueue_webhook_event(
      p_tenant_id, null::uuid, v_event_id, v_event_type, 'Agreement', v_id, v_idempotency_key, v_payload
    );
  end loop;
end;
$function$;

create or replace function public.recruitos_agreement_row_webhook_outbox_trigger()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_old_snapshot jsonb := '{}'::jsonb;
  v_old_status text := '';
  v_event_type text;
  v_changed_fields jsonb;
  v_payload jsonb;
  v_event_id uuid := gen_random_uuid();
  v_idempotency_key text;
  v_generic_event_id uuid;
begin
  if tg_op = 'UPDATE' then
    v_old_snapshot := to_jsonb(old);
    v_old_status := old.status;
  end if;

  if tg_op = 'INSERT' then
    v_event_type := 'agreement.created';
  elsif old.status is distinct from new.status then
    v_event_type := 'agreement.status_changed';
  else
    v_event_type := 'agreement.updated';
  end if;

  select coalesce(jsonb_agg(fields.field_name order by fields.field_name), '[]'::jsonb)
    into v_changed_fields
  from unnest(array[
    'client_id', 'agreement_name', 'agreement_type', 'status', 'currency',
    'fee_model', 'fee_rate_basis_points', 'fixed_fee_minor', 'retainer_amount_minor',
    'shortlist_amount_minor', 'completion_amount_minor', 'staffing_rate_minor',
    'staffing_unit', 'payment_terms', 'replacement_days', 'notice_period',
    'effective_date', 'expiry_date', 'annual_value_minor', 'current_version', 'approved_at'
  ]::text[]) as fields(field_name)
  where v_old_snapshot->fields.field_name is distinct from to_jsonb(new)->fields.field_name;

  if jsonb_array_length(v_changed_fields) = 0 then return new; end if;

  v_payload := jsonb_build_object(
    'id', new.agreement_id,
    'agreement_code', coalesce(new.agreement_code, new.agreement_id),
    'client_id', new.client_id,
    'agreement_name', new.agreement_name,
    'agreement_type', new.agreement_type,
    'status', new.status,
    'currency', trim(new.currency),
    'fee_model', new.fee_model,
    'fee_rate_basis_points', new.fee_rate_basis_points,
    'fixed_fee_minor', new.fixed_fee_minor,
    'retainer_amount_minor', new.retainer_amount_minor,
    'shortlist_amount_minor', new.shortlist_amount_minor,
    'completion_amount_minor', new.completion_amount_minor,
    'staffing_rate_minor', new.staffing_rate_minor,
    'staffing_unit', new.staffing_unit,
    'payment_terms', new.payment_terms,
    'replacement_days', new.replacement_days,
    'notice_period', new.notice_period,
    'effective_date', new.effective_date,
    'expiry_date', new.expiry_date,
    'annual_value_minor', new.annual_value_minor,
    'current_version', new.current_version,
    'approved_at', new.approved_at,
    'changed_fields', v_changed_fields
  );

  -- The workspace-first path may have enqueued a generic event earlier in this
  -- transaction. It is uncommitted and cannot have been claimed; replace it.
  for v_generic_event_id in
    select e.id
    from public.recruitos_webhook_events e
    where e.tenant_id = new.tenant_id
      and e.resource_type = 'Agreement'
      and e.resource_id = new.agreement_id
      and e.created_at = transaction_timestamp()
      and e.idempotency_key like 'ws:%'
      and e.event_type in ('agreement.created', 'agreement.updated', 'agreement.status_changed')
    order by e.created_at desc, e.id desc
    for update
  loop
    if exists (
      select 1 from public.recruitos_webhook_deliveries d
      where d.tenant_id = new.tenant_id and d.event_id = v_generic_event_id and d.attempt_count > 0
    ) then
      raise exception using errcode = '55000', message = 'An attempted generic agreement event cannot be replaced.';
    end if;
    delete from public.recruitos_webhook_deliveries
    where tenant_id = new.tenant_id and event_id = v_generic_event_id and attempt_count = 0;
    delete from public.recruitos_webhook_events
    where tenant_id = new.tenant_id and id = v_generic_event_id;
  end loop;

  v_idempotency_key := 'agreement-row:' || md5(concat_ws(
    ':', new.tenant_id::text, new.agreement_id, new.updated_at::text,
    md5(concat_ws('|',
      new.agreement_name, new.agreement_type, new.status, trim(new.currency),
      new.fee_model, new.fee_rate_basis_points::text, new.fixed_fee_minor::text,
      new.retainer_amount_minor::text, new.shortlist_amount_minor::text,
      new.completion_amount_minor::text, new.staffing_rate_minor::text,
      new.staffing_unit, new.payment_terms, new.replacement_days::text,
      new.notice_period, coalesce(new.effective_date::text, ''),
      coalesce(new.expiry_date::text, ''), new.annual_value_minor::text,
      new.current_version::text
    )),
    v_event_type
  ));
  perform public.recruitos_enqueue_webhook_event(
    new.tenant_id, null::uuid, v_event_id, v_event_type, 'Agreement',
    new.agreement_id, v_idempotency_key, v_payload
  );

  return new;
end;
$function$;

drop trigger if exists recruitos_agreement_webhook_outbox on public.agreements;
create trigger recruitos_agreement_webhook_outbox
after insert or update on public.agreements
for each row
execute function public.recruitos_agreement_row_webhook_outbox_trigger();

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
  perform public.recruitos_emit_webhook_array_changes(new.tenant_id, new.updated_at, 'Collection', 'collection.received', 'collection.received', v_old_data->'Collections', v_new_data->'Collections');
  perform public.recruitos_emit_webhook_array_changes(new.tenant_id, new.updated_at, 'Recruiter', 'recruiter.updated', 'recruiter.updated', v_old_data->'Recruiters', v_new_data->'Recruiters');
  perform public.recruitos_emit_webhook_array_changes(new.tenant_id, new.updated_at, 'Vendor', 'vendor.updated', 'vendor.updated', v_old_data->'Vendors', v_new_data->'Vendors');
  return new;
end;
$function$;

revoke all on function public.recruitos_emit_agreement_workspace_changes(uuid,timestamptz,jsonb,jsonb) from public, anon, authenticated, service_role;
revoke all on function public.recruitos_agreement_row_webhook_outbox_trigger() from public, anon, authenticated, service_role;
revoke all on function public.recruitos_workspace_webhook_outbox_trigger() from public, anon, authenticated, service_role;

comment on trigger recruitos_agreement_webhook_outbox on public.agreements is
  'Enqueues minimized agreement lifecycle webhooks in the same transaction as normalized agreement writes and replaces unattempted generic workspace duplicates.';
comment on trigger recruitos_workspace_webhook_outbox on public.workspace_stores is
  'Creates minimized tenant webhook events; agreement and placement changes are reconciled against precise transactional row events to prevent duplicate delivery.';
