-- Tenant-scoped, indexed candidate submission/pipeline reads.
-- Apply only after candidate pipeline, candidate registry and requirement registry migrations.
do $$
begin
 if to_regclass('public.agencies') is null or to_regclass('public.workspace_stores') is null
 or to_regclass('public.submissions') is null or to_regclass('public.pipeline_events') is null
 or to_regclass('public.candidates') is null or to_regclass('public.requirements') is null
 or to_regprocedure('public.recruitos_record_candidate_pipeline(uuid,jsonb,jsonb,jsonb,jsonb,jsonb)') is null
 or to_regclass('public.requirements_tenant_search_read_idx') is null then
  raise exception 'Apply the RecruitOS candidate pipeline, candidate registry and requirement registry migrations first.';
 end if;
end;
$$;
create index if not exists candidates_submission_search_read_gin_idx on public.candidates using gin(
 to_tsvector('simple'::regconfig,concat_ws(' ',candidate_record_id,record_code,full_name,role_title,location,experience_text,recruiter_name,vendor_name)));
create index if not exists submissions_tenant_updated_read_idx on public.submissions(tenant_id,updated_at desc nulls last,submission_id asc);
create index if not exists submissions_tenant_stage_updated_read_idx on public.submissions(tenant_id,stage,updated_at desc nulls last,submission_id asc);
create index if not exists submissions_tenant_recruiter_updated_read_idx on public.submissions(tenant_id,recruiter_id,updated_at desc nulls last,submission_id asc) where recruiter_id is not null;
create index if not exists submissions_tenant_vendor_updated_read_idx on public.submissions(tenant_id,vendor_id,updated_at desc nulls last,submission_id asc) where vendor_id is not null;
create index if not exists submissions_tenant_client_updated_read_idx on public.submissions(tenant_id,client_record_id,updated_at desc nulls last,submission_id asc) where client_record_id is not null;
create index if not exists submissions_tenant_source_updated_read_idx on public.submissions(tenant_id,lower(source),updated_at desc nulls last,submission_id asc);
create index if not exists submissions_tenant_date_read_idx on public.submissions(tenant_id,(coalesce(submitted_at,created_at)),submission_id);
create index if not exists submissions_tenant_search_read_gin_idx on public.submissions using gin(
 to_tsvector('simple'::regconfig,concat_ws(' ',submission_id,candidate_record_id,requirement_record_id,client_record_id,recruiter_id,vendor_id,source,stage,notes)));

create or replace function public.recruitos_list_submission_registry(
 p_tenant_id uuid,p_query text default '',p_stage text default null,p_source text default null,
 p_candidate_id text default null,p_requirement_id text default null,p_client_id text default null,
 p_recruiter_id text default null,p_vendor_id text default null,p_date_from date default null,p_date_to date default null,
 p_limit integer default 25,p_offset integer default 0
) returns jsonb language plpgsql security definer set search_path=pg_catalog,pg_temp
as $$
declare
 v_workspace jsonb;v_query text:=btrim(coalesce(p_query,''));v_tsquery tsquery;
 v_stage text:=nullif(btrim(coalesce(p_stage,'')),'');v_source text:=nullif(btrim(coalesce(p_source,'')),'');
 v_candidate_id text:=nullif(btrim(coalesce(p_candidate_id,'')),'');v_requirement_id text:=nullif(btrim(coalesce(p_requirement_id,'')),'');
 v_client_id text:=nullif(btrim(coalesce(p_client_id,'')),'');v_recruiter_id text:=nullif(btrim(coalesce(p_recruiter_id,'')),'');v_vendor_id text:=nullif(btrim(coalesce(p_vendor_id,'')),'');
 v_candidate_count bigint:=0;v_candidate_distinct bigint:=0;v_requirement_count bigint:=0;v_requirement_distinct bigint:=0;
 v_submission_count bigint:=0;v_submission_distinct bigint:=0;v_event_count bigint:=0;v_event_distinct bigint:=0;
 v_registry_count bigint:=0;v_registry_event_count bigint:=0;v_total bigint:=0;v_rows jsonb:='[]'::jsonb;
