-- Bounded, tenant-scoped Submission/Pipeline list reads.
-- Depends on 20261126140000_recruitos_candidate_pipeline_atomic.sql and the candidate profile registry.
-- Source only: replay and rollback in disposable PostgreSQL before any Worker flag is enabled.

do $$
begin
  if to_regclass('public.agencies') is null
     or to_regclass('public.workspace_stores') is null
     or to_regclass('public.submissions') is null
     or to_regclass('public.pipeline_events') is null
     or to_regprocedure('public.recruitos_record_candidate_pipeline(uuid,jsonb,jsonb,jsonb,jsonb,jsonb)') is null then
    raise exception 'Apply the RecruitOS tenant and candidate pipeline migrations before the submission read API.';
  end if;
end;
$$;

create index if not exists submissions_tenant_stage_updated_read_idx
  on public.submissions (tenant_id, stage, updated_at desc nulls last, submission_id asc);
create index if not exists submissions_tenant_client_updated_read_idx
  on public.submissions (tenant_id, client_record_id, updated_at desc nulls last, submission_id asc)
  where client_record_id is not null;
create index if not exists submissions_tenant_requirement_updated_read_idx
  on public.submissions (tenant_id, requirement_record_id, updated_at desc nulls last, submission_id asc);
create index if not exists submissions_tenant_candidate_updated_read_idx
  on public.submissions (tenant_id, candidate_record_id, updated_at desc nulls last, submission_id asc);
create index if not exists submissions_tenant_recruiter_updated_read_idx
  on public.submissions (tenant_id, recruiter_id, updated_at desc nulls last, submission_id asc)
  where recruiter_id is not null;
create index if not exists submissions_tenant_vendor_updated_read_idx
  on public.submissions (tenant_id, vendor_id, updated_at desc nulls last, submission_id asc)
  where vendor_id is not null;

