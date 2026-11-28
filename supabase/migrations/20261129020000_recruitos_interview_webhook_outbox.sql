-- Interview lifecycle events are emitted transactionally from the append-only interview event registry.
-- The workspace compatibility trigger retains a generic fallback for legacy writes, but suppresses
-- that fallback when a matching persisted interview event is present.

create or replace function public.recruitos_emit_interview_workspace_changes(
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
  v_idempotency_key text;
  v_new_history jsonb;
  v_old_history jsonb;
begin
  for v_new in
    select value
    from jsonb_array_elements(case when jsonb_typeof(p_new_rows) = 'array' then p_new_rows else '[]'::jsonb end)
  loop
    v_id := v_new->>'id';
    if v_id is null or length(v_id) not between 1 and 256 then continue; end if;

    v_old := null;
    select value into v_old
    from jsonb_array_elements(case when jsonb_typeof(p_old_rows) = 'array' then p_old_rows else '[]'::jsonb end)
    where value->>'id' = v_id
    limit 1;

    if v_old is not null and v_old is not distinct from v_new then continue; end if;

    v_new_history := case when jsonb_typeof(v_new->'history') = 'array' then v_new->'history' else '[]'::jsonb end;
    v_old_history := case when jsonb_typeof(v_old->'history') = 'array' then v_old->'history' else '[]'::jsonb end;

    -- The specialized interview RPC inserts interview_events in the same transaction.
    -- If its event is already visible, its AFTER INSERT trigger has emitted the precise event.
    if exists (
      select 1
      from jsonb_array_elements(v_new_history) as history(value)
      where nullif(history.value->>'id', '') is not null
        and not exists (
          select 1 from jsonb_array_elements(v_old_history) as old_history(value)
          where old_history.value->>'id' = history.value->>'id'
        )
        and exists (
          select 1 from public.interview_events e
          where e.tenant_id = p_tenant_id
            and e.interview_id = v_id
            and e.event_id::text = history.value->>'id'
            and exists (
              select 1 from public.recruitos_webhook_events w
              where w.tenant_id = p_tenant_id
                and w.idempotency_key = 'interview-event:' || e.event_id::text
            )
        )
    ) then
      continue;
    end if;

    v_old_status := lower(coalesce(v_old->>'status', ''));
    v_new_status := lower(coalesce(v_new->>'status', ''));
    if v_old is null then
      v_event_type := 'interview.scheduled';
    elsif v_new_status in ('completed', 'complete') and v_old_status not in ('completed', 'complete') then
      v_event_type := 'interview.completed';
    else
      v_event_type := 'interview.updated';
    end if;

    select coalesce(jsonb_agg(field_name order by field_name), '[]'::jsonb)
      into v_fields
    from (
      select jsonb_object_keys(coalesce(v_old, '{}'::jsonb) || v_new) as field_name
    ) fields
    where v_old->field_name is distinct from v_new->field_name;

    v_event_id := gen_random_uuid();
    v_idempotency_key := 'ws:' || md5(concat_ws(':', p_tenant_id::text, p_updated_at::text, 'Interview', v_id, v_event_type));
    perform public.recruitos_enqueue_webhook_event(
      p_tenant_id,
      null,
      v_event_id,
      v_event_type,
      'Interview',
      v_id,
      v_idempotency_key,
      jsonb_build_object(
        'id', v_id,
        'changed_fields', v_fields,
        'status', v_new->>'status',
        'stage', v_new->>'stage',
        'client_id', coalesce(v_new->>'clientId', v_new->>'client_id'),
        'requirement_id', coalesce(v_new->>'requirementId', v_new->>'requirement_id'),
        'candidate_id', coalesce(v_new->>'candidateId', v_new->>'candidate_id')
      )
    );
  end loop;
end;
$function$;

create or replace function public.recruitos_interview_event_webhook_outbox_trigger()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_event_type text;
  v_payload jsonb;
  v_generic_event_id uuid;
  v_event_id uuid := gen_random_uuid();
begin
  if new.action = 'scheduled' then
    v_event_type := 'interview.scheduled';
  elsif lower(coalesce(new.to_snapshot->>'status', '')) in ('completed', 'complete')
    and lower(coalesce(new.from_snapshot->>'status', '')) not in ('completed', 'complete') then
    v_event_type := 'interview.completed';
  else
    v_event_type := 'interview.updated';
  end if;

  v_payload := jsonb_build_object(
    'id', new.interview_id,
    'record_code', new.record_code,
    'candidate_id', new.candidate_record_id,
    'requirement_id', new.requirement_record_id,
    'client_id', new.client_record_id,
    'changed_fields', new.changed_fields,
    'status', new.to_snapshot->>'status',
    'outcome', new.to_snapshot->>'outcome',
    'round', new.to_snapshot->>'round',
    'date', new.to_snapshot->>'date'
  );

  -- When the candidate-pipeline RPC updates the workspace before it inserts interview_events,
  -- the compatibility trigger may already have queued a generic interview event in this transaction.
  select e.id into v_generic_event_id
  from public.recruitos_webhook_events e
  where e.tenant_id = new.tenant_id
    and e.resource_type = 'Interview'
    and e.resource_id = new.interview_id
    and e.created_at = transaction_timestamp()
    and e.idempotency_key like 'ws:%'
    and e.event_type in ('interview.scheduled', 'interview.updated', 'interview.completed')
  order by e.created_at desc
  limit 1
  for update;

  perform public.recruitos_enqueue_webhook_event(
    new.tenant_id,
    null,
    v_event_id,
    v_event_type,
    'Interview',
    new.interview_id,
    'interview-event:' || new.event_id::text,
    v_payload
  );

  if v_generic_event_id is not null then
    -- The generic row is uncommitted in this transaction and cannot have delivery attempts yet.
    delete from public.recruitos_webhook_deliveries
    where tenant_id = new.tenant_id and event_id = v_generic_event_id and attempt_count = 0;
    delete from public.recruitos_webhook_events
    where tenant_id = new.tenant_id and id = v_generic_event_id;
  end if;

  return new;
end;
$function$;

drop trigger if exists recruitos_interview_event_webhook_outbox on public.interview_events;
create trigger recruitos_interview_event_webhook_outbox
after insert on public.interview_events
for each row
execute function public.recruitos_interview_event_webhook_outbox_trigger();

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
  perform public.recruitos_emit_webhook_array_changes(new.tenant_id, new.updated_at, 'Submission', 'submission.created', 'submission.stage_changed',
    public.recruitos_flatten_workspace_submissions(v_old), public.recruitos_flatten_workspace_submissions(v_new));

  perform public.recruitos_emit_webhook_array_changes(new.tenant_id, new.updated_at, 'Agreement', 'agreement.created', 'agreement.updated', v_old_data->'Agreements', v_new_data->'Agreements');
  perform public.recruitos_emit_webhook_array_changes(new.tenant_id, new.updated_at, 'Placement', 'placement.created', 'placement.updated', v_old_data->'Placements', v_new_data->'Placements');
  perform public.recruitos_emit_webhook_array_changes(new.tenant_id, new.updated_at, 'Invoice', 'invoice.created', 'invoice.updated', v_old_data->'Invoices', v_new_data->'Invoices');
  perform public.recruitos_emit_webhook_array_changes(new.tenant_id, new.updated_at, 'Collection', 'collection.received', 'collection.received', v_old_data->'Collections', v_new_data->'Collections');
  perform public.recruitos_emit_webhook_array_changes(new.tenant_id, new.updated_at, 'Recruiter', 'recruiter.updated', 'recruiter.updated', v_old_data->'Recruiters', v_new_data->'Recruiters');
  perform public.recruitos_emit_webhook_array_changes(new.tenant_id, new.updated_at, 'Vendor', 'vendor.updated', 'vendor.updated', v_old_data->'Vendors', v_new_data->'Vendors');
  return new;
end;
$function$;

revoke all on function public.recruitos_emit_interview_workspace_changes(uuid, timestamptz, jsonb, jsonb) from public, anon, authenticated, service_role;
revoke all on function public.recruitos_interview_event_webhook_outbox_trigger() from public, anon, authenticated, service_role;
revoke all on function public.recruitos_workspace_webhook_outbox_trigger() from public, anon, authenticated, service_role;

comment on trigger recruitos_interview_event_webhook_outbox on public.interview_events is
  'Enqueues minimized interview lifecycle events in the same transaction as the append-only interview event insert.';
comment on function public.recruitos_emit_interview_workspace_changes(uuid, timestamptz, jsonb, jsonb) is
  'Uses persisted interview_events for precise webhook events and retains a generic fallback only for compatibility writes without a persisted event.';
