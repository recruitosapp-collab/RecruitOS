-- Precise transactional webhook events from append-only candidate pipeline events.
-- Workspace compatibility emission remains for legacy writes without persisted pipeline events.
do $$
begin
  if to_regclass('public.pipeline_events') is null or to_regclass('public.recruitos_webhook_events') is null
     or to_regclass('public.recruitos_webhook_deliveries') is null
     or to_regprocedure('public.recruitos_enqueue_webhook_event(uuid,uuid,uuid,text,text,text,text,jsonb)') is null
     or to_regprocedure('public.recruitos_workspace_webhook_outbox_trigger()') is null then
    raise exception 'Apply RecruitOS webhook persistence and candidate pipeline migrations before submission outbox hooks.';
  end if;
end;
$$;
create or replace function public.recruitos_emit_submission_workspace_changes(p_tenant_id uuid,p_updated_at timestamptz,p_old_rows jsonb,p_new_rows jsonb)
returns void language plpgsql security definer set search_path=pg_catalog,pg_temp
as $function$
declare v_new jsonb; v_old jsonb; v_id text; v_event_type text; v_fields jsonb; v_event_id uuid; v_key text; v_new_history jsonb; v_old_history jsonb;
begin
  for v_new in select value from jsonb_array_elements(case when jsonb_typeof(p_new_rows)='array' then p_new_rows else '[]'::jsonb end) loop
    v_id:=coalesce(v_new->>'id',v_new->>'submissionId');
    if v_id is null or length(v_id) not between 1 and 256 then continue; end if;
    v_old:=null;
    select value into v_old from jsonb_array_elements(case when jsonb_typeof(p_old_rows)='array' then p_old_rows else '[]'::jsonb end)
    where coalesce(value->>'id',value->>'submissionId')=v_id limit 1;
    if v_old is not null and v_old is not distinct from v_new then continue; end if;
    v_new_history:=case when jsonb_typeof(v_new->'stageHistory')='array' then v_new->'stageHistory' else '[]'::jsonb end;
    v_old_history:=case when jsonb_typeof(v_old->'stageHistory')='array' then v_old->'stageHistory' else '[]'::jsonb end;
    -- Event-first ordering: suppress the generic workspace event after the precise event is enqueued.
    if exists(select 1 from jsonb_array_elements(v_new_history) h(value)
      where nullif(h.value->>'id','') is not null
        and not exists(select 1 from jsonb_array_elements(v_old_history) oh(value) where oh.value->>'id'=h.value->>'id')
        and exists(select 1 from public.pipeline_events e where e.tenant_id=p_tenant_id and e.submission_id=v_id
          and e.event_id::text=h.value->>'id'
          and exists(select 1 from public.recruitos_webhook_events w where w.tenant_id=p_tenant_id and w.idempotency_key='pipeline-event:'||e.event_id::text))
    ) then continue; end if;
    if v_old is null then v_event_type:='submission.created';
    elsif coalesce(v_old->>'stage',v_old->>'status','') is distinct from coalesce(v_new->>'stage',v_new->>'status','') then v_event_type:='submission.stage_changed';
    else continue; end if;
    select coalesce(jsonb_agg(field_name order by field_name),'[]'::jsonb) into v_fields
    from (select jsonb_object_keys(coalesce(v_old,'{}'::jsonb)||v_new) field_name) f
    where field_name in ('stage','status','submittedAt','clientId','requirementId','candidateId','recruiterId','vendorId','source');
    v_event_id:=gen_random_uuid();
    v_key:='ws:'||md5(concat_ws(':',p_tenant_id::text,p_updated_at::text,'Submission',v_id,v_event_type));
    perform public.recruitos_enqueue_webhook_event(p_tenant_id,null,v_event_id,v_event_type,'Submission',v_id,v_key,
      jsonb_build_object('id',v_id,'changed_fields',v_fields,'status',coalesce(v_new->>'status',v_new->>'stage'),
        'stage',coalesce(v_new->>'stage',v_new->>'status'),'client_id',v_new->>'clientId',
        'requirement_id',coalesce(v_new->>'requirementId',v_new->>'requirementRecordId'),
        'candidate_id',coalesce(v_new->>'candidateId',v_new->>'candidateRecordId')));
  end loop;
