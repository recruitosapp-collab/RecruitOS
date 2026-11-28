-- Emit precise placement lifecycle events from the same transaction that
-- updates public.placements. The workspace trigger remains a compatibility
-- fallback for legacy writes and suppresses duplicates in either write order.

do $preflight$
begin
  if to_regclass('public.placements') is null
    or to_regclass('public.recruitos_webhook_events') is null
    or to_regclass('public.recruitos_webhook_deliveries') is null
    or to_regprocedure('public.recruitos_enqueue_webhook_event(uuid,uuid,text,text,text,text,jsonb)') is null
    or to_regprocedure('public.recruitos_emit_interview_workspace_changes(uuid,timestamptz,jsonb,jsonb)') is null
    or to_regprocedure('public.recruitos_emit_submission_workspace_changes(uuid,timestamptz,jsonb,jsonb)') is null then
    raise exception 'RecruitOS placement webhook prerequisites are missing';
  end if;
end;
$preflight$;

create or replace function public.recruitos_emit_placement_workspace_changes(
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
    if v_id is null or char_length(v_id) > 100 then continue; end if;

    v_old := null;
    if jsonb_typeof(coalesce(p_old_rows, '[]'::jsonb)) = 'array' then
      select item.value into v_old
      from jsonb_array_elements(v_old_rows) as item(value)
      where item.value->>'id' = v_id
      limit 1;
    end if;
    if v_old is not null and jsonb_typeof(v_old) is distinct from 'object' then v_old := null; end if;
    if v_old is not null and v_old is not distinct from v_new then continue; end if;

    -- If the relational row trigger ran first, its precise event is already in
    -- this transaction. Do not also enqueue the workspace compatibility event.
    if exists (
      select 1 from public.recruitos_webhook_events e
      where e.tenant_id = p_tenant_id
        and e.resource_type = 'Placement'
        and e.resource_id = v_id
        and e.created_at = transaction_timestamp()
        and e.idempotency_key like 'placement-row:%'
    ) then
      continue;
    end if;

    v_old_status := coalesce(v_old->>'status', '');
    v_new_status := coalesce(v_new->>'status', '');
    if v_old is null then
      v_event_type := 'placement.created';
    elsif v_new_status = 'Joined' and v_old_status <> 'Joined' then
      v_event_type := 'placement.joined';
    else
      v_event_type := 'placement.updated';
    end if;

    select coalesce(jsonb_agg(fields.field_name order by fields.field_name), '[]'::jsonb)
      into v_changed_fields
    from (
      select jsonb_object_keys(coalesce(v_old, '{}'::jsonb) || v_new) as field_name
    ) fields
    where fields.field_name = any(array[
      'candidateId', 'clientId', 'requirementId', 'recruiterId', 'vendorId',
      'status', 'offerDate', 'joiningDate', 'offerAmount', 'fee', 'currency',
      'guaranteeDays', 'guaranteeUntil', 'replacementCaseStatus', 'replacementCaseId',
      'offerChecklist', 'offerChecklistHistory', 'replacementCaseHistory'
    ]::text[]);
    if jsonb_array_length(v_changed_fields) = 0 then continue; end if;

    v_payload := jsonb_build_object(
      'id', v_id,
      'record_code', coalesce(nullif(v_new->>'recordCode', ''), nullif(v_new->>'code', ''), v_id),
      'candidate_id', nullif(v_new->>'candidateId', ''),
      'client_id', nullif(v_new->>'clientId', ''),
      'requirement_id', nullif(v_new->>'requirementId', ''),
      'recruiter_id', nullif(v_new->>'recruiterId', ''),
      'vendor_id', nullif(v_new->>'vendorId', ''),
      'status', v_new_status,
      'offer_date', v_new->'offerDate',
      'joining_date', v_new->'joiningDate',
      'currency', coalesce(v_new->'currency', '"INR"'::jsonb),
      'guarantee_days', case
        when coalesce(v_new->>'guaranteeDays', '') ~ '^[0-9]{1,4}
      'guarantee_until', v_new->'guaranteeUntil',
      'replacement_case_status', coalesce(v_new->'replacementCaseStatus', '"Not applicable"'::jsonb),
      'changed_fields', v_changed_fields
    );
    v_event_id := gen_random_uuid();
    v_idempotency_key := 'ws:' || md5(concat_ws(':', p_tenant_id::text, p_updated_at::text, v_id, v_event_type));
    perform public.recruitos_enqueue_webhook_event(
      p_tenant_id, v_event_id, v_event_type, 'Placement', v_id, v_idempotency_key, v_payload
    );
  end loop;
end;
$function$;

create or replace function public.recruitos_placement_row_webhook_outbox_trigger()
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
    v_old_snapshot := coalesce(old.snapshot, '{}'::jsonb);
    v_old_status := coalesce(old.status, '');
    if old.snapshot is not distinct from new.snapshot then return new; end if;
  end if;

  if tg_op = 'INSERT' then
    v_event_type := 'placement.created';
  elsif new.status = 'Joined' and v_old_status <> 'Joined' then
    v_event_type := 'placement.joined';
  else
    v_event_type := 'placement.updated';
  end if;

  select coalesce(jsonb_agg(fields.field_name order by fields.field_name), '[]'::jsonb)
    into v_changed_fields
  from (
    select jsonb_object_keys(v_old_snapshot || coalesce(new.snapshot, '{}'::jsonb)) as field_name
  ) fields
  where fields.field_name = any(array[
    'candidateId', 'clientId', 'requirementId', 'recruiterId', 'vendorId',
    'status', 'offerDate', 'joiningDate', 'offerAmount', 'fee', 'currency',
    'guaranteeDays', 'guaranteeUntil', 'replacementCaseStatus', 'replacementCaseId',
    'offerChecklist', 'offerChecklistHistory', 'replacementCaseHistory'
  ]::text[]);
  if jsonb_array_length(v_changed_fields) = 0 then return new; end if;

  v_payload := jsonb_build_object(
    'id', new.placement_id,
    'record_code', new.record_code,
    'candidate_id', new.candidate_record_id,
    'client_id', new.client_record_id,
    'requirement_id', new.requirement_record_id,
    'recruiter_id', new.recruiter_id,
    'vendor_id', new.vendor_id,
    'status', new.status,
    'offer_date', new.offer_date,
    'joining_date', new.joining_date,
    'currency', new.currency,
    'guarantee_days', new.guarantee_days,
    'guarantee_until', new.guarantee_until,
    'replacement_case_status', coalesce(new.snapshot->>'replacementCaseStatus', 'Not applicable'),
    'changed_fields', v_changed_fields
  );

  -- A workspace-first write may already have queued a generic event. It is
  -- still unattempted in this transaction, so replace it with the precise row
  -- event before the transaction can commit.
  for v_generic_event_id in
    select e.id
    from public.recruitos_webhook_events e
    where e.tenant_id = new.tenant_id
      and e.resource_type = 'Placement'
      and e.resource_id = new.placement_id
      and e.created_at = transaction_timestamp()
      and e.idempotency_key like 'ws:%'
      and e.event_type in ('placement.created', 'placement.updated', 'placement.joined')
    order by e.created_at desc, e.id desc
    for update
  loop
    delete from public.recruitos_webhook_deliveries
    where tenant_id = new.tenant_id and event_id = v_generic_event_id and attempt_count = 0;
    delete from public.recruitos_webhook_events
    where tenant_id = new.tenant_id and id = v_generic_event_id;
  end loop;

  v_idempotency_key := 'placement-row:' || md5(concat_ws(
    ':', new.tenant_id::text, new.placement_id, new.updated_at::text,
    md5(coalesce(new.snapshot, '{}'::jsonb)::text), v_event_type
  ));
  perform public.recruitos_enqueue_webhook_event(
    new.tenant_id, v_event_id, v_event_type, 'Placement', new.placement_id, v_idempotency_key, v_payload
  );

  return new;
end;
$function$;

drop trigger if exists recruitos_placement_webhook_outbox on public.placements;
create trigger recruitos_placement_webhook_outbox
after insert or update on public.placements
for each row
execute function public.recruitos_placement_row_webhook_outbox_trigger();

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
  perform public.recruitos_emit_webhook_array_changes(new.tenant_id, new.updated_at, 'Agreement', 'agreement.created', 'agreement.updated', v_old_data->'Agreements', v_new_data->'Agreements');
  perform public.recruitos_emit_placement_workspace_changes(new.tenant_id, new.updated_at, v_old_data->'Placements', v_new_data->'Placements');
  perform public.recruitos_emit_webhook_array_changes(new.tenant_id, new.updated_at, 'Invoice', 'invoice.created', 'invoice.updated', v_old_data->'Invoices', v_new_data->'Invoices');
  perform public.recruitos_emit_webhook_array_changes(new.tenant_id, new.updated_at, 'Collection', 'collection.received', 'collection.received', v_old_data->'Collections', v_new_data->'Collections');
  perform public.recruitos_emit_webhook_array_changes(new.tenant_id, new.updated_at, 'Recruiter', 'recruiter.updated', 'recruiter.updated', v_old_data->'Recruiters', v_new_data->'Recruiters');
  perform public.recruitos_emit_webhook_array_changes(new.tenant_id, new.updated_at, 'Vendor', 'vendor.updated', 'vendor.updated', v_old_data->'Vendors', v_new_data->'Vendors');
  return new;
end;
$function$;

revoke all on function public.recruitos_emit_placement_workspace_changes(uuid,timestamptz,jsonb,jsonb) from public, anon, authenticated, service_role;
revoke all on function public.recruitos_placement_row_webhook_outbox_trigger() from public, anon, authenticated, service_role;
revoke all on function public.recruitos_workspace_webhook_outbox_trigger() from public, anon, authenticated, service_role;

comment on trigger recruitos_placement_webhook_outbox on public.placements is
  'Enqueues minimized placement lifecycle webhooks in the same transaction as the normalized placement write, replacing unattempted generic workspace duplicates.';
comment on trigger recruitos_workspace_webhook_outbox on public.workspace_stores is
  'Creates minimized tenant webhook events; placement changes are reconciled against the transactional placement row event to prevent duplicate delivery.';

          and (v_new->>'guaranteeDays')::integer between 0 and 3650
        then to_jsonb((v_new->>'guaranteeDays')::integer)
        else null
      end,
      'guarantee_until', v_new->'guaranteeUntil',
      'replacement_case_status', coalesce(v_new->'replacementCaseStatus', '"Not applicable"'::jsonb),
      'changed_fields', v_changed_fields
    );
    v_event_id := gen_random_uuid();
    v_idempotency_key := 'ws:' || md5(concat_ws(':', p_tenant_id::text, p_updated_at::text, v_id, v_event_type));
    perform public.recruitos_enqueue_webhook_event(
      p_tenant_id, v_event_id, v_event_type, 'Placement', v_id, v_idempotency_key, v_payload
    );
  end loop;