begin
 if coalesce(auth.role(),'')<>'service_role' then raise exception 'RecruitOS submission registry RPC is service-role only' using errcode='42501';end if;
 if p_tenant_id is null or char_length(v_query)>120
 or(v_stage is not null and v_stage not in('Submitted','Screening','Shortlisted','Interview','Selected','Offer','Offered','Placed','Rejected','Withdrawn','Joined'))
 or char_length(coalesce(v_source,''))>80 or char_length(coalesce(v_candidate_id,''))>128 or char_length(coalesce(v_requirement_id,''))>128
 or char_length(coalesce(v_client_id,''))>128 or char_length(coalesce(v_recruiter_id,''))>128 or char_length(coalesce(v_vendor_id,''))>128
 or(p_date_from is not null and p_date_to is not null and p_date_from>p_date_to)
 or p_limit is null or p_limit<1 or p_limit>50 or p_offset is null or p_offset<0 or p_offset>500000 then
  raise exception 'Invalid submission registry query' using errcode='22023';
 end if;
 if v_query<>'' then v_tsquery:=plainto_tsquery('simple'::regconfig,v_query);end if;
 perform 1 from public.agencies where id=p_tenant_id for share;
 if not found then raise exception 'Workspace not found' using errcode='P0002';end if;
 select payload into v_workspace from public.workspace_stores where tenant_id=p_tenant_id and store_key='workspace' for share;
 if v_workspace is null or jsonb_typeof(v_workspace) is distinct from 'object'
 or jsonb_typeof(v_workspace->'candidates') is distinct from 'array' or jsonb_typeof(v_workspace->'requirements') is distinct from 'array' then
  return jsonb_build_object('projection_ready',false,'rows','[]'::jsonb,'total',0);
 end if;
 if exists(select 1 from jsonb_array_elements(v_workspace->'candidates') c(candidate)
  where coalesce(btrim(c.candidate->>'id'),'')=''
   or(c.candidate?'submissions' and jsonb_typeof(c.candidate->'submissions') is distinct from 'array')
   or exists(select 1 from jsonb_array_elements(coalesce(c.candidate->'submissions','[]'::jsonb)) s(submission)
    where s.submission?'stageHistory' and jsonb_typeof(s.submission->'stageHistory') is distinct from 'array'))
 or exists(select 1 from jsonb_array_elements(v_workspace->'requirements') r(requirement) where coalesce(btrim(r.requirement->>'id'),'')='') then
  return jsonb_build_object('projection_ready',false,'rows','[]'::jsonb,'total',0);
 end if;
 select count(*),count(distinct nullif(btrim(c.candidate->>'id'),'')) into v_candidate_count,v_candidate_distinct from jsonb_array_elements(v_workspace->'candidates') c(candidate);
 select count(*),count(distinct nullif(btrim(r.requirement->>'id'),'')) into v_requirement_count,v_requirement_distinct from jsonb_array_elements(v_workspace->'requirements') r(requirement);
 select count(*),count(distinct nullif(btrim(s.submission->>'id'),'')) into v_submission_count,v_submission_distinct
 from jsonb_array_elements(v_workspace->'candidates') c(candidate) cross join lateral jsonb_array_elements(coalesce(c.candidate->'submissions','[]'::jsonb)) s(submission);
 select count(*),count(distinct nullif(btrim(h.history->>'id'),'')) into v_event_count,v_event_distinct
 from jsonb_array_elements(v_workspace->'candidates') c(candidate) cross join lateral jsonb_array_elements(coalesce(c.candidate->'submissions','[]'::jsonb)) s(submission)
 cross join lateral jsonb_array_elements(coalesce(s.submission->'stageHistory','[]'::jsonb)) h(history);
 if v_candidate_count<>v_candidate_distinct or v_requirement_count<>v_requirement_distinct or v_submission_count<>v_submission_distinct or v_event_count<>v_event_distinct then
  return jsonb_build_object('projection_ready',false,'rows','[]'::jsonb,'total',0);
 end if;
 select count(*) into v_registry_count from public.submissions where tenant_id=p_tenant_id;
 select count(*) into v_registry_event_count from public.pipeline_events where tenant_id=p_tenant_id;
 if(select count(*) from public.candidates where tenant_id=p_tenant_id)<>v_candidate_count
 or(select count(*) from public.requirements where tenant_id=p_tenant_id)<>v_requirement_count
 or v_registry_count<>v_submission_count or v_registry_event_count<>v_event_count
 or exists(select 1 from jsonb_array_elements(v_workspace->'candidates') c(candidate) where not exists(select 1 from public.candidates x where x.tenant_id=p_tenant_id and x.candidate_record_id=c.candidate->>'id'))
 or exists(select 1 from public.candidates x where x.tenant_id=p_tenant_id and not exists(select 1 from jsonb_array_elements(v_workspace->'candidates') c(candidate) where c.candidate->>'id'=x.candidate_record_id))
 or exists(select 1 from jsonb_array_elements(v_workspace->'requirements') r(requirement) where not exists(select 1 from public.requirements x where x.tenant_id=p_tenant_id and x.requirement_id=r.requirement->>'id'))
 or exists(select 1 from public.requirements x where x.tenant_id=p_tenant_id and not exists(select 1 from jsonb_array_elements(v_workspace->'requirements') r(requirement) where r.requirement->>'id'=x.requirement_id))
 or exists(select 1 from jsonb_array_elements(v_workspace->'candidates') c(candidate)
  cross join lateral jsonb_array_elements(coalesce(c.candidate->'submissions','[]'::jsonb)) s(submission)
  where not exists(select 1 from public.submissions x where x.tenant_id=p_tenant_id and x.submission_id=s.submission->>'id'
   and x.candidate_record_id=c.candidate->>'id' and x.requirement_record_id=s.submission->>'requirementId'
   and x.stage=s.submission->>'stage' and x.source=coalesce(nullif(s.submission->>'source',''),'Direct') and x.notes=coalesce(s.submission->>'notes','')
   and x.recruiter_id is not distinct from nullif(s.submission->>'recruiterId','') and x.vendor_id is not distinct from nullif(s.submission->>'vendorId','')
   and x.client_record_id is not distinct from nullif(s.submission->>'clientId','')))
 or exists(select 1 from public.submissions x where x.tenant_id=p_tenant_id and not exists(
  select 1 from jsonb_array_elements(v_workspace->'candidates') c(candidate) cross join lateral jsonb_array_elements(coalesce(c.candidate->'submissions','[]'::jsonb)) s(submission)
  where s.submission->>'id'=x.submission_id and c.candidate->>'id'=x.candidate_record_id))
 or exists(select 1 from jsonb_array_elements(v_workspace->'candidates') c(candidate)
  cross join lateral jsonb_array_elements(coalesce(c.candidate->'submissions','[]'::jsonb)) s(submission)
  cross join lateral jsonb_array_elements(coalesce(s.submission->'stageHistory','[]'::jsonb)) h(history)
  where not exists(select 1 from public.pipeline_events e where e.tenant_id=p_tenant_id and e.event_id::text=h.history->>'id'
   and e.submission_id=s.submission->>'id' and e.candidate_record_id=c.candidate->>'id' and e.requirement_record_id=s.submission->>'requirementId'
   and e.client_record_id is not distinct from nullif(s.submission->>'clientId','') and e.from_stage is not distinct from nullif(h.history->>'fromStage','')
   and e.to_stage=h.history->>'stage' and e.action=h.history->>'action' and e.actor_id=h.history->>'actorId'
   and e.actor_name=h.history->>'actorName' and e.notes=coalesce(h.history->>'notes','') and e.occurred_at=(h.history->>'at')::timestamptz))
 or exists(select 1 from public.pipeline_events e where e.tenant_id=p_tenant_id and not exists(
  select 1 from jsonb_array_elements(v_workspace->'candidates') c(candidate) cross join lateral jsonb_array_elements(coalesce(c.candidate->'submissions','[]'::jsonb)) s(submission)
  cross join lateral jsonb_array_elements(coalesce(s.submission->'stageHistory','[]'::jsonb)) h(history) where h.history->>'id'=e.event_id::text)) then
  return jsonb_build_object('projection_ready',false,'rows','[]'::jsonb,'total',0);
 end if;

 select count(*) into v_total from public.submissions s join public.candidates c on c.tenant_id=s.tenant_id and c.candidate_record_id=s.candidate_record_id
 join public.requirements r on r.tenant_id=s.tenant_id and r.requirement_id=s.requirement_record_id
 where s.tenant_id=p_tenant_id and(v_stage is null or s.stage=v_stage)and(v_source is null or lower(s.source)=lower(v_source))
 and(v_candidate_id is null or s.candidate_record_id=v_candidate_id)and(v_requirement_id is null or s.requirement_record_id=v_requirement_id)
 and(v_client_id is null or s.client_record_id=v_client_id or (s.client_record_id is null and r.client_id=v_client_id))and(v_recruiter_id is null or s.recruiter_id=v_recruiter_id)
 and(v_vendor_id is null or s.vendor_id=v_vendor_id)and(p_date_from is null or coalesce(s.submitted_at,s.created_at)>=(p_date_from::timestamp at time zone 'UTC'))
 and(p_date_to is null or coalesce(s.submitted_at,s.created_at)<((p_date_to+1)::timestamp at time zone 'UTC'))
 and(v_query='' or to_tsvector('simple'::regconfig,concat_ws(' ',s.submission_id,s.candidate_record_id,s.requirement_record_id,s.client_record_id,s.recruiter_id,s.vendor_id,s.source,s.stage,s.notes))@@v_tsquery
  or to_tsvector('simple'::regconfig,concat_ws(' ',c.candidate_record_id,c.record_code,c.full_name,c.role_title,c.location,c.experience_text,c.recruiter_name,c.vendor_name))@@v_tsquery
  or to_tsvector('simple'::regconfig,coalesce(r.requirement_id,'')||' '||coalesce(r.requirement_code,'')||' '||coalesce(r.title,'')||' '||coalesce(r.client_name_snapshot,'')||' '||coalesce(r.location,'')||' '||coalesce(r.description,'')||' '||coalesce(r.recruiter_name_snapshot,'')||' '||coalesce(r.account_manager_name_snapshot,'')||' '||coalesce(r.skills::text,''))@@v_tsquery);
 select coalesce(jsonb_agg(p.row_data order by p.updated_at desc nulls last,p.submission_id asc),'[]'::jsonb) into v_rows from(
  select s.updated_at,s.submission_id,jsonb_build_object(
   'id',s.submission_id,'candidateId',s.candidate_record_id,'candidate',coalesce(c.full_name,''),'candidateCode',coalesce(c.record_code,''),
   'candidateStatus',c.status,'requirementId',s.requirement_record_id,'requirement',r.title,'requirementCode',coalesce(r.requirement_code,''),
   'requirementStatus',r.status,'clientId',coalesce(s.client_record_id,r.client_id),'client',r.client_name_snapshot,
   'recruiterId',s.recruiter_id,'vendorId',s.vendor_id,'source',s.source,'stage',s.stage,'notes',s.notes,'submittedAt',s.submitted_at,
   'createdAt',s.created_at,'createdBy',s.created_by,'createdByName',s.created_by_name,'updatedAt',s.updated_at,'updatedBy',s.updated_by,
   'updatedByName',s.updated_by_name,'version',s.version,'serverCreated',s.server_created,
   'history',coalesce((select jsonb_agg(jsonb_build_object('id',e.event_id::text,'action',e.action,'fromStage',coalesce(e.from_stage,''),'stage',e.to_stage,
    'actorId',e.actor_id,'actorName',e.actor_name,'at',e.occurred_at,'notes',e.notes)order by e.occurred_at asc,e.event_id asc)
    from(select event_id,action,from_stage,to_stage,actor_id,actor_name,occurred_at,notes from public.pipeline_events where tenant_id=p_tenant_id and submission_id=s.submission_id
     order by occurred_at desc,event_id desc limit 20)e),'[]'::jsonb)) as row_data
  from public.submissions s join public.candidates c on c.tenant_id=s.tenant_id and c.candidate_record_id=s.candidate_record_id
  join public.requirements r on r.tenant_id=s.tenant_id and r.requirement_id=s.requirement_record_id
  where s.tenant_id=p_tenant_id and(v_stage is null or s.stage=v_stage)and(v_source is null or lower(s.source)=lower(v_source))
  and(v_candidate_id is null or s.candidate_record_id=v_candidate_id)and(v_requirement_id is null or s.requirement_record_id=v_requirement_id)
  and(v_client_id is null or s.client_record_id=v_client_id or (s.client_record_id is null and r.client_id=v_client_id))and(v_recruiter_id is null or s.recruiter_id=v_recruiter_id)
  and(v_vendor_id is null or s.vendor_id=v_vendor_id)and(p_date_from is null or coalesce(s.submitted_at,s.created_at)>=(p_date_from::timestamp at time zone 'UTC'))
  and(p_date_to is null or coalesce(s.submitted_at,s.created_at)<((p_date_to+1)::timestamp at time zone 'UTC'))
  and(v_query='' or to_tsvector('simple'::regconfig,concat_ws(' ',s.submission_id,s.candidate_record_id,s.requirement_record_id,s.client_record_id,s.recruiter_id,s.vendor_id,s.source,s.stage,s.notes))@@v_tsquery
   or to_tsvector('simple'::regconfig,concat_ws(' ',c.candidate_record_id,c.record_code,c.full_name,c.role_title,c.location,c.experience_text,c.recruiter_name,c.vendor_name))@@v_tsquery
   or to_tsvector('simple'::regconfig,coalesce(r.requirement_id,'')||' '||coalesce(r.requirement_code,'')||' '||coalesce(r.title,'')||' '||coalesce(r.client_name_snapshot,'')||' '||coalesce(r.location,'')||' '||coalesce(r.description,'')||' '||coalesce(r.recruiter_name_snapshot,'')||' '||coalesce(r.account_manager_name_snapshot,'')||' '||coalesce(r.skills::text,''))@@v_tsquery)
  order by s.updated_at desc nulls last,s.submission_id asc limit p_limit offset p_offset
 )p;
 return jsonb_build_object('projection_ready',true,'rows',v_rows,'total',v_total);
end;
$$;
revoke all on function public.recruitos_list_submission_registry(uuid,text,text,text,text,text,text,text,text,date,date,integer,integer) from public,anon,authenticated,service_role;
grant execute on function public.recruitos_list_submission_registry(uuid,text,text,text,text,text,text,text,text,date,date,integer,integer) to service_role;
comment on function public.recruitos_list_submission_registry(uuid,text,text,text,text,text,text,text,text,date,date,integer,integer)
 is 'Tenant-scoped submission/pipeline read with exact workspace and append-only event reconciliation, indexed search and stable pagination.';
