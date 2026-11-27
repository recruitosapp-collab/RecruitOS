begin;

-- Candidate/profile, pipeline, interview, placement and incentive RPCs are all
-- service-role entry points. Pin every overload and trigger function to trusted
-- schemas without rewriting the already-reviewed parent migration history.
do $$
declare
  v_names text[] := array[
    'recruitos_guard_client_registry_row',
    'recruitos_guard_client_contact',
    'recruitos_reject_client_history_mutation',
    'recruitos_record_client_registry',
    'recruitos_agreement_minor_units',
    'recruitos_guard_agreement_row',
    'recruitos_reject_agreement_history_mutation',
    'recruitos_record_agreement_registry',
    'recruitos_guard_requirement_row',
    'recruitos_reject_requirement_event_mutation',
    'recruitos_record_requirement_registry',
    'recruitos_guard_candidate_identity',
    'recruitos_reject_candidate_event_mutation',
    'recruitos_record_candidate_workflow',
    'recruitos_guard_submission_mutation',
    'recruitos_reject_pipeline_event_mutation',
    'recruitos_record_candidate_pipeline',
    'recruitos_guard_interview_mutation',
    'recruitos_reject_interview_event_mutation',
    'recruitos_record_recruitment_workflow',
    'recruitos_guard_placement_mutation',
    'recruitos_guard_offer_document_mutation',
    'recruitos_guard_replacement_guarantee_mutation',
    'recruitos_reject_placement_event_mutation',
    'recruitos_record_placement_workflow',
    'recruitos_guard_recruiter_incentive_mutation',
    'recruitos_reject_recruiter_incentive_event_mutation',
    'recruitos_guard_placement_recruiter_incentive_link',
    'recruitos_list_candidate_registry',
    'recruitos_list_requirement_registry'
  ];
  v_name text;
  v_count integer;
  v_proc record;
begin
  foreach v_name in array v_names loop
    select count(*) into v_count
    from pg_catalog.pg_proc p
    join pg_catalog.pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = v_name;
    if v_count = 0 then
      raise exception 'Required RecruitOS core function is missing: %', v_name using errcode = '42883';
    end if;
  end loop;

  for v_proc in
    select p.oid::regprocedure as signature
    from pg_catalog.pg_proc p
    join pg_catalog.pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = any(v_names)
  loop
    execute format('alter function %s set search_path = pg_catalog, pg_temp', v_proc.signature);
  end loop;
end;
$$;

