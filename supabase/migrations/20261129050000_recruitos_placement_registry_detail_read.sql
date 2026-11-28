-- Bounded single-placement detail read. Reuse the complete tenant reconciliation
-- performed by recruitos_list_placement_registry, then return a strict allowlist.
-- Candidate name is omitted in SQL unless the Worker has already verified the
-- candidates:read + candidates:pii:read scopes and Candidates role/plan access.

do $preflight$
begin
  if to_regclass('public.agencies') is null
    or to_regclass('public.workspace_stores') is null
    or to_regclass('public.placements') is null
    or to_regclass('public.placement_offer_documents') is null
    or to_regclass('public.placement_offer_document_events') is null
    or to_regclass('public.replacement_guarantees') is null
    or to_regclass('public.replacement_guarantee_events') is null
    or to_regprocedure('public.recruitos_list_placement_registry(uuid,text,text,text,text,text,text,text,text,date,date,integer,integer)') is null then
    raise exception 'RecruitOS placement detail prerequisites are missing';
  end if;
end;
$preflight$;

create or replace function public.recruitos_get_placement_registry_record(
  p_tenant_id uuid,
  p_placement_id text,
  p_include_candidate_pii boolean
) returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_workspace jsonb;
  v_placements jsonb;
  v_source jsonb;
  v_record_code text;
  v_match_count bigint;
  v_page jsonb;
  v_rows jsonb;
  v_total bigint;
  v_row jsonb;
  v_placement public.placements%rowtype;
  v_guarantee public.replacement_guarantees%rowtype;
  v_has_guarantee boolean := false;
  v_offer_checklist jsonb;
  v_offer_history jsonb;
  v_replacement_history jsonb;
  v_record jsonb;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'RecruitOS placement detail RPC is service-role only' using errcode = '42501';
  end if;
  if p_tenant_id is null
    or p_placement_id is null
    or char_length(p_placement_id) not between 1 and 100
    or p_placement_id <> btrim(p_placement_id)
    or p_placement_id ~ '[[:cntrl:]]'
    or position('/' in p_placement_id) > 0
    or position(chr(92) in p_placement_id) > 0
    or p_include_candidate_pii is null then
    raise exception 'Invalid placement detail query' using errcode = '22023';
  end if;

  perform 1 from public.agencies where id = p_tenant_id for share;
  if not found then raise exception 'Workspace not found' using errcode = 'P0002'; end if;

  select payload into v_workspace
  from public.workspace_stores
  where tenant_id = p_tenant_id and store_key = 'workspace'
  for share;
  if not found then
    return jsonb_build_object('projection_ready', false, 'record', null);
  end if;

  v_placements := v_workspace->'workspaceData'->'Placements';
  if v_placements is null or jsonb_typeof(v_placements) is distinct from 'array' then
    return jsonb_build_object('projection_ready', false, 'record', null);
  end if;

  select count(*) into v_match_count
  from jsonb_array_elements(v_placements) as item(value)
  where item.value->>'id' = p_placement_id;

  if v_match_count = 0 then
    return jsonb_build_object('projection_ready', true, 'record', null);
  end if;
  if v_match_count <> 1 then
    return jsonb_build_object('projection_ready', false, 'record', null);
  end if;

  select item.value into v_source
  from jsonb_array_elements(v_placements) as item(value)
  where item.value->>'id' = p_placement_id
  limit 1;

  v_record_code := coalesce(
    nullif(btrim(v_source->>'recordCode'), ''),
    nullif(btrim(v_source->>'code'), ''),
    p_placement_id
  );
  if char_length(v_record_code) > 40 then
    return jsonb_build_object('projection_ready', false, 'record', null);
  end if;

  -- The list RPC verifies the entire tenant placement ID set, exact snapshots,
  -- normalized columns, checklist rows, immutable events and guarantee terms.
  -- Search by the unique record code; if the bounded page cannot contain the
  -- exact record, return the explicit compatibility marker rather than 404.
  v_page := public.recruitos_list_placement_registry(
    p_tenant_id, v_record_code,
    null::text, null::text, null::text, null::text, null::text, null::text, null::text,
    null::date, null::date, 50, 0
  );
  if v_page is null
    or jsonb_typeof(v_page) is distinct from 'object'
    or jsonb_typeof(v_page->'projection_ready') is distinct from 'boolean'
    or jsonb_typeof(v_page->'rows') is distinct from 'array'
    or jsonb_typeof(v_page->'total') is distinct from 'number' then
    raise exception 'Placement detail reconciliation RPC returned an invalid page' using errcode = 'XX000';
  end if;
  if (v_page->>'projection_ready')::boolean is not true then
    return jsonb_build_object('projection_ready', false, 'record', null);
  end if;

  v_rows := v_page->'rows';
  v_total := (v_page->>'total')::bigint;
  if v_total < 0 then
    raise exception 'Placement detail reconciliation RPC returned an invalid count' using errcode = 'XX000';
  end if;
  select item.value into v_row
  from jsonb_array_elements(v_rows) as item(value)
  where item.value->>'id' = p_placement_id
  limit 1;
  if not found then
    return jsonb_build_object('projection_ready', false, 'record', null);
  end if;

  select * into v_placement
  from public.placements
  where tenant_id = p_tenant_id and placement_id = p_placement_id;
  if not found then
    return jsonb_build_object('projection_ready', false, 'record', null);
  end if;

  select * into v_guarantee
  from public.replacement_guarantees
  where tenant_id = p_tenant_id and placement_id = p_placement_id;
  v_has_guarantee := found;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', d.document_id,
      'label', d.label,
      'required', d.required,
      'done', d.is_completed,
      'completed_at', d.completed_at
    )
    order by coalesce((
      select min(item.ordinality)
      from jsonb_array_elements(coalesce(v_placement.snapshot->'offerChecklist', '[]'::jsonb))
        with ordinality as item(value, ordinality)
      where item.value->>'id' = d.document_id
    ), 2147483647), d.document_id
  ), '[]'::jsonb)
  into v_offer_checklist
  from public.placement_offer_documents d
  where d.tenant_id = p_tenant_id and d.placement_id = p_placement_id;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'event_id', e.event_id::text,
      'document_id', e.document_id,
      'action', e.action,
      'label', e.label,
      'occurred_at', e.occurred_at
    )
    order by e.occurred_at asc, e.event_id asc
  ), '[]'::jsonb)
  into v_offer_history
  from (
    select event_id, document_id, action, label, occurred_at
    from public.placement_offer_document_events
    where tenant_id = p_tenant_id and placement_id = p_placement_id
    order by occurred_at desc, event_id desc
    limit 20
  ) e;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'event_id', e.event_id::text,
      'action', e.action,
      'from_status', e.from_status,
      'to_status', e.to_status,
      'occurred_at', e.occurred_at
    )
    order by e.occurred_at asc, e.event_id asc
  ), '[]'::jsonb)
  into v_replacement_history
  from (
    select event_id, action, from_status, to_status, occurred_at
    from public.replacement_guarantee_events
    where tenant_id = p_tenant_id and placement_id = p_placement_id
    order by occurred_at desc, event_id desc
    limit 20
  ) e;

  v_record := jsonb_build_object(
    'id', v_placement.placement_id,
    'record_code', v_placement.record_code,
    'candidate_id', v_placement.candidate_record_id,
    'candidate_code', coalesce(nullif(v_row->>'candidateCode', ''), nullif(v_row->>'candidate_code', '')),
    'client_id', v_placement.client_record_id,
    'client_name', v_placement.client_name,
    'requirement_id', v_placement.requirement_record_id,
    'role', v_placement.requirement_role,
    'recruiter_id', v_placement.recruiter_id,
    'vendor_id', v_placement.vendor_id,
    'status', v_placement.status,
    'offered_ctc', case when v_placement.offer_amount_minor is null then null else round(v_placement.offer_amount_minor::numeric / 100, 2) end,
    'placement_fee', case when v_placement.fee_amount_minor is null then null else round(v_placement.fee_amount_minor::numeric / 100, 2) end,
    'currency', v_placement.currency,
    'offer_date', v_placement.offer_date,
    'joining_date', v_placement.joining_date,
    'guarantee_days', v_placement.guarantee_days,
    'guarantee_until', v_placement.guarantee_until,
    'offer_checklist', v_offer_checklist,
    'offer_checklist_history', v_offer_history,
    'replacement_case_status', case when v_has_guarantee then v_guarantee.case_status else 'Not applicable' end,
    'replacement_case_id', case when v_has_guarantee then v_guarantee.case_id else null end,
    'replacement_reported_at', case when v_has_guarantee then v_guarantee.reported_at else null end,
    'replacement_opened_at', case when v_has_guarantee then v_guarantee.opened_at else null end,
    'replacement_closed_at', case when v_has_guarantee then v_guarantee.closed_at else null end,
    'replacement_case_history', v_replacement_history,
    'created_at', v_placement.created_at,
    'updated_at', v_placement.updated_at
  );
  if p_include_candidate_pii then
    v_record := v_record || jsonb_build_object('candidate_name', v_placement.candidate_name);
  end if;

  return jsonb_build_object('projection_ready', true, 'record', v_record);
end;
$function$;

revoke all on function public.recruitos_get_placement_registry_record(uuid,text,boolean) from public, anon, authenticated;
grant execute on function public.recruitos_get_placement_registry_record(uuid,text,boolean) to service_role;
comment on function public.recruitos_get_placement_registry_record(uuid,text,boolean)
  is 'Returns one allowlisted placement detail after complete tenant placement reconciliation; candidate name is included only when the Worker has verified the separate candidate PII scopes.';
