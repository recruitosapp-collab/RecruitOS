-- Bounded, tenant-scoped interview detail reads.
-- Candidate names are returned only when the verified credential has candidates:pii:read.
-- The Worker remains responsible for scope, role and plan authorization.
create or replace function public.recruitos_get_interview_registry_record(
  p_tenant_id uuid,
  p_record_id text,
  p_include_candidate_pii boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_workspace jsonb;
  v_interview jsonb;
  v_row public.interviews%rowtype;
  v_workspace_count bigint := 0;
  v_unique_count bigint := 0;
  v_registry_count bigint := 0;
  v_history jsonb := '[]'::jsonb;
  v_history_count bigint := 0;
  v_distinct_history_count bigint := 0;
  v_event_count bigint := 0;
  v_history_output jsonb := '[]'::jsonb;
  v_record jsonb;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'RecruitOS interview detail RPC is service-role only' using errcode = '42501';
  end if;
  if p_tenant_id is null
    or p_record_id is null
    or p_record_id = ''
    or char_length(p_record_id) > 100
    or p_record_id <> btrim(p_record_id)
    or p_record_id ~ '[[:cntrl:]]'
    or p_include_candidate_pii is null then
    raise exception 'RecruitOS interview detail query is invalid' using errcode = '22023';
  end if;

  perform 1 from public.agencies where id = p_tenant_id for share;
  if not found then raise exception 'RecruitOS workspace not found' using errcode = 'P0002'; end if;

  select payload into v_workspace
  from public.workspace_stores
  where tenant_id = p_tenant_id and store_key = 'workspace'
  for share;

  if v_workspace is null then
    if exists (select 1 from public.interviews i where i.tenant_id = p_tenant_id) then
      raise exception 'RecruitOS interview workspace snapshot is missing' using errcode = '22023';
    end if;
    v_workspace := '{"interviews":[]}'::jsonb;
  end if;
  if jsonb_typeof(v_workspace) is distinct from 'object'
    or jsonb_typeof(v_workspace->'interviews') is distinct from 'array' then
    raise exception 'RecruitOS interview compatibility snapshot is invalid' using errcode = '22023';
  end if;

  select count(*), count(distinct nullif(btrim(item.value->>'id'), ''))
    into v_workspace_count, v_unique_count
  from jsonb_array_elements(v_workspace->'interviews') as item(value);
  select count(*) into v_registry_count
  from public.interviews i
  where i.tenant_id = p_tenant_id;

  if v_workspace_count <> v_unique_count
    or exists (
      select 1 from jsonb_array_elements(v_workspace->'interviews') as item(value)
      where nullif(btrim(item.value->>'id'), '') is null
        or item.value->>'id' <> btrim(item.value->>'id')
    )
    or v_registry_count <> v_workspace_count
    or exists (
      select 1 from jsonb_array_elements(v_workspace->'interviews') as item(value)
      where not exists (
        select 1 from public.interviews i
        where i.tenant_id = p_tenant_id and i.interview_id = item.value->>'id'
      )
    )
    or exists (
      select 1 from public.interviews i
      where i.tenant_id = p_tenant_id
        and not exists (
          select 1 from jsonb_array_elements(v_workspace->'interviews') as item(value)
          where item.value->>'id' = i.interview_id
        )
    ) then
    return jsonb_build_object('rows', '[]'::jsonb, 'total', 0, 'projection_ready', false);
  end if;

  select item.value into v_interview
  from jsonb_array_elements(v_workspace->'interviews') as item(value)
  where item.value->>'id' = p_record_id;
  if not found then
    return jsonb_build_object('rows', '[]'::jsonb, 'total', 0, 'projection_ready', true);
  end if;

  select i.* into v_row
  from public.interviews i
  where i.tenant_id = p_tenant_id and i.interview_id = p_record_id;
  if not found then
    return jsonb_build_object('rows', '[]'::jsonb, 'total', 0, 'projection_ready', false);
  end if;

  if v_row.record_code is distinct from v_interview->>'recordCode'
    or v_row.candidate_record_id is distinct from v_interview->>'candidateId'
    or v_row.candidate_name is distinct from coalesce(v_interview->>'candidate', '')
    or v_row.candidate_code is distinct from coalesce(v_interview->>'candidateCode', '')
    or v_row.requirement_record_id is distinct from nullif(v_interview->>'requirementId', '')
    or v_row.client_record_id is distinct from nullif(v_interview->>'clientId', '')
    or v_row.client_name is distinct from coalesce(v_interview->>'client', '')
    or v_row.role is distinct from v_interview->>'role'
    or v_row.round is distinct from v_interview->>'round'
    or v_row.local_date is distinct from (v_interview->>'date')::date
    or v_row.local_time is distinct from (v_interview->>'time')::time
    or v_row.time_zone is distinct from v_interview->>'timeZone'
    or v_row.duration_minutes is distinct from (v_interview->>'durationMinutes')::integer
    or v_row.start_at_utc is distinct from nullif(v_interview->>'startAtUtc', '')::timestamptz
    or v_row.end_at_utc is distinct from nullif(v_interview->>'endAtUtc', '')::timestamptz
    or v_row.interview_type is distinct from v_interview->>'type'
    or v_row.interviewer is distinct from coalesce(v_interview->>'interviewer', '')
    or v_row.meeting_link is distinct from coalesce(v_interview->>'meetingLink', '')
    or v_row.status is distinct from v_interview->>'status'
    or v_row.outcome is distinct from coalesce(v_interview->>'outcome', '')
    or v_row.feedback is distinct from coalesce(v_interview->>'feedback', '')
    or v_row.follow_up_date is distinct from nullif(v_interview->>'followUpDate', '')::date
    or v_row.cancel_reason is distinct from coalesce(v_interview->>'cancelReason', '')
    or v_row.created_at is distinct from (v_interview->>'createdAt')::timestamptz
    or v_row.created_by is distinct from v_interview->>'createdBy'
    or v_row.updated_at is distinct from (v_interview->>'updatedAt')::timestamptz
    or v_row.updated_by is distinct from v_interview->>'updatedBy' then
    return jsonb_build_object('rows', '[]'::jsonb, 'total', 0, 'projection_ready', false);
  end if;

  v_history := case
    when v_interview->'history' is null or v_interview->'history' = 'null'::jsonb then '[]'::jsonb
    else v_interview->'history'
  end;
  if jsonb_typeof(v_history) is distinct from 'array' then
    raise exception 'RecruitOS interview history snapshot is invalid' using errcode = '22023';
  end if;
  select count(*), count(distinct nullif(btrim(item.value->>'id'), ''))
    into v_history_count, v_distinct_history_count
  from jsonb_array_elements(v_history) as item(value);
  select count(*) into v_event_count
  from public.interview_events e
  where e.tenant_id = p_tenant_id and e.interview_id = p_record_id;

  if v_history_count <> v_distinct_history_count
    or exists (
      select 1 from jsonb_array_elements(v_history) as item(value)
      where nullif(btrim(item.value->>'id'), '') is null
    )
    or v_event_count <> v_history_count
    or exists (
      select 1 from jsonb_array_elements(v_history) as item(value)
      where not exists (
        select 1 from public.interview_events e
        where e.tenant_id = p_tenant_id
          and e.interview_id = p_record_id
          and e.event_id::text = item.value->>'id'
          and e.action = item.value->>'action'
          and e.actor_id = item.value->>'actorId'
          and e.actor_name = item.value->>'actorName'
          and e.occurred_at is not distinct from nullif(item.value->>'at', '')::timestamptz
          and e.changed_fields is not distinct from item.value->'changes'
          and e.from_snapshot is not distinct from item.value->'from'
          and e.to_snapshot is not distinct from item.value->'to'
          and e.reason = coalesce(item.value->>'reason', '')
          and e.record_code = v_row.record_code
          and e.candidate_record_id = v_row.candidate_record_id
          and e.requirement_record_id is not distinct from v_row.requirement_record_id
          and e.client_record_id is not distinct from v_row.client_record_id
      )
    )
    or exists (
      select 1 from public.interview_events e
      where e.tenant_id = p_tenant_id and e.interview_id = p_record_id
        and not exists (
          select 1 from jsonb_array_elements(v_history) as item(value)
          where item.value->>'id' = e.event_id::text
        )
    ) then
    return jsonb_build_object('rows', '[]'::jsonb, 'total', 0, 'projection_ready', false);
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'eventId', recent.event_id,
    'action', recent.action,
    'changedFields', recent.changed_fields,
    'occurredAt', recent.occurred_at
  ) order by recent.occurred_at desc, recent.event_id desc), '[]'::jsonb)
  into v_history_output
  from (
    select e.event_id, e.action, e.changed_fields, e.occurred_at
    from public.interview_events e
    where e.tenant_id = p_tenant_id and e.interview_id = p_record_id
    order by e.occurred_at desc, e.event_id desc
    limit 50
  ) recent;

  v_record := jsonb_build_object(
    'id', v_row.interview_id,
    'recordCode', v_row.record_code,
    'candidateId', v_row.candidate_record_id,
    'candidateCode', v_row.candidate_code,
    'requirementId', v_row.requirement_record_id,
    'clientId', v_row.client_record_id,
    'client', v_row.client_name,
    'role', v_row.role,
    'round', v_row.round,
    'date', to_char(v_row.local_date, 'YYYY-MM-DD'),
    'time', to_char(v_row.local_time, 'HH24:MI'),
    'timeZone', v_row.time_zone,
    'durationMinutes', v_row.duration_minutes,
    'startAtUtc', v_row.start_at_utc,
    'endAtUtc', v_row.end_at_utc,
    'type', v_row.interview_type,
    'interviewer', v_row.interviewer,
    'meetingLink', v_row.meeting_link,
    'status', v_row.status,
    'outcome', v_row.outcome,
    'feedback', v_row.feedback,
    'followUpDate', v_row.follow_up_date,
    'cancelReason', v_row.cancel_reason,
    'history', v_history_output,
    'createdAt', v_row.created_at,
    'updatedAt', v_row.updated_at
  );
  if p_include_candidate_pii then
    v_record := v_record || jsonb_build_object('candidate', v_row.candidate_name);
  end if;

  return jsonb_build_object('rows', jsonb_build_array(v_record), 'total', 1, 'projection_ready', true);
end;
$$;

revoke all on function public.recruitos_get_interview_registry_record(uuid, text, boolean) from public, anon, authenticated, service_role;
grant execute on function public.recruitos_get_interview_registry_record(uuid, text, boolean) to service_role;
comment on function public.recruitos_get_interview_registry_record(uuid, text, boolean)
  is 'Bounded tenant-scoped interview detail read. Reconciles the full workspace snapshot and append-only interview events; candidate name is returned only for an authorized PII scope.';