end;
$function$;
create or replace function public.recruitos_pipeline_event_webhook_outbox_trigger()
returns trigger language plpgsql security definer set search_path=pg_catalog,pg_temp
as $function$
declare v_event_type text; v_fields jsonb; v_payload jsonb; v_generic_id uuid; v_event_id uuid:=gen_random_uuid();
begin
  if new.action='submitted' then v_event_type:='submission.created'; v_fields:=jsonb_build_array('stage','submittedAt');
  elsif new.action='stage_changed' then v_event_type:='submission.stage_changed'; v_fields:=jsonb_build_array('stage');
  else return new; end if;
  v_payload:=jsonb_build_object('id',new.submission_id,'changed_fields',v_fields,'from_stage',new.from_stage,
    'to_stage',new.to_stage,'stage',new.to_stage,'status',new.to_stage,'candidate_id',new.candidate_record_id,
    'requirement_id',new.requirement_record_id,'client_id',new.client_record_id);
  -- Workspace-first ordering: replace the uncommitted generic event and its zero-attempt deliveries.
  select e.id into v_generic_id from public.recruitos_webhook_events e
  where e.tenant_id=new.tenant_id and e.resource_type='Submission' and e.resource_id=new.submission_id
    and e.created_at=transaction_timestamp() and e.idempotency_key like 'ws:%'
    and e.event_type in ('submission.created','submission.stage_changed')
  order by e.created_at desc limit 1 for update;
  perform public.recruitos_enqueue_webhook_event(new.tenant_id,null,v_event_id,v_event_type,'Submission',new.submission_id,
    'pipeline-event:'||new.event_id::text,v_payload);
  if v_generic_id is not null then
    delete from public.recruitos_webhook_deliveries where tenant_id=new.tenant_id and event_id=v_generic_id and attempt_count=0;
    delete from public.recruitos_webhook_events where tenant_id=new.tenant_id and id=v_generic_id;
  end if;
  return new;
end;
$function$;
drop trigger if exists recruitos_pipeline_event_webhook_outbox on public.pipeline_events;
create trigger recruitos_pipeline_event_webhook_outbox after insert on public.pipeline_events for each row execute function public.recruitos_pipeline_event_webhook_outbox_trigger();
create or replace function public.recruitos_workspace_webhook_outbox_trigger()
returns trigger language plpgsql security definer set search_path=pg_catalog,pg_temp
as $function$
declare v_old jsonb:='{}'::jsonb; v_new jsonb; v_old_data jsonb; v_new_data jsonb;
begin
  if new.store_key<>'workspace' or jsonb_typeof(new.payload) is distinct from 'object' then return new; end if;
  if tg_op='UPDATE' then v_old:=old.payload; end if;
  v_new:=new.payload;
  v_old_data:=case when jsonb_typeof(v_old->'workspaceData')='object' then v_old->'workspaceData' else '{}'::jsonb end;
  v_new_data:=case when jsonb_typeof(v_new->'workspaceData')='object' then v_new->'workspaceData' else '{}'::jsonb end;
  perform public.recruitos_emit_webhook_array_changes(new.tenant_id,new.updated_at,'Client','client.created','client.updated',v_old->'clients',v_new->'clients');
  perform public.recruitos_emit_webhook_array_changes(new.tenant_id,new.updated_at,'Requirement','requirement.created','requirement.updated',v_old->'requirements',v_new->'requirements');
  perform public.recruitos_emit_webhook_array_changes(new.tenant_id,new.updated_at,'Candidate','candidate.created','candidate.updated',v_old->'candidates',v_new->'candidates');
  perform public.recruitos_emit_interview_workspace_changes(new.tenant_id,new.updated_at,v_old->'interviews',v_new->'interviews');
  perform public.recruitos_emit_submission_workspace_changes(new.tenant_id,new.updated_at,public.recruitos_flatten_workspace_submissions(v_old),public.recruitos_flatten_workspace_submissions(v_new));
  perform public.recruitos_emit_webhook_array_changes(new.tenant_id,new.updated_at,'Agreement','agreement.created','agreement.updated',v_old_data->'Agreements',v_new_data->'Agreements');
  perform public.recruitos_emit_webhook_array_changes(new.tenant_id,new.updated_at,'Placement','placement.created','placement.updated',v_old_data->'Placements',v_new_data->'Placements');
  perform public.recruitos_emit_webhook_array_changes(new.tenant_id,new.updated_at,'Invoice','invoice.created','invoice.updated',v_old_data->'Invoices',v_new_data->'Invoices');
  perform public.recruitos_emit_webhook_array_changes(new.tenant_id,new.updated_at,'Collection','collection.received','collection.received',v_old_data->'Collections',v_new_data->'Collections');
  perform public.recruitos_emit_webhook_array_changes(new.tenant_id,new.updated_at,'Recruiter','recruiter.updated','recruiter.updated',v_old_data->'Recruiters',v_new_data->'Recruiters');
  perform public.recruitos_emit_webhook_array_changes(new.tenant_id,new.updated_at,'Vendor','vendor.updated','vendor.updated',v_old_data->'Vendors',v_new_data->'Vendors');
  return new;
end;
$function$;
revoke all on function public.recruitos_emit_submission_workspace_changes(uuid,timestamptz,jsonb,jsonb) from public,anon,authenticated,service_role;
revoke all on function public.recruitos_pipeline_event_webhook_outbox_trigger() from public,anon,authenticated,service_role;
revoke all on function public.recruitos_workspace_webhook_outbox_trigger() from public,anon,authenticated,service_role;
comment on trigger recruitos_pipeline_event_webhook_outbox on public.pipeline_events is 'Enqueues minimized submission lifecycle events in the same transaction as append-only pipeline event inserts.';