end;
$function$;

create or replace function public.recruitos_placement_row_webhook_outbox_trigger()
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
    v_old_snapshot := coalesce(old.snapshot, '{}'::jsonb);
    v_old_status := coalesce(old.status, '');
    if old.snapshot is not distinct from new.snapshot then return new; end if;
  end if;

  if tg_op = 'INSERT' then
    v_event_type := 'placement.created';
  elsif new.status = 'Joined' and v_old_status <> 'Joined' then
    v_event_type := 'placement.joined';
  else
    v_event_type := 'placement.updated';
  end if;

  select coalesce(jsonb_agg(fields.field_name order by fields.field_name), '[]'::jsonb)
    into v_changed_fields
  from (
    select jsonb_object_keys(v_old_snapshot || coalesce(new.snapshot, '{}'::jsonb)) as field_name
  ) fields
  where fields.field_name = any(array[
    'candidateId', 'clientId', 'requirementId', 'recruiterId', 'vendorId',
    'status', 'offerDate', 'joiningDate', 'offerAmount', 'fee', 'currency',
    'guaranteeDays', 'guaranteeUntil', 'replacementCaseStatus', 'replacementCaseId',
    'offerChecklist', 'offerChecklistHistory', 'replacementCaseHistory'
  ]::text[]);
  if jsonb_array_length(v_changed_fields) = 0 then return new; end if;

  v_payload := jsonb_build_object(
    'id', new.placement_id,
    'record_code', new.record_code,
    'candidate_id', new.candidate_record_id,
    'client_id', new.client_record_id,
    'requirement_id', new.requirement_record_id,
    'recruiter_id', new.recruiter_id,
    'vendor_id', new.vendor_id,
    'status', new.status,
    'offer_date', new.offer_date,
    'joining_date', new.joining_date,
    'offered_ctc_minor', new.offer_amount_minor,
    'placement_fee_minor', new.fee_amount_minor,
    'currency', new.currency,
    'guarantee_days', new.guarantee_days,
    'guarantee_until', new.guarantee_until,
    'replacement_case_status', coalesce(new.snapshot->>'replacementCaseStatus', 'Not applicable'),
    'changed_fields', v_changed_fields
  );

  -- A workspace-first write may already have queued a generic event. It is
  -- still unattempted in this transaction, so replace it with the precise row
  -- event before the transaction can commit.
  for v_generic_event_id in
    select e.id
    from public.recruitos_webhook_events e
    where e.tenant_id = new.tenant_id
      and e.resource_type = 'Placement'
      and e.resource_id = new.placement_id
      and e.created_at = transaction_timestamp()
      and e.idempotency_key like 'ws:%'
      and e.event_type in ('placement.created', 'placement.updated', 'placement.joined')
    order by e.created_at desc, e.id desc
    for update
  loop
    delete from public.recruitos_webhook_deliveries
    where tenant_id = new.tenant_id and event_id = v_generic_event_id and attempt_count = 0;
    delete from public.recruitos_webhook_events
    where tenant_id = new.tenant_id and id = v_generic_event_id;
  end loop;

  v_idempotency_key := 'placement-row:' || md5(concat_ws(
    ':', new.tenant_id::text, new.placement_id, new.updated_at::text,
    md5(coalesce(new.snapshot, '{}'::jsonb)::text), v_event_type
  ));
  perform public.recruitos_enqueue_webhook_event(
    new.tenant_id, v_event_id, v_event_type, 'Placement', new.placement_id, v_idempotency_key, v_payload
  );

  return new;
