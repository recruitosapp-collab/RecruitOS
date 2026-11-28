-- Bounded, tenant-scoped Submission/Pipeline detail reads; candidate name is gated at the database boundary.
-- Source only: replay and rollback in disposable PostgreSQL before enabling any Worker flag.
do $$
begin
  if to_regclass('public.agencies') is null or to_regclass('public.workspace_stores') is null
     or to_regclass('public.submissions') is null or to_regclass('public.pipeline_events') is null
     or to_regclass('public.candidates') is null
     or to_regprocedure('public.recruitos_record_candidate_pipeline(uuid,jsonb,jsonb,jsonb,jsonb,jsonb)') is null
     or to_regprocedure('public.recruitos_list_submission_registry(uuid,text,text,text,text,text,text,integer,integer)') is null then
    raise exception 'Apply the RecruitOS candidate, pipeline and submission registry migrations before the submission detail read API.';
  end if;
end;
$$;
create or replace function public.recruitos_get_submission_registry_record(p_tenant_id uuid,p_record_id text,p_include_candidate_pii boolean default false)
returns jsonb language plpgsql security definer set search_path=pg_catalog,pg_temp
as $function$
declare
  v_workspace jsonb; v_workspace_submissions jsonb:='[]'::jsonb; v_workspace_events jsonb:='[]'::jsonb;
  v_workspace_count bigint:=0; v_unique_count bigint:=0; v_registry_count bigint:=0;
  v_event_count bigint:=0; v_distinct_event_count bigint:=0; v_registry_event_count bigint:=0;
  v_projection_ready boolean:=false; v_submission jsonb; v_candidate jsonb;
  v_submission_row public.submissions%rowtype; v_candidate_row public.candidates%rowtype;
  v_history jsonb:='[]'::jsonb; v_record jsonb;
