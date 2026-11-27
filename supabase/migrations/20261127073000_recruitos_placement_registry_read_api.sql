-- Tenant-scoped placement, offer checklist and replacement-guarantee read API.
-- Workspace JSON remains the compatibility source until exact ID and snapshot reconciliation succeeds.
create index if not exists placements_tenant_requirement_date_idx
  on public.placements(tenant_id, requirement_record_id, (coalesce(joining_date, offer_date)) desc nulls last, updated_at desc, placement_id asc);
create index if not exists placements_tenant_recruiter_date_idx
  on public.placements(tenant_id, recruiter_id, (coalesce(joining_date, offer_date)) desc nulls last, updated_at desc, placement_id asc);
create index if not exists placements_tenant_vendor_date_idx
  on public.placements(tenant_id, vendor_id, (coalesce(joining_date, offer_date)) desc nulls last, updated_at desc, placement_id asc);
create index if not exists placements_tenant_search_gin_idx
  on public.placements using gin (
    to_tsvector('simple'::regconfig, concat_ws(' ', record_code, candidate_name, client_name, requirement_role, recruiter_name, vendor_name))
  );

create or replace function public.recruitos_list_placement_registry(
  p_tenant_id uuid, p_query text, p_status text, p_case_status text,
  p_candidate_id text, p_client_id text, p_requirement_id text, p_recruiter_id text, p_vendor_id text,
  p_date_from date, p_date_to date, p_limit integer, p_offset integer
) returns jsonb
language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_workspace jsonb;
  v_placements jsonb;
  v_expected_count bigint;
  v_distinct_count bigint;
  v_registry_count bigint;
  v_total bigint;
  v_rows jsonb;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'RecruitOS placement registry RPC is service-role only' using errcode = '42501';
  end if;
  if p_tenant_id is null
    or coalesce(char_length(btrim(p_query)), 0) > 120
    or (p_status is not null and p_status not in ('Offer Draft','Offer Extended','Offer Accepted','Joined','Replacement','Cancelled'))
    or (p_case_status is not null and p_case_status not in ('Not applicable','Reported','Under review','Replacement in progress','Resolved','Declined'))
    or coalesce(char_length(p_candidate_id), 0) > 128
    or coalesce(char_length(p_client_id), 0) > 128
    or coalesce(char_length(p_requirement_id), 0) > 128
    or coalesce(char_length(p_recruiter_id), 0) > 128
    or coalesce(char_length(p_vendor_id), 0) > 128
    or (p_date_from is not null and p_date_to is not null and p_date_from > p_date_to)
    or p_limit is null or p_limit < 1 or p_limit > 50
    or p_offset is null or p_offset < 0 or p_offset > 500000 then
    raise exception 'Invalid placement registry query' using errcode = '22023';
  end if;

  perform 1 from public.agencies where id = p_tenant_id for share;
  if not found then raise exception 'Workspace not found' using errcode = 'P0002'; end if;
  select payload into v_workspace from public.workspace_stores
  where tenant_id = p_tenant_id and store_key = 'workspace' for share;
  v_placements := v_workspace->'workspaceData'->'Placements';
  if v_placements is null or jsonb_typeof(v_placements) is distinct from 'array' then
    return jsonb_build_object('projection_ready', false, 'rows', '[]'::jsonb, 'total', 0);
  end if;

  select count(*), count(distinct nullif(btrim(value->>'id'), ''))
    into v_expected_count, v_distinct_count
  from jsonb_array_elements(v_placements) as entry(value);
  if v_expected_count <> v_distinct_count or exists (
    select 1 from jsonb_array_elements(v_placements) as entry(value)
    where coalesce(btrim(value->>'id'), '') = ''
  ) then
    return jsonb_build_object('projection_ready', false, 'rows', '[]'::jsonb, 'total', 0);
  end if;

  select count(*) into v_registry_count from public.placements where tenant_id = p_tenant_id;
  if v_registry_count <> v_expected_count
    or exists (
      select 1 from jsonb_array_elements(v_placements) as entry(value)
      where not exists (
        select 1 from public.placements p
        where p.tenant_id = p_tenant_id and p.placement_id = entry.value->>'id' and p.snapshot = entry.value
      )
    )
    or exists (
      select 1 from public.placements p
      where p.tenant_id = p_tenant_id and (
        (select count(*) from public.placement_offer_documents d where d.tenant_id = p_tenant_id and d.placement_id = p.placement_id)
          <> jsonb_array_length(coalesce(p.snapshot->'offerChecklist','[]'::jsonb))
        or exists (
          select 1 from jsonb_array_elements(coalesce(p.snapshot->'offerChecklist','[]'::jsonb)) item(value)
          where not exists (select 1 from public.placement_offer_documents d
            where d.tenant_id = p_tenant_id and d.placement_id = p.placement_id and d.document_id = item.value->>'id')
        )
        or (select count(*) from public.placement_offer_document_events e where e.tenant_id = p_tenant_id and e.placement_id = p.placement_id)
          <> jsonb_array_length(coalesce(p.snapshot->'offerChecklistHistory','[]'::jsonb))
        or exists (
          select 1 from jsonb_array_elements(coalesce(p.snapshot->'offerChecklistHistory','[]'::jsonb)) item(value)
          where not exists (select 1 from public.placement_offer_document_events e
            where e.tenant_id = p_tenant_id and e.placement_id = p.placement_id and e.event_id::text = item.value->>'id')
        )
        or (select count(*) from public.replacement_guarantee_events e where e.tenant_id = p_tenant_id and e.placement_id = p.placement_id)
          <> jsonb_array_length(coalesce(p.snapshot->'replacementCaseHistory','[]'::jsonb))
        or exists (
          select 1 from jsonb_array_elements(coalesce(p.snapshot->'replacementCaseHistory','[]'::jsonb)) item(value)
          where not exists (select 1 from public.replacement_guarantee_events e
            where e.tenant_id = p_tenant_id and e.placement_id = p.placement_id and e.event_id::text = item.value->>'id')
        )
        or (
          (p.status in ('Joined','Replacement') or coalesce(p.snapshot->>'replacementCaseStatus','Not applicable') <> 'Not applicable')
          and not exists (select 1 from public.replacement_guarantees g
            where g.tenant_id = p_tenant_id and g.placement_id = p.placement_id)
        )
      )
    )
    or exists (
      select 1 from public.replacement_guarantees g
      where g.tenant_id = p_tenant_id and not exists (
        select 1 from public.placements p where p.tenant_id = p_tenant_id and p.placement_id = g.placement_id
      )
    ) then
    return jsonb_build_object('projection_ready', false, 'rows', '[]'::jsonb, 'total', 0);
  end if;

  select count(*) into v_total
  from public.placements p
  left join public.replacement_guarantees g on g.tenant_id = p.tenant_id and g.placement_id = p.placement_id
  where p.tenant_id = p_tenant_id
    and (p_status is null or p.status = p_status)
    and (p_case_status is null or coalesce(g.case_status, 'Not applicable') = p_case_status)
    and (p_candidate_id is null or p.candidate_record_id = p_candidate_id)
    and (p_client_id is null or p.client_record_id = p_client_id)
    and (p_requirement_id is null or p.requirement_record_id = p_requirement_id)
    and (p_recruiter_id is null or p.recruiter_id = p_recruiter_id)
    and (p_vendor_id is null or p.vendor_id = p_vendor_id)
    and (p_date_from is null or coalesce(p.joining_date, p.offer_date) >= p_date_from)
    and (p_date_to is null or coalesce(p.joining_date, p.offer_date) <= p_date_to)
    and (coalesce(btrim(p_query), '') = '' or
      to_tsvector('simple'::regconfig, concat_ws(' ', p.record_code, p.candidate_name, p.client_name, p.requirement_role, p.recruiter_name, p.vendor_name))
      @@ plainto_tsquery('simple'::regconfig, btrim(p_query)));

  select coalesce(jsonb_agg(page.row_data order by page.sort_date desc nulls last, page.updated_at desc, page.placement_id asc), '[]'::jsonb)
    into v_rows
  from (
    select p.placement_id, coalesce(p.joining_date, p.offer_date) as sort_date, p.updated_at,
      p.snapshot || jsonb_build_object(
        'id', p.placement_id, 'recordCode', p.record_code,
        'candidateId', p.candidate_record_id, 'candidate', p.candidate_name,
        'clientId', p.client_record_id, 'client', p.client_name,
        'requirementId', p.requirement_record_id, 'role', p.requirement_role,
        'recruiterId', p.recruiter_id, 'recruiter', p.recruiter_name,
        'vendorId', p.vendor_id, 'vendor', p.vendor_name, 'status', p.status,
        'offerDate', p.offer_date, 'joiningDate', p.joining_date, 'currency', p.currency,
        'guaranteeDays', p.guarantee_days, 'guaranteeUntil', p.guarantee_until,
        'createdAt', p.created_at, 'createdBy', p.created_by, 'updatedAt', p.updated_at, 'updatedBy', p.updated_by,
        'offerChecklist', coalesce((
          select jsonb_agg(jsonb_build_object('id', d.document_id, 'label', d.label, 'required', d.required,
            'done', d.is_completed, 'completedAt', d.completed_at, 'completedBy', d.completed_by)
            order by coalesce((select min(item.ordinality)
              from jsonb_array_elements(coalesce(p.snapshot->'offerChecklist','[]'::jsonb)) with ordinality as item(value, ordinality)
              where item.value->>'id' = d.document_id), 2147483647), d.document_id)
          from public.placement_offer_documents d
          where d.tenant_id = p_tenant_id and d.placement_id = p.placement_id
        ), '[]'::jsonb),
        'offerChecklistHistory', coalesce((
          select jsonb_agg(jsonb_build_object('id', e.event_id::text, 'placementId', e.placement_id,
            'documentId', e.document_id, 'action', e.action, 'label', e.label,
            'actorId', e.actor_id, 'actorName', e.actor_name, 'at', e.occurred_at)
            order by e.occurred_at asc, e.event_id asc)
          from (select event_id, placement_id, document_id, action, label, actor_id, actor_name, occurred_at
            from public.placement_offer_document_events
            where tenant_id = p_tenant_id and placement_id = p.placement_id
            order by occurred_at desc, event_id desc limit 20) e
        ), '[]'::jsonb),
        'replacementCaseStatus', coalesce(g.case_status, 'Not applicable'),
        'replacementCaseId', g.case_id, 'replacementReason', coalesce(g.claim_reason, ''),
        'replacementReportedAt', g.reported_at, 'replacementOpenedAt', g.opened_at,
        'replacementOpenedBy', g.opened_by, 'replacementUpdatedAt', g.updated_at,
        'replacementUpdatedBy', g.updated_by, 'replacementClosedAt', g.closed_at,
        'replacementClosedBy', g.closed_by, 'requestedResolution', coalesce(g.requested_resolution, ''),
        'resolutionNotes', coalesce(g.resolution_notes, ''), 'replacementNotes', coalesce(g.replacement_notes, ''),
        'replacementCaseHistory', coalesce((
          select jsonb_agg(jsonb_build_object('id', e.event_id::text, 'placementId', e.placement_id,
            'action', e.action, 'fromStatus', e.from_status, 'toStatus', e.to_status, 'reason', e.reason,
            'requestedResolution', e.requested_resolution, 'note', e.note, 'resolutionNotes', e.resolution_notes,
            'actorId', e.actor_id, 'actorName', e.actor_name, 'at', e.occurred_at)
            order by e.occurred_at asc, e.event_id asc)
          from (select event_id, placement_id, action, from_status, to_status, reason, requested_resolution,
            note, resolution_notes, actor_id, actor_name, occurred_at
            from public.replacement_guarantee_events
            where tenant_id = p_tenant_id and placement_id = p.placement_id
            order by occurred_at desc, event_id desc limit 20) e
        ), '[]'::jsonb)
      ) as row_data
    from public.placements p
    left join public.replacement_guarantees g on g.tenant_id = p.tenant_id and g.placement_id = p.placement_id
    where p.tenant_id = p_tenant_id
      and (p_status is null or p.status = p_status)
      and (p_case_status is null or coalesce(g.case_status, 'Not applicable') = p_case_status)
      and (p_candidate_id is null or p.candidate_record_id = p_candidate_id)
      and (p_client_id is null or p.client_record_id = p_client_id)
      and (p_requirement_id is null or p.requirement_record_id = p_requirement_id)
      and (p_recruiter_id is null or p.recruiter_id = p_recruiter_id)
      and (p_vendor_id is null or p.vendor_id = p_vendor_id)
      and (p_date_from is null or coalesce(p.joining_date, p.offer_date) >= p_date_from)
      and (p_date_to is null or coalesce(p.joining_date, p.offer_date) <= p_date_to)
      and (coalesce(btrim(p_query), '') = '' or
        to_tsvector('simple'::regconfig, concat_ws(' ', p.record_code, p.candidate_name, p.client_name, p.requirement_role, p.recruiter_name, p.vendor_name))
        @@ plainto_tsquery('simple'::regconfig, btrim(p_query)))
    order by coalesce(p.joining_date, p.offer_date) desc nulls last, p.updated_at desc, p.placement_id asc
    limit p_limit offset p_offset
  ) page;

  return jsonb_build_object('projection_ready', true, 'rows', v_rows, 'total', v_total);
end;
$$;

revoke all on function public.recruitos_list_placement_registry(uuid,text,text,text,text,text,text,text,text,date,date,integer,integer) from public, anon, authenticated;
grant execute on function public.recruitos_list_placement_registry(uuid,text,text,text,text,text,text,text,text,date,date,integer,integer) to service_role;
comment on function public.recruitos_list_placement_registry(uuid,text,text,text,text,text,text,text,text,date,date,integer,integer)
  is 'Tenant-scoped offer and placement list with exact workspace snapshot reconciliation, replacement guarantees, offer checklist history, indexed search and stable pagination.';