-- Keep the relational IDs tenant-consistent across the entire recruitment
-- lifecycle. NOT VALID preserves existing legacy rows for a reviewed backfill;
-- PostgreSQL still enforces each constraint for every new or updated row.
do $$
begin
  if not exists (select 1 from pg_catalog.pg_constraint where conrelid = 'public.submissions'::regclass and conname = 'submissions_requirement_registry_fk') then
    alter table public.submissions add constraint submissions_requirement_registry_fk
      foreign key (tenant_id, requirement_record_id) references public.requirements(tenant_id, requirement_id) on delete restrict not valid;
  end if;
  if not exists (select 1 from pg_catalog.pg_constraint where conrelid = 'public.submissions'::regclass and conname = 'submissions_client_registry_fk') then
    alter table public.submissions add constraint submissions_client_registry_fk
      foreign key (tenant_id, client_record_id) references public.clients(tenant_id, client_id) on delete restrict not valid;
  end if;
  if not exists (select 1 from pg_catalog.pg_constraint where conrelid = 'public.pipeline_events'::regclass and conname = 'pipeline_events_requirement_registry_fk') then
    alter table public.pipeline_events add constraint pipeline_events_requirement_registry_fk
      foreign key (tenant_id, requirement_record_id) references public.requirements(tenant_id, requirement_id) on delete restrict not valid;
  end if;
  if not exists (select 1 from pg_catalog.pg_constraint where conrelid = 'public.pipeline_events'::regclass and conname = 'pipeline_events_client_registry_fk') then
    alter table public.pipeline_events add constraint pipeline_events_client_registry_fk
      foreign key (tenant_id, client_record_id) references public.clients(tenant_id, client_id) on delete restrict not valid;
  end if;

  if not exists (select 1 from pg_catalog.pg_constraint where conrelid = 'public.interviews'::regclass and conname = 'interviews_candidate_registry_fk') then
    alter table public.interviews add constraint interviews_candidate_registry_fk
      foreign key (tenant_id, candidate_record_id) references public.candidates(tenant_id, candidate_id) on delete restrict not valid;
  end if;
  if not exists (select 1 from pg_catalog.pg_constraint where conrelid = 'public.interviews'::regclass and conname = 'interviews_requirement_registry_fk') then
    alter table public.interviews add constraint interviews_requirement_registry_fk
      foreign key (tenant_id, requirement_record_id) references public.requirements(tenant_id, requirement_id) on delete restrict not valid;
  end if;
  if not exists (select 1 from pg_catalog.pg_constraint where conrelid = 'public.interviews'::regclass and conname = 'interviews_client_registry_fk') then
    alter table public.interviews add constraint interviews_client_registry_fk
      foreign key (tenant_id, client_record_id) references public.clients(tenant_id, client_id) on delete restrict not valid;
  end if;

  if not exists (select 1 from pg_catalog.pg_constraint where conrelid = 'public.interview_events'::regclass and conname = 'interview_events_candidate_registry_fk') then
    alter table public.interview_events add constraint interview_events_candidate_registry_fk
      foreign key (tenant_id, candidate_record_id) references public.candidates(tenant_id, candidate_id) on delete restrict not valid;
  end if;
  if not exists (select 1 from pg_catalog.pg_constraint where conrelid = 'public.interview_events'::regclass and conname = 'interview_events_requirement_registry_fk') then
    alter table public.interview_events add constraint interview_events_requirement_registry_fk
      foreign key (tenant_id, requirement_record_id) references public.requirements(tenant_id, requirement_id) on delete restrict not valid;
  end if;
  if not exists (select 1 from pg_catalog.pg_constraint where conrelid = 'public.interview_events'::regclass and conname = 'interview_events_client_registry_fk') then
    alter table public.interview_events add constraint interview_events_client_registry_fk
      foreign key (tenant_id, client_record_id) references public.clients(tenant_id, client_id) on delete restrict not valid;
  end if;

  if not exists (select 1 from pg_catalog.pg_constraint where conrelid = 'public.placements'::regclass and conname = 'placements_candidate_registry_fk') then
    alter table public.placements add constraint placements_candidate_registry_fk
      foreign key (tenant_id, candidate_record_id) references public.candidates(tenant_id, candidate_id) on delete restrict not valid;
  end if;
  if not exists (select 1 from pg_catalog.pg_constraint where conrelid = 'public.placements'::regclass and conname = 'placements_requirement_registry_fk') then
    alter table public.placements add constraint placements_requirement_registry_fk
      foreign key (tenant_id, requirement_record_id) references public.requirements(tenant_id, requirement_id) on delete restrict not valid;
  end if;
  if not exists (select 1 from pg_catalog.pg_constraint where conrelid = 'public.placements'::regclass and conname = 'placements_client_registry_fk') then
    alter table public.placements add constraint placements_client_registry_fk
      foreign key (tenant_id, client_record_id) references public.clients(tenant_id, client_id) on delete restrict not valid;
  end if;

  if not exists (select 1 from pg_catalog.pg_constraint where conrelid = 'public.replacement_guarantees'::regclass and conname = 'replacement_guarantees_candidate_registry_fk') then
    alter table public.replacement_guarantees add constraint replacement_guarantees_candidate_registry_fk
      foreign key (tenant_id, candidate_record_id) references public.candidates(tenant_id, candidate_id) on delete restrict not valid;
  end if;
  if not exists (select 1 from pg_catalog.pg_constraint where conrelid = 'public.replacement_guarantees'::regclass and conname = 'replacement_guarantees_requirement_registry_fk') then
    alter table public.replacement_guarantees add constraint replacement_guarantees_requirement_registry_fk
      foreign key (tenant_id, requirement_record_id) references public.requirements(tenant_id, requirement_id) on delete restrict not valid;
  end if;
  if not exists (select 1 from pg_catalog.pg_constraint where conrelid = 'public.replacement_guarantees'::regclass and conname = 'replacement_guarantees_client_registry_fk') then
    alter table public.replacement_guarantees add constraint replacement_guarantees_client_registry_fk
      foreign key (tenant_id, client_record_id) references public.clients(tenant_id, client_id) on delete restrict not valid;
  end if;

  if not exists (select 1 from pg_catalog.pg_constraint where conrelid = 'public.recruiter_incentives'::regclass and conname = 'recruiter_incentives_candidate_registry_fk') then
    alter table public.recruiter_incentives add constraint recruiter_incentives_candidate_registry_fk
      foreign key (tenant_id, candidate_record_id) references public.candidates(tenant_id, candidate_id) on delete restrict not valid;
  end if;