begin
  if coalesce(auth.role(),'')<>'service_role' then raise exception 'RecruitOS submission detail RPC is service-role only' using errcode='42501'; end if;
  if p_tenant_id is null or p_record_id is null or p_record_id='' or char_length(p_record_id)>128
     or p_record_id<>btrim(p_record_id) or p_record_id~'[[:cntrl:]]' or p_include_candidate_pii is null then
    raise exception 'RecruitOS submission detail query is invalid' using errcode='22023';
  end if;
  perform 1 from public.agencies where id=p_tenant_id for share;
  if not found then raise exception 'RecruitOS workspace not found' using errcode='P0002'; end if;
  select payload into v_workspace from public.workspace_stores where tenant_id=p_tenant_id and store_key='workspace' for share;
  if not found or jsonb_typeof(v_workspace) is distinct from 'object' then return jsonb_build_object('rows','[]'::jsonb,'total',0,'projection_ready',false); end if;
  if jsonb_typeof(v_workspace->'submissions')='array' then
    v_workspace_submissions:=v_workspace->'submissions';
  elsif jsonb_typeof(v_workspace->'candidates')='array' then
    if exists(select 1 from jsonb_array_elements(v_workspace->'candidates') c(value)
      where jsonb_typeof(c.value) is distinct from 'object'
        or (c.value?'submissions' and c.value->'submissions'<>'null'::jsonb and jsonb_typeof(c.value->'submissions') is distinct from 'array')) then
      return jsonb_build_object('rows','[]'::jsonb,'total',0,'projection_ready',false);
    end if;
    select coalesce(jsonb_agg(jsonb_set(s.value,'{candidateId}',to_jsonb(coalesce(nullif(trim(s.value->>'candidateId'),''),nullif(trim(c.value->>'id'),''))),true)),'[]'::jsonb)
      into v_workspace_submissions
      from jsonb_array_elements(v_workspace->'candidates') c(value)
      cross join lateral jsonb_array_elements(case when jsonb_typeof(c.value->'submissions')='array' then c.value->'submissions' else '[]'::jsonb end) s(value);
  else
    return jsonb_build_object('rows','[]'::jsonb,'total',0,'projection_ready',false);
  end if;
  select count(*),count(distinct nullif(trim(i.value->>'id'),'')) into v_workspace_count,v_unique_count
  from jsonb_array_elements(v_workspace_submissions) i(value);
  if v_workspace_count<>v_unique_count or exists(
    select 1 from jsonb_array_elements(v_workspace_submissions) i(value)
    where jsonb_typeof(i.value) is distinct from 'object'
      or nullif(trim(i.value->>'id'),'') is null
      or coalesce(nullif(trim(i.value->>'candidateId'),''),nullif(trim(i.value->>'candidateRecordId'),'')) is null
      or nullif(trim(coalesce(i.value->>'requirementId',i.value->>'requirementRecordId')),'') is null
      or coalesce(nullif(trim(coalesce(i.value->>'stage',i.value->>'status')),''),'')=''
      or (i.value?'stageHistory' and i.value->'stageHistory'<>'null'::jsonb and jsonb_typeof(i.value->'stageHistory') is distinct from 'array')
  ) then return jsonb_build_object('rows','[]'::jsonb,'total',0,'projection_ready',false); end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'event_id',h.value->>'id','submission_id',s.value->>'id',
    'candidate_record_id',coalesce(nullif(trim(s.value->>'candidateId'),''),nullif(trim(s.value->>'candidateRecordId'),'')),
    'requirement_record_id',coalesce(nullif(trim(s.value->>'requirementId'),''),nullif(trim(s.value->>'requirementRecordId'),'')),
    'client_record_id',nullif(trim(s.value->>'clientId'),''),
    'from_stage',nullif(trim(h.value->>'fromStage'),''),
    'to_stage',coalesce(h.value->>'stage',h.value->>'toStage'),
    'action',h.value->>'action','actor_id',h.value->>'actorId','actor_name',h.value->>'actorName',
    'notes',coalesce(h.value->>'notes',''),'occurred_at',h.value->>'at'
  )),'[]'::jsonb) into v_workspace_events
  from jsonb_array_elements(v_workspace_submissions) s(value)
  cross join lateral jsonb_array_elements(case when jsonb_typeof(s.value->'stageHistory')='array' then s.value->'stageHistory' else '[]'::jsonb end) h(value);
  select count(*),count(distinct nullif(trim(i.value->>'event_id'),'')) into v_event_count,v_distinct_event_count from jsonb_array_elements(v_workspace_events) i(value);
  select count(*) into v_registry_count from public.submissions s where s.tenant_id=p_tenant_id;
  select count(*) into v_registry_event_count from public.pipeline_events e where e.tenant_id=p_tenant_id;
  v_projection_ready:=v_workspace_count=v_registry_count and v_event_count=v_distinct_event_count and v_event_count=v_registry_event_count
    and not exists(
      select 1 from jsonb_array_elements(v_workspace_submissions) i(value)
      where not exists(select 1 from public.submissions s where s.tenant_id=p_tenant_id and s.submission_id=trim(i.value->>'id')
        and s.candidate_record_id=trim(coalesce(i.value->>'candidateId',i.value->>'candidateRecordId'))
        and s.requirement_record_id=trim(coalesce(i.value->>'requirementId',i.value->>'requirementRecordId'))
        and s.client_record_id is not distinct from nullif(trim(i.value->>'clientId'),'')
        and s.recruiter_id is not distinct from nullif(trim(i.value->>'recruiterId'),'')
        and s.vendor_id is not distinct from nullif(trim(i.value->>'vendorId'),'')
        and s.source is not distinct from coalesce(nullif(i.value->>'source',''),'Direct')
        and s.stage=coalesce(nullif(i.value->>'stage',''),nullif(i.value->>'status',''))
        and s.notes is not distinct from coalesce(i.value->>'notes','')
        and s.submitted_at is not distinct from nullif(i.value->>'submittedAt','')::timestamptz
        and s.created_at is not distinct from nullif(i.value->>'createdAt','')::timestamptz
        and s.created_by is not distinct from nullif(i.value->>'createdBy','')
        and s.created_by_name is not distinct from nullif(i.value->>'createdByName','')
        and s.updated_at is not distinct from nullif(i.value->>'updatedAt','')::timestamptz
        and s.updated_by is not distinct from nullif(i.value->>'updatedBy','')
        and s.updated_by_name is not distinct from nullif(i.value->>'updatedByName','')
        and s.version=coalesce(nullif(i.value->>'version','')::integer,1)
        and s.server_created=coalesce((i.value->>'serverCreated')::boolean,false))
    )
    and not exists(select 1 from public.submissions s where s.tenant_id=p_tenant_id and not exists(select 1 from jsonb_array_elements(v_workspace_submissions) i(value) where i.value->>'id'=s.submission_id))
    and not exists(
      select 1 from jsonb_array_elements(v_workspace_events) i(value)
      where coalesce(i.value->>'event_id','') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
        or not exists(select 1 from public.pipeline_events e where e.tenant_id=p_tenant_id and e.event_id=(i.value->>'event_id')::uuid
          and e.submission_id=i.value->>'submission_id' and e.candidate_record_id=i.value->>'candidate_record_id'
          and e.requirement_record_id=i.value->>'requirement_record_id' and e.client_record_id is not distinct from i.value->>'client_record_id'
          and e.from_stage is not distinct from i.value->>'from_stage' and e.to_stage=i.value->>'to_stage'
          and e.action=i.value->>'action' and e.actor_id=i.value->>'actor_id' and e.actor_name=i.value->>'actor_name'
          and e.notes=i.value->>'notes' and e.occurred_at=(i.value->>'occurred_at')::timestamptz))
    and not exists(select 1 from public.pipeline_events e where e.tenant_id=p_tenant_id and not exists(select 1 from jsonb_array_elements(v_workspace_events) i(value) where i.value->>'event_id'=e.event_id::text));
  if not v_projection_ready then return jsonb_build_object('rows','[]'::jsonb,'total',0,'projection_ready',false); end if;
  select i.value into v_submission from jsonb_array_elements(v_workspace_submissions) i(value) where i.value->>'id'=p_record_id;
  if not found then return jsonb_build_object('rows','[]'::jsonb,'total',0,'projection_ready',true); end if;
  select s.* into v_submission_row from public.submissions s where s.tenant_id=p_tenant_id and s.submission_id=p_record_id;
  if not found then return jsonb_build_object('rows','[]'::jsonb,'total',0,'projection_ready',false); end if;
  select coalesce(jsonb_agg(h.row_data order by h.occurred_at asc,h.event_id asc),'[]'::jsonb) into v_history
  from (select e.event_id,e.occurred_at,jsonb_build_object('eventId',e.event_id,'fromStage',e.from_stage,'toStage',e.to_stage,'action',e.action,'occurredAt',e.occurred_at) row_data
    from public.pipeline_events e where e.tenant_id=p_tenant_id and e.submission_id=p_record_id
    order by e.occurred_at desc,e.event_id desc limit 50) h;
  v_record:=jsonb_build_object('id',v_submission_row.submission_id,'submissionId',v_submission_row.submission_id,
    'candidateId',v_submission_row.candidate_record_id,'requirementId',v_submission_row.requirement_record_id,
    'clientId',v_submission_row.client_record_id,'recruiterId',v_submission_row.recruiter_id,'vendorId',v_submission_row.vendor_id,
    'source',v_submission_row.source,'stage',v_submission_row.stage,'status',v_submission_row.stage,
    'submittedAt',v_submission_row.submitted_at,'createdAt',v_submission_row.created_at,'updatedAt',v_submission_row.updated_at,'pipelineHistory',v_history);
  if p_include_candidate_pii then
    if jsonb_typeof(v_workspace->'candidates') is distinct from 'array' then return jsonb_build_object('rows','[]'::jsonb,'total',0,'projection_ready',false); end if;
    select i.value into v_candidate from jsonb_array_elements(v_workspace->'candidates') i(value) where i.value->>'id'=v_submission_row.candidate_record_id;
    if not found then return jsonb_build_object('rows','[]'::jsonb,'total',0,'projection_ready',false); end if;
    select c.* into v_candidate_row from public.candidates c where c.tenant_id=p_tenant_id and c.candidate_record_id=v_submission_row.candidate_record_id;
    if not found or jsonb_typeof(v_candidate_row.profile_snapshot) is distinct from 'object'
      or v_candidate_row.profile_snapshot->>'name' is distinct from v_candidate->>'name'
      or v_candidate_row.full_name is distinct from nullif(v_candidate->>'name','') then
      return jsonb_build_object('rows','[]'::jsonb,'total',0,'projection_ready',false);
    end if;
    v_record:=v_record||jsonb_build_object('candidateName',coalesce(v_candidate_row.full_name,''));
  end if;
  return jsonb_build_object('rows',jsonb_build_array(v_record),'total',1,'projection_ready',true);
end;
$function$;
revoke all on function public.recruitos_get_submission_registry_record(uuid,text,boolean) from public,anon,authenticated,service_role;
grant execute on function public.recruitos_get_submission_registry_record(uuid,text,boolean) to service_role;
comment on function public.recruitos_get_submission_registry_record(uuid,text,boolean)
  is 'Bounded tenant-scoped submission detail read with full source reconciliation and database-level candidate PII gating.';