end;
$function$;

drop trigger if exists recruitos_placement_webhook_outbox on public.placements;
create trigger recruitos_placement_webhook_outbox
after insert or update on public.placements
for each row
execute function public.recruitos_placement_row_webhook_outbox_trigger();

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
  perform public.recruitos_emit_webhook_array_changes(new.tenant_id, new.updated_at, 'Agreement', 'agreement.created', 'agreement.updated', v_old_data->'Agreements', v_new_data->'Agreements');
  perform public.recruitos_emit_placement_workspace_changes(new.tenant_id, new.updated_at, v_old_data->'Placements', v_new_data->'Placements');
  perform public.recruitos_emit_webhook_array_changes(new.tenant_id, new.updated_at, 'Invoice', 'invoice.created', 'invoice.updated', v_old_data->'Invoices', v_new_data->'Invoices');
  perform public.recruitos_emit_webhook_array_changes(new.tenant_id, new.updated_at, 'Collection', 'collection.received', 'collection.received', v_old_data->'Collections', v_new_data->'Collections');
  perform public.recruitos_emit_webhook_array_changes(new.tenant_id, new.updated_at, 'Recruiter', 'recruiter.updated', 'recruiter.updated', v_old_data->'Recruiters', v_new_data->'Recruiters');
  perform public.recruitos_emit_webhook_array_changes(new.tenant_id, new.updated_at, 'Vendor', 'vendor.updated', 'vendor.updated', v_old_data->'Vendors', v_new_data->'Vendors');
  return new;
end;
$function$;

revoke all on function public.recruitos_emit_placement_workspace_changes(uuid,timestamptz,jsonb,jsonb) from public, anon, authenticated, service_role;
revoke all on function public.recruitos_placement_row_webhook_outbox_trigger() from public, anon, authenticated, service_role;
revoke all on function public.recruitos_workspace_webhook_outbox_trigger() from public, anon, authenticated, service_role;

comment on trigger recruitos_placement_webhook_outbox on public.placements is
  'Enqueues minimized placement lifecycle webhooks in the same transaction as the normalized placement write, replacing unattempted generic workspace duplicates.';
comment on trigger recruitos_workspace_webhook_outbox on public.workspace_stores is
  'Creates minimized tenant webhook events; placement changes are reconciled against the transactional placement row event to prevent duplicate delivery.';