end;
$$;

create index if not exists submissions_tenant_requirement_idx on public.submissions(tenant_id, requirement_record_id);
create index if not exists submissions_tenant_client_idx on public.submissions(tenant_id, client_record_id);
create index if not exists pipeline_events_tenant_requirement_idx on public.pipeline_events(tenant_id, requirement_record_id, occurred_at desc);
create index if not exists pipeline_events_tenant_client_idx on public.pipeline_events(tenant_id, client_record_id, occurred_at desc);
create index if not exists interviews_tenant_candidate_idx on public.interviews(tenant_id, candidate_record_id, scheduled_at);
create index if not exists interviews_tenant_requirement_idx on public.interviews(tenant_id, requirement_record_id, scheduled_at);
create index if not exists interviews_tenant_client_idx on public.interviews(tenant_id, client_record_id, scheduled_at);
create index if not exists interview_events_tenant_candidate_idx on public.interview_events(tenant_id, candidate_record_id, occurred_at desc);
create index if not exists interview_events_tenant_requirement_idx on public.interview_events(tenant_id, requirement_record_id, occurred_at desc);
create index if not exists interview_events_tenant_client_idx on public.interview_events(tenant_id, client_record_id, occurred_at desc);
create index if not exists placements_tenant_candidate_idx on public.placements(tenant_id, candidate_record_id);
create index if not exists placements_tenant_requirement_idx on public.placements(tenant_id, requirement_record_id);
create index if not exists placements_tenant_client_idx on public.placements(tenant_id, client_record_id);
create index if not exists replacement_guarantees_tenant_candidate_idx on public.replacement_guarantees(tenant_id, candidate_record_id);
create index if not exists replacement_guarantees_tenant_requirement_idx on public.replacement_guarantees(tenant_id, requirement_record_id);
create index if not exists replacement_guarantees_tenant_client_idx on public.replacement_guarantees(tenant_id, client_record_id);
create index if not exists recruiter_incentives_tenant_candidate_idx on public.recruiter_incentives(tenant_id, candidate_record_id);

-- Candidate pipeline lifecycle updates requirement status in the validated
-- workspace snapshot. Mirror only that server-stamped status transition into
-- the relational requirement ledger and append its event in the same transaction.
create or replace function public.recruitos_sync_requirement_status_from_workspace_store()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_item jsonb;
  v_requirement_id text;
  v_status text;
  v_actor_id text;
  v_actor_name text;
  v_updated_at timestamptz;
  v_old_status text;
  v_old_updated_at timestamptz;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception using errcode = '42501', message = 'RecruitOS workspace status sync is service-role only.';
  end if;
  if new.store_key <> 'workspace' or jsonb_typeof(new.payload -> 'requirements') is distinct from 'array' then
    return new;
  end if;

  for v_item in
    select value from jsonb_array_elements(new.payload -> 'requirements') as requirement_rows(value)
  loop
    if jsonb_typeof(v_item) is distinct from 'object' then continue; end if;
    v_requirement_id := nullif(trim(v_item ->> 'id'), '');
    if v_requirement_id is null then continue; end if;
    v_status := coalesce(nullif(trim(v_item ->> 'status'), ''), 'Active');

    select r.status, r.updated_at
      into v_old_status, v_old_updated_at
    from public.requirements r
    where r.tenant_id = new.tenant_id and r.requirement_id = v_requirement_id
    for update;
    if not found or v_old_status is not distinct from v_status then continue; end if;

    v_actor_id := nullif(trim(v_item ->> 'updatedBy'), '');
    if v_actor_id is null or char_length(v_actor_id) > 120 then
      raise exception using errcode = '22023', message = 'Requirement status changes require server-stamped actor attribution.';
    end if;
    begin
      v_updated_at := nullif(trim(v_item ->> 'updatedAt'), '')::timestamptz;
    exception when others then
      raise exception using errcode = '22007', message = 'Requirement status changes require a valid server timestamp.';
    end;
    v_updated_at := greatest(coalesce(v_updated_at, clock_timestamp()), v_old_updated_at);

    update public.requirements
      set status = v_status, updated_at = v_updated_at, updated_by = v_actor_id
    where tenant_id = new.tenant_id and requirement_id = v_requirement_id;

    insert into public.requirement_events (
      tenant_id, requirement_id, event_id, event_type, from_status, to_status,
      changed_fields, actor_id, occurred_at, event_snapshot
    ) values (
      new.tenant_id, v_requirement_id, gen_random_uuid(), 'status_changed',
      v_old_status, v_status, array['status']::text[], v_actor_id, v_updated_at,
      jsonb_build_object(
        'requirementId', v_requirement_id,
        'fromStatus', v_old_status,
        'toStatus', v_status,
        'actorName', coalesce(nullif(trim(v_item ->> 'updatedByName'), ''), v_actor_id),
        'source', 'workspace_status_sync'
      )
    );
  end loop;
  return new;
