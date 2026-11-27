-- Tenant-scoped relational interview read API. Workspace JSON remains the compatibility source until exact ID reconciliation succeeds.
create index if not exists interviews_tenant_schedule_order_idx
  on public.interviews(tenant_id, start_at_utc desc nulls last, interview_id asc);
create index if not exists interviews_tenant_type_start_idx
  on public.interviews(tenant_id, interview_type, start_at_utc desc nulls last, interview_id asc);
create index if not exists interviews_tenant_requirement_start_idx
  on public.interviews(tenant_id, requirement_record_id, start_at_utc desc nulls last, interview_id asc);
create index if not exists interviews_tenant_local_date_idx
  on public.interviews(tenant_id, local_date, start_at_utc desc nulls last, interview_id asc);
create index if not exists interviews_tenant_search_gin_idx
  on public.interviews using gin (
    to_tsvector('simple'::regconfig,
      coalesce(record_code, '') || ' ' || coalesce(candidate_name, '') || ' ' || coalesce(candidate_code, '') || ' ' ||
      coalesce(client_name, '') || ' ' || coalesce(role, '') || ' ' || coalesce(round, '') || ' ' || coalesce(interviewer, '') || ' ' || coalesce(feedback, '')
    )
  );

create or replace function public.recruitos_list_interview_registry(
  p_tenant_id uuid,
  p_query text,
  p_status text,
  p_outcome text,
  p_interview_type text,
  p_candidate_id text,
  p_requirement_id text,
  p_interviewer text,
  p_date_from date,
  p_date_to date,
  p_limit integer,
  p_offset integer
) returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_workspace jsonb;
  v_expected_count bigint;
  v_distinct_count bigint;
  v_registry_count bigint;
  v_total bigint;
  v_rows jsonb;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'RecruitOS interview registry RPC is service-role only' using errcode = '42501';
  end if;
  if p_tenant_id is null
    or coalesce(char_length(btrim(p_query)), 0) > 120
    or (p_status is not null and p_status not in ('Scheduled', 'Awaiting Feedback', 'Completed', 'Cancelled'))
    or (p_outcome is not null and p_outcome not in ('Positive', 'Hold', 'Negative', 'Reschedule'))
    or (p_interview_type is not null and p_interview_type not in ('Video', 'Phone', 'In-person'))
    or coalesce(char_length(p_candidate_id), 0) > 128
    or coalesce(char_length(p_requirement_id), 0) > 128
    or coalesce(char_length(p_interviewer), 0) > 120
    or (p_date_from is not null and p_date_to is not null and p_date_from > p_date_to)
    or p_limit is null or p_limit < 1 or p_limit > 50
    or p_offset is null or p_offset < 0 or p_offset > 500000 then
    raise exception 'Invalid interview registry query' using errcode = '22023';
  end if;

  perform 1 from public.agencies where id = p_tenant_id for share;
  if not found then raise exception 'Workspace not found' using errcode = 'P0002'; end if;

  select payload into v_workspace
  from public.workspace_stores
  where tenant_id = p_tenant_id and store_key = 'workspace'
  for share;
  if v_workspace is null or jsonb_typeof(v_workspace->'interviews') is distinct from 'array' then
    return jsonb_build_object('projection_ready', false, 'rows', '[]'::jsonb, 'total', 0);
  end if;

  select count(*), count(distinct nullif(btrim(value->>'id'), ''))
    into v_expected_count, v_distinct_count
  from jsonb_array_elements(v_workspace->'interviews') as entry(value);
  if v_expected_count <> v_distinct_count
    or exists (
      select 1 from jsonb_array_elements(v_workspace->'interviews') as entry(value)
      where coalesce(btrim(value->>'id'), '') = ''
    ) then
    return jsonb_build_object('projection_ready', false, 'rows', '[]'::jsonb, 'total', 0);
  end if;

  select count(*) into v_registry_count
  from public.interviews where tenant_id = p_tenant_id;
  if v_registry_count <> v_expected_count
    or exists (
      select 1 from jsonb_array_elements(v_workspace->'interviews') as entry(value)
      where not exists (
        select 1 from public.interviews i
        where i.tenant_id = p_tenant_id and i.interview_id = entry.value->>'id'
      )
    )
    or exists (
      select 1 from public.interviews i
      where i.tenant_id = p_tenant_id
        and not exists (
          select 1 from jsonb_array_elements(v_workspace->'interviews') as entry(value)
          where entry.value->>'id' = i.interview_id
        )
    ) then
    return jsonb_build_object('projection_ready', false, 'rows', '[]'::jsonb, 'total', 0);
  end if;

  select count(*) into v_total
  from public.interviews i
  where i.tenant_id = p_tenant_id
    and (p_status is null or i.status = p_status)
    and (p_outcome is null or i.outcome = p_outcome)
    and (p_interview_type is null or i.interview_type = p_interview_type)
    and (p_candidate_id is null or i.candidate_record_id = p_candidate_id)
    and (p_requirement_id is null or i.requirement_record_id = p_requirement_id)
    and (p_interviewer is null or i.interviewer_key = lower(btrim(p_interviewer)))
    and (p_date_from is null or i.local_date >= p_date_from)
    and (p_date_to is null or i.local_date <= p_date_to)
    and (
      coalesce(btrim(p_query), '') = ''
      or to_tsvector('simple'::regconfig, coalesce(i.record_code, '') || ' ' || coalesce(i.candidate_name, '') || ' ' || coalesce(i.candidate_code, '') || ' ' || coalesce(i.client_name, '') || ' ' || coalesce(i.role, '') || ' ' || coalesce(i.round, '') || ' ' || coalesce(i.interviewer, '') || ' ' || coalesce(i.feedback, ''))
        @@ plainto_tsquery('simple'::regconfig, btrim(p_query))
    );

  select coalesce(jsonb_agg(page.row_data order by page.start_at_utc desc nulls last, page.interview_id asc), '[]'::jsonb)
    into v_rows
  from (
    select i.start_at_utc, i.interview_id,
      jsonb_build_object(
        'id', i.interview_id,
        'recordCode', i.record_code,
        'candidateId', i.candidate_record_id,
        'candidate', i.candidate_name,
        'candidateCode', i.candidate_code,
        'requirementId', i.requirement_record_id,
        'clientId', i.client_record_id,
        'client', i.client_name,
        'role', i.role,
        'round', i.round,
        'date', to_char(i.local_date, 'YYYY-MM-DD'),
        'time', to_char(i.local_time, 'HH24:MI'),
        'timeZone', i.time_zone,
        'durationMinutes', i.duration_minutes,
        'startAtUtc', i.start_at_utc,
        'endAtUtc', i.end_at_utc,
        'type', i.interview_type,
        'interviewer', i.interviewer,
        'meetingLink', i.meeting_link,
        'status', i.status,
        'outcome', i.outcome,
        'feedback', i.feedback,
        'followUpDate', i.follow_up_date,
        'cancelReason', i.cancel_reason,
        'createdAt', i.created_at,
        'createdBy', i.created_by,
        'updatedAt', i.updated_at,
        'updatedBy', i.updated_by,
        'history', coalesce((
          select jsonb_agg(
            jsonb_build_object(
              'id', e.event_id::text,
              'action', e.action,
              'changes', e.changed_fields,
              'from', e.from_snapshot,
              'to', e.to_snapshot,
              'actorId', e.actor_id,
              'actorName', e.actor_name,
              'at', e.occurred_at,
              'reason', e.reason
            ) order by e.occurred_at asc, e.event_id asc
          )
          from (
            select event_id, action, changed_fields, from_snapshot, to_snapshot, actor_id, actor_name, occurred_at, reason
            from public.interview_events
            where tenant_id = p_tenant_id and interview_id = i.interview_id
            order by occurred_at desc, event_id desc
            limit 20
          ) e
        ), '[]'::jsonb)
      ) as row_data
    from public.interviews i
    where i.tenant_id = p_tenant_id
      and (p_status is null or i.status = p_status)
      and (p_outcome is null or i.outcome = p_outcome)
      and (p_interview_type is null or i.interview_type = p_interview_type)
      and (p_candidate_id is null or i.candidate_record_id = p_candidate_id)
      and (p_requirement_id is null or i.requirement_record_id = p_requirement_id)
      and (p_interviewer is null or lower(i.interviewer) = lower(p_interviewer))
      and (p_date_from is null or i.local_date >= p_date_from)
      and (p_date_to is null or i.local_date <= p_date_to)
      and (
        coalesce(btrim(p_query), '') = ''
        or to_tsvector('simple'::regconfig, concat_ws(' ', i.record_code, i.candidate_name, i.candidate_code, i.client_name, i.role, i.round, i.interviewer, i.feedback))
          @@ plainto_tsquery('simple'::regconfig, btrim(p_query))
      )
    order by i.start_at_utc desc nulls last, i.interview_id asc
    limit p_limit offset p_offset
  ) page;

  return jsonb_build_object('projection_ready', true, 'rows', v_rows, 'total', v_total);
end;
$$;

revoke all on function public.recruitos_list_interview_registry(uuid,text,text,text,text,text,text,text,date,date,integer,integer) from public, anon, authenticated;
grant execute on function public.recruitos_list_interview_registry(uuid,text,text,text,text,text,text,text,date,date,integer,integer) to service_role;
comment on function public.recruitos_list_interview_registry(uuid,text,text,text,text,text,text,text,date,date,integer,integer)
  is 'Tenant-scoped interview list with exact workspace projection reconciliation, indexed filters, bounded search and stable pagination.';