create or replace function public.recruitos_list_submission_registry(
  p_tenant_id uuid,
  p_status text default null,
  p_client_id text default null,
  p_requirement_id text default null,
  p_candidate_id text default null,
  p_recruiter_id text default null,
  p_vendor_id text default null,
  p_limit integer default 25,
  p_offset integer default 0
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_workspace jsonb;
  v_workspace_submissions jsonb := '[]'::jsonb;
  v_workspace_count bigint := 0;
  v_distinct_count bigint := 0;
  v_registry_count bigint := 0;
  v_workspace_pipeline_events jsonb := '[]'::jsonb;
  v_workspace_event_count bigint := 0;
  v_distinct_event_count bigint := 0;
  v_registry_event_count bigint := 0;
  v_projection_ready boolean := false;
  v_status text := nullif(trim(coalesce(p_status, '')), '');
  v_total bigint := 0;
  v_rows jsonb := '[]'::jsonb;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception using errcode = '42501', message = 'RecruitOS submission registry read RPC is service-role only.';
  end if;
  if p_tenant_id is null
     or (v_status is not null and v_status not in (
       'Submitted', 'Screening', 'Shortlisted', 'Interview', 'Offer', 'Offered',
       'Placed', 'Rejected', 'Withdrawn', 'Selected', 'Joined'
     ))
     or char_length(coalesce(p_client_id, '')) > 128
     or char_length(coalesce(p_requirement_id, '')) > 128
     or char_length(coalesce(p_candidate_id, '')) > 128
     or char_length(coalesce(p_recruiter_id, '')) > 128
     or char_length(coalesce(p_vendor_id, '')) > 128
     or p_limit is null or p_limit < 1 or p_limit > 50
     or p_offset is null or p_offset < 0 or p_offset > 500000 then
    raise exception using errcode = '22023', message = 'RecruitOS submission registry read filters are invalid.';
  end if;

  -- Writers take the agency row FOR UPDATE. The shared lock keeps the snapshot
  -- and relational submission projection stable while the exact-ID check runs.
  perform 1 from public.agencies where id = p_tenant_id for share;
  if not found then
    raise exception using errcode = '23503', message = 'RecruitOS submission registry tenant does not exist.';
  end if;

  select payload into v_workspace
    from public.workspace_stores
   where tenant_id = p_tenant_id and store_key = 'workspace'
   for share;
  if not found or jsonb_typeof(v_workspace) is distinct from 'object' then
    return jsonb_build_object('rows', '[]'::jsonb, 'total', 0, 'projection_ready', false);
  end if;

  if jsonb_typeof(v_workspace -> 'submissions') = 'array' then
    v_workspace_submissions := v_workspace -> 'submissions';
  elsif jsonb_typeof(v_workspace -> 'candidates') = 'array' then
    if exists (
      select 1
        from jsonb_array_elements(v_workspace -> 'candidates') as candidate_item(value)
       where jsonb_typeof(candidate_item.value) is distinct from 'object'
          or (
            candidate_item.value ? 'submissions'
            and candidate_item.value -> 'submissions' <> 'null'::jsonb
            and jsonb_typeof(candidate_item.value -> 'submissions') is distinct from 'array'
          )
    ) then
      return jsonb_build_object('rows', '[]'::jsonb, 'total', 0, 'projection_ready', false);
    end if;

    select coalesce(
      jsonb_agg(
        jsonb_set(
          submission_item.value,
          '{candidateId}',
          to_jsonb(coalesce(nullif(trim(submission_item.value ->> 'candidateId'), ''), nullif(trim(candidate_item.value ->> 'id'), ''))),
          true
        )
      ),
      '[]'::jsonb
    )
      into v_workspace_submissions
      from jsonb_array_elements(v_workspace -> 'candidates') as candidate_item(value)
      cross join lateral jsonb_array_elements(
        case
          when jsonb_typeof(candidate_item.value -> 'submissions') = 'array'
            then candidate_item.value -> 'submissions'
          else '[]'::jsonb
        end
      ) as submission_item(value);
  else
    return jsonb_build_object('rows', '[]'::jsonb, 'total', 0, 'projection_ready', false);
  end if;

  select count(*), count(distinct nullif(trim(item.value ->> 'id'), ''))
    into v_workspace_count, v_distinct_count
    from jsonb_array_elements(v_workspace_submissions) as item(value);
  if v_workspace_count <> v_distinct_count
     or exists (
       select 1
         from jsonb_array_elements(v_workspace_submissions) as item(value)
        where jsonb_typeof(item.value) is distinct from 'object'
           or nullif(trim(item.value ->> 'id'), '') is null
           or coalesce(nullif(trim(item.value ->> 'candidateId'), ''), nullif(trim(item.value ->> 'candidateRecordId'), '')) is null
           or nullif(trim(coalesce(item.value ->> 'requirementId', item.value ->> 'requirementRecordId')), '') is null
           or coalesce(nullif(trim(coalesce(item.value ->> 'stage', item.value ->> 'status')), ''), '') = ''
     ) then
    return jsonb_build_object('rows', '[]'::jsonb, 'total', 0, 'projection_ready', false);
  end if;

  if exists (
    select 1
      from jsonb_array_elements(v_workspace_submissions) as item(value)
     where item.value ? 'stageHistory'
       and item.value -> 'stageHistory' <> 'null'::jsonb
       and jsonb_typeof(item.value -> 'stageHistory') is distinct from 'array'
  ) then
    return jsonb_build_object('rows', '[]'::jsonb, 'total', 0, 'projection_ready', false);
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'event_id', history_item.value ->> 'id',
    'submission_id', submission_item.value ->> 'id',
    'candidate_record_id', coalesce(nullif(trim(submission_item.value ->> 'candidateId'), ''), nullif(trim(submission_item.value ->> 'candidateRecordId'), '')),
    'requirement_record_id', coalesce(nullif(trim(submission_item.value ->> 'requirementId'), ''), nullif(trim(submission_item.value ->> 'requirementRecordId'), '')),
    'client_record_id', nullif(trim(submission_item.value ->> 'clientId'), ''),
    'from_stage', nullif(trim(history_item.value ->> 'fromStage'), ''),
    'to_stage', coalesce(history_item.value ->> 'stage', history_item.value ->> 'toStage'),
    'action', history_item.value ->> 'action',
    'actor_id', history_item.value ->> 'actorId',
    'actor_name', history_item.value ->> 'actorName',
    'notes', coalesce(history_item.value ->> 'notes', ''),
    'occurred_at', history_item.value ->> 'at'
  )), '[]'::jsonb)
    into v_workspace_pipeline_events
    from jsonb_array_elements(v_workspace_submissions) as submission_item(value)
    cross join lateral jsonb_array_elements(
      case when jsonb_typeof(submission_item.value -> 'stageHistory') = 'array'
        then submission_item.value -> 'stageHistory' else '[]'::jsonb end
    ) as history_item(value);

  select count(*), count(distinct nullif(trim(item.value ->> 'event_id'), ''))
    into v_workspace_event_count, v_distinct_event_count
    from jsonb_array_elements(v_workspace_pipeline_events) as item(value);
  select count(*) into v_registry_count
    from public.submissions s
   where s.tenant_id = p_tenant_id;
  select count(*) into v_registry_event_count
    from public.pipeline_events e
   where e.tenant_id = p_tenant_id;

  -- Compare every snapshot ID and persisted lifecycle/attribution field. A partial,
  -- stale or legacy projection is never paged as if it were complete.
  v_projection_ready := v_workspace_count = v_registry_count
    and v_workspace_event_count = v_distinct_event_count
    and v_workspace_event_count = v_registry_event_count
    and not exists (
      select 1
        from jsonb_array_elements(v_workspace_submissions) as item(value)
       where not exists (
         select 1
           from public.submissions s
          where s.tenant_id = p_tenant_id
            and s.submission_id = trim(item.value ->> 'id')
            and s.candidate_record_id = trim(coalesce(item.value ->> 'candidateId', item.value ->> 'candidateRecordId'))
            and s.requirement_record_id = trim(coalesce(item.value ->> 'requirementId', item.value ->> 'requirementRecordId'))
            and s.client_record_id is not distinct from nullif(trim(item.value ->> 'clientId'), '')
            and s.recruiter_id is not distinct from nullif(trim(item.value ->> 'recruiterId'), '')
            and s.vendor_id is not distinct from nullif(trim(item.value ->> 'vendorId'), '')
            and s.source is not distinct from coalesce(nullif(item.value ->> 'source', ''), 'Direct')
            and s.stage = coalesce(nullif(item.value ->> 'stage', ''), nullif(item.value ->> 'status', ''))
            and s.notes is not distinct from coalesce(item.value ->> 'notes', '')
            and s.submitted_at is not distinct from nullif(item.value ->> 'submittedAt', '')::timestamptz
            and s.created_at is not distinct from nullif(item.value ->> 'createdAt', '')::timestamptz
            and s.created_by is not distinct from nullif(item.value ->> 'createdBy', '')
            and s.created_by_name is not distinct from nullif(item.value ->> 'createdByName', '')
            and s.updated_at is not distinct from nullif(item.value ->> 'updatedAt', '')::timestamptz
            and s.updated_by is not distinct from nullif(item.value ->> 'updatedBy', '')
            and s.updated_by_name is not distinct from nullif(item.value ->> 'updatedByName', '')
            and s.version = coalesce(nullif(item.value ->> 'version', '')::integer, 1)
            and s.server_created = coalesce((item.value ->> 'serverCreated')::boolean, false)
       )
    )
    and not exists (
      select 1
        from public.submissions s
       where s.tenant_id = p_tenant_id
         and not exists (
           select 1
             from jsonb_array_elements(v_workspace_submissions) as item(value)
            where item.value ->> 'id' = s.submission_id
         )
    )
    and not exists (
      select 1
        from jsonb_array_elements(v_workspace_pipeline_events) as item(value)
       where coalesce(item.value ->> 'event_id', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
          or not exists (
            select 1
              from public.pipeline_events e
             where e.tenant_id = p_tenant_id
               and e.event_id = (item.value ->> 'event_id')::uuid
               and e.submission_id = item.value ->> 'submission_id'
               and e.candidate_record_id = item.value ->> 'candidate_record_id'
               and e.requirement_record_id = item.value ->> 'requirement_record_id'
               and e.client_record_id is not distinct from item.value ->> 'client_record_id'
               and e.from_stage is not distinct from item.value ->> 'from_stage'
               and e.to_stage = item.value ->> 'to_stage'
               and e.action = item.value ->> 'action'
               and e.actor_id = item.value ->> 'actor_id'
               and e.actor_name = item.value ->> 'actor_name'
               and e.notes = item.value ->> 'notes'
               and e.occurred_at = (item.value ->> 'occurred_at')::timestamptz
          )
    )
    and not exists (
      select 1
        from public.pipeline_events e
       where e.tenant_id = p_tenant_id
         and not exists (
           select 1
             from jsonb_array_elements(v_workspace_pipeline_events) as item(value)
            where item.value ->> 'event_id' = e.event_id::text
         )
    );

  if not v_projection_ready then
    return jsonb_build_object('rows', '[]'::jsonb, 'total', 0, 'projection_ready', false);
  end if;

  select count(*) into v_total
    from public.submissions s
   where s.tenant_id = p_tenant_id
     and (v_status is null or s.stage = v_status)
     and (p_client_id is null or s.client_record_id = p_client_id)
     and (p_requirement_id is null or s.requirement_record_id = p_requirement_id)
     and (p_candidate_id is null or s.candidate_record_id = p_candidate_id)
     and (p_recruiter_id is null or s.recruiter_id = p_recruiter_id)
     and (p_vendor_id is null or s.vendor_id = p_vendor_id);

  select coalesce(jsonb_agg(page.row_data order by page.updated_at desc nulls last, page.submission_id asc), '[]'::jsonb)
    into v_rows
    from (
      select
        s.submission_id,
        s.updated_at,
        jsonb_build_object(
          'id', s.submission_id,
          'submissionId', s.submission_id,
          'candidateId', s.candidate_record_id,
          'requirementId', s.requirement_record_id,
          'clientId', s.client_record_id,
          'recruiterId', s.recruiter_id,
          'vendorId', s.vendor_id,
          'source', s.source,
          'stage', s.stage,
          'status', s.stage,
          'submittedAt', s.submitted_at,
          'updatedAt', s.updated_at,
          'pipelineHistory', coalesce((
            select jsonb_agg(history.row_data order by history.occurred_at asc, history.event_id asc)
              from (
                select e.event_id, e.occurred_at,
                  jsonb_build_object(
                    'eventId', e.event_id,
                    'fromStage', e.from_stage,
                    'toStage', e.to_stage,
                    'action', e.action,
                    'occurredAt', e.occurred_at
                  ) as row_data
                  from public.pipeline_events e
                 where e.tenant_id = s.tenant_id and e.submission_id = s.submission_id
                 order by e.occurred_at desc, e.event_id desc
                 limit 20
              ) history
          ), '[]'::jsonb)
        ) as row_data
      from public.submissions s
      where s.tenant_id = p_tenant_id
        and (v_status is null or s.stage = v_status)
        and (p_client_id is null or s.client_record_id = p_client_id)
        and (p_requirement_id is null or s.requirement_record_id = p_requirement_id)
        and (p_candidate_id is null or s.candidate_record_id = p_candidate_id)
        and (p_recruiter_id is null or s.recruiter_id = p_recruiter_id)
        and (p_vendor_id is null or s.vendor_id = p_vendor_id)
      order by s.updated_at desc nulls last, s.submission_id asc
      limit p_limit offset p_offset
    ) page;

  return jsonb_build_object('rows', v_rows, 'total', v_total, 'projection_ready', true);
end;
$$;

revoke all on function public.recruitos_list_submission_registry(uuid, text, text, text, text, text, text, integer, integer)
  from public, anon, authenticated, service_role;
grant execute on function public.recruitos_list_submission_registry(uuid, text, text, text, text, text, text, integer, integer)
  to service_role;

comment on function public.recruitos_list_submission_registry(uuid, text, text, text, text, text, text, integer, integer)
  is 'Bounded tenant-scoped Submission/Pipeline list read with exact workspace ID and lifecycle-field reconciliation. Candidate names and feedback are never projected.';