end;
$$;

revoke all on function public.recruitos_sync_requirement_status_from_workspace_store() from public, anon, authenticated, service_role;
drop trigger if exists workspace_stores_requirement_status_sync on public.workspace_stores;
create trigger workspace_stores_requirement_status_sync
after insert or update of payload on public.workspace_stores
for each row execute function public.recruitos_sync_requirement_status_from_workspace_store();

-- Compose candidate profile/pipeline persistence with interview, placement,
-- replacement and recruiter-incentive RPCs. Each nested CAS sees the workspace
-- snapshot written by the preceding RPC, and any failure raises to roll back the
-- complete PostgreSQL transaction.
create or replace function public.recruitos_record_candidate_core_workflow(
  p_tenant_id uuid,
  p_actor_id text,
  p_project_requirements boolean,
  p_expected_workspace jsonb,
  p_workspace jsonb,
  p_audit_events jsonb,
  p_candidates jsonb,
  p_candidate_skills jsonb,
  p_candidate_employments jsonb,
  p_candidate_education jsonb,
  p_candidate_events jsonb,
  p_submissions jsonb,
  p_pipeline_events jsonb,
  p_interviews jsonb,
  p_interview_events jsonb,
  p_placements jsonb,
  p_offer_documents jsonb,
  p_offer_document_events jsonb,
  p_guarantees jsonb,
  p_guarantee_events jsonb,
  p_deleted_placement_ids jsonb,
  p_recruiter_incentives jsonb,
  p_recruiter_incentive_events jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_requirement_result jsonb;
  v_candidate_result jsonb;
  v_workflow_result jsonb;
  v_candidate_expected_workspace jsonb;
  v_reason text;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception using errcode = '42501', message = 'RecruitOS candidate core workflow is service-role only.';
  end if;
  if p_tenant_id is null or p_actor_id is null or char_length(trim(p_actor_id)) = 0 or char_length(p_actor_id) > 120
    or p_project_requirements is null
    or (p_expected_workspace is not null and jsonb_typeof(p_expected_workspace) is distinct from 'object')
    or jsonb_typeof(p_workspace) is distinct from 'object'
    or jsonb_typeof(p_audit_events) is distinct from 'array'
    or jsonb_typeof(p_candidates) is distinct from 'array'
    or jsonb_typeof(p_candidate_skills) is distinct from 'array'
    or jsonb_typeof(p_candidate_employments) is distinct from 'array'
    or jsonb_typeof(p_candidate_education) is distinct from 'array'
    or jsonb_typeof(p_candidate_events) is distinct from 'array'
    or jsonb_typeof(p_submissions) is distinct from 'array'
    or jsonb_typeof(p_pipeline_events) is distinct from 'array'
    or jsonb_typeof(p_interviews) is distinct from 'array'
    or jsonb_typeof(p_interview_events) is distinct from 'array'
    or jsonb_typeof(p_placements) is distinct from 'array'
    or jsonb_typeof(p_offer_documents) is distinct from 'array'
    or jsonb_typeof(p_offer_document_events) is distinct from 'array'
    or jsonb_typeof(p_guarantees) is distinct from 'array'
    or jsonb_typeof(p_guarantee_events) is distinct from 'array'
    or jsonb_typeof(p_deleted_placement_ids) is distinct from 'array'
    or jsonb_typeof(p_recruiter_incentives) is distinct from 'array'
    or jsonb_typeof(p_recruiter_incentive_events) is distinct from 'array' then
    raise exception using errcode = '22023', message = 'RecruitOS candidate core workflow payload is invalid.';
  end if;
  if jsonb_array_length(p_candidate_events) = 0 and jsonb_array_length(p_pipeline_events) = 0 then
    raise exception using errcode = '22023', message = 'Candidate profile or pipeline events are required.';
  end if;
  if jsonb_array_length(p_interviews) > 0 and jsonb_array_length(p_interview_events) = 0 then
    raise exception using errcode = '22023', message = 'Interview event projections are required.';
  end if;
  if jsonb_array_length(p_interview_events) > 0 and jsonb_array_length(p_interviews) = 0 then
    raise exception using errcode = '22023', message = 'Changed interview projections are required.';
  end if;
  if jsonb_array_length(p_recruiter_incentives) <> jsonb_array_length(p_recruiter_incentive_events) then
    raise exception using errcode = '22023', message = 'Recruiter incentive event projections are incomplete.';
  end if;

  v_candidate_expected_workspace := p_expected_workspace;
  if p_project_requirements then
    v_requirement_result := public.recruitos_record_requirement_registry(
      p_tenant_id, p_expected_workspace, p_workspace, p_actor_id
    );
    if coalesce((v_requirement_result ->> 'ok')::boolean, false) is not true then
      v_reason := coalesce(v_requirement_result ->> 'reason', 'requirement_conflict');
      if v_reason in ('invalid', 'requirement_invalid') then
        raise exception using errcode = '22023', message = 'Client, agreement or requirement registry payload is invalid.';
      end if;
      raise exception using errcode = '40001', message = 'Client, agreement or requirement registry changed concurrently.';
    end if;
    v_candidate_expected_workspace := p_workspace;
  end if;

  v_candidate_result := public.recruitos_record_candidate_workflow(
    p_tenant_id, v_candidate_expected_workspace, p_workspace, p_audit_events,
    p_candidates, p_candidate_skills, p_candidate_employments, p_candidate_education,
    p_candidate_events, p_submissions, p_pipeline_events
  );
  if coalesce((v_candidate_result ->> 'saved')::boolean, false) is not true then
    v_reason := coalesce(v_candidate_result ->> 'reason', 'conflict');
    if v_reason in ('invalid', 'candidate_invalid') then
      raise exception using errcode = '22023', message = 'Candidate profile or pipeline payload is invalid.';
    end if;
    raise exception using errcode = '40001', message = 'Candidate profile or pipeline workspace changed concurrently.';
  end if;

  v_workflow_result := public.recruitos_record_placement_workflow(
    p_tenant_id, p_workspace, p_workspace, '[]'::jsonb, '[]'::jsonb, '[]'::jsonb,
    p_interviews, p_interview_events, p_placements, p_offer_documents, p_offer_document_events,
    p_guarantees, p_guarantee_events, p_deleted_placement_ids,
    p_recruiter_incentives, p_recruiter_incentive_events
  );
  if coalesce((v_workflow_result ->> 'saved')::boolean, false) is not true then
    v_reason := coalesce(v_workflow_result ->> 'reason', 'conflict');
    if v_reason = 'incentive_invalid' then
      raise exception using errcode = '23514', message = 'Recruiter incentive ledger rejected the candidate core workflow.';
    elsif v_reason = 'schedule_conflict' then
      raise exception using errcode = '23P01', message = 'Interview schedule conflicts with an existing interview.';
    elsif v_reason = 'interview_conflict' then
      raise exception using errcode = '23505', message = 'Interview event conflicts with existing history.';
    end if;
    raise exception using errcode = '40001', message = 'Candidate core workflow changed concurrently.';
  end if;

  return jsonb_build_object(
    'saved', true,
    'duplicate', coalesce((v_candidate_result ->> 'duplicate')::boolean, false),
    'workflow_duplicate', coalesce((v_workflow_result ->> 'duplicate')::boolean, false),
    'requirement_registry', coalesce(v_requirement_result, jsonb_build_object('ok', true, 'skipped', true))
  );
end;
$$;

do $
declare
  v_signature regprocedure;
begin
  select p.oid::regprocedure into v_signature
  from pg_catalog.pg_proc p
  join pg_catalog.pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname = 'recruitos_record_candidate_core_workflow';
  if v_signature is null then
    raise exception 'Candidate core workflow RPC was not created.' using errcode = '42883';
  end if;
  execute format('revoke all on function %s from public, anon, authenticated', v_signature);
  execute format('grant execute on function %s to service_role', v_signature);
end;
$;

commit;
