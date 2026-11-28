-- Bounded, tenant-scoped candidate detail reads.
-- Candidate PII is returned only when the authenticated API credential has candidates:pii:read.
-- The RPC is service-role-only; role/scope/plan authorization remains in the Worker.
create or replace function public.recruitos_get_candidate_registry_record(
  p_tenant_id uuid,
  p_record_id text,
  p_include_pii boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_workspace jsonb;
  v_candidate jsonb;
  v_activities jsonb := '[]'::jsonb;
  v_candidate_row public.candidates%rowtype;
  v_workspace_count bigint := 0;
  v_unique_count bigint := 0;
  v_registry_count bigint := 0;
  v_event_count bigint := 0;
  v_activity_count bigint := 0;
  v_distinct_activity_count bigint := 0;
  v_skills jsonb := '[]'::jsonb;
  v_work_history jsonb := '[]'::jsonb;
  v_education jsonb := '[]'::jsonb;
  v_expected_profile jsonb;
  v_history jsonb := '[]'::jsonb;
  v_record jsonb;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'RecruitOS candidate detail RPC is service-role only' using errcode = '42501';
  end if;
  if p_tenant_id is null or p_record_id is null or p_record_id = ''
     or char_length(p_record_id) > 128 or p_record_id <> btrim(p_record_id)
     or p_record_id ~ '[[:cntrl:]]' or p_include_pii is null then
    raise exception 'RecruitOS candidate detail query is invalid' using errcode = '22023';
  end if;
  perform 1 from public.agencies where id = p_tenant_id for share;
  if not found then raise exception 'RecruitOS workspace not found' using errcode = 'P0002'; end if;
  select payload into v_workspace from public.workspace_stores
  where tenant_id = p_tenant_id and store_key = 'workspace' for share;
  if v_workspace is null then
    if exists (select 1 from public.candidates c where c.tenant_id = p_tenant_id) then
      raise exception 'RecruitOS candidate workspace snapshot is missing' using errcode = '22023';
    end if;
    v_workspace := '{"candidates":[]}'::jsonb;
  end if;
  if jsonb_typeof(v_workspace) is distinct from 'object'
     or jsonb_typeof(v_workspace->'candidates') is distinct from 'array' then
    raise exception 'RecruitOS candidate compatibility snapshot is invalid' using errcode = '22023';
  end if;
  select count(*), count(distinct nullif(btrim(item.value->>'id'), ''))
  into v_workspace_count, v_unique_count
  from jsonb_array_elements(v_workspace->'candidates') as item(value);
  select count(*) into v_registry_count from public.candidates c where c.tenant_id = p_tenant_id;
  if v_workspace_count <> v_unique_count or v_workspace_count <> v_registry_count
     or exists (
       select 1 from jsonb_array_elements(v_workspace->'candidates') as item(value)
       where nullif(btrim(item.value->>'id'), '') is null
          or item.value->>'id' <> btrim(item.value->>'id')
          or not exists (select 1 from public.candidates c where c.tenant_id = p_tenant_id and c.candidate_record_id = item.value->>'id')
     )
     or exists (
       select 1 from public.candidates c where c.tenant_id = p_tenant_id
       and not exists (select 1 from jsonb_array_elements(v_workspace->'candidates') as item(value) where item.value->>'id' = c.candidate_record_id)
     ) then
    return jsonb_build_object('rows', '[]'::jsonb, 'total', 0, 'projection_ready', false);
  end if;
  select item.value into v_candidate from jsonb_array_elements(v_workspace->'candidates') as item(value)
  where item.value->>'id' = p_record_id;
  if not found then return jsonb_build_object('rows', '[]'::jsonb, 'total', 0, 'projection_ready', true); end if;
  select c.* into v_candidate_row from public.candidates c
  where c.tenant_id = p_tenant_id and c.candidate_record_id = p_record_id;
  if not found then return jsonb_build_object('rows', '[]'::jsonb, 'total', 0, 'projection_ready', false); end if;
  select coalesce(jsonb_agg(s.skill_label order by s.position, s.skill_key), '[]'::jsonb)
  into v_skills from public.candidate_skills s where s.tenant_id = p_tenant_id and s.candidate_record_id = p_record_id;
  select coalesce(jsonb_agg(e.details order by e.position), '[]'::jsonb)
  into v_work_history from public.candidate_employments e where e.tenant_id = p_tenant_id and e.candidate_record_id = p_record_id;
  select coalesce(jsonb_agg(e.details order by e.position), '[]'::jsonb)
  into v_education from public.candidate_education e where e.tenant_id = p_tenant_id and e.candidate_record_id = p_record_id;
  if jsonb_typeof(v_candidate->'skills') is distinct from 'array'
     or jsonb_typeof(v_candidate->'workHistory') is distinct from 'array'
     or jsonb_typeof(v_candidate->'education') is distinct from 'array'
     or v_candidate->'skills' is distinct from v_skills
     or v_candidate->'workHistory' is distinct from v_work_history
     or v_candidate->'education' is distinct from v_education then
    return jsonb_build_object('rows', '[]'::jsonb, 'total', 0, 'projection_ready', false);
  end if;
  v_expected_profile := jsonb_build_object(
    'recordCode', coalesce(nullif(v_candidate->'recordCode', 'null'::jsonb), '""'::jsonb),
    'name', coalesce(nullif(v_candidate->'name', 'null'::jsonb), '""'::jsonb),
    'role', coalesce(nullif(v_candidate->'role', 'null'::jsonb), '""'::jsonb),
    'email', coalesce(nullif(v_candidate->'email', 'null'::jsonb), '""'::jsonb),
    'phone', coalesce(nullif(v_candidate->'phone', 'null'::jsonb), '""'::jsonb),
    'location', coalesce(nullif(v_candidate->'location', 'null'::jsonb), '""'::jsonb),
    'experience', coalesce(nullif(v_candidate->'experience', 'null'::jsonb), '""'::jsonb),
    'skills', v_skills,
    'status', coalesce(nullif(v_candidate->'status', 'null'::jsonb), '""'::jsonb),
    'source', coalesce(nullif(v_candidate->'source', 'null'::jsonb), '""'::jsonb),
    'recruiterId', coalesce(nullif(v_candidate->'recruiterId', 'null'::jsonb), '""'::jsonb),
    'recruiter', coalesce(nullif(v_candidate->'recruiter', 'null'::jsonb), '""'::jsonb),
    'vendorId', coalesce(nullif(v_candidate->'vendorId', 'null'::jsonb), '""'::jsonb),
    'vendorName', coalesce(nullif(v_candidate->'vendorName', 'null'::jsonb), '""'::jsonb),
    'workHistory', v_work_history, 'education', v_education,
    'consentStatus', coalesce(nullif(v_candidate->'consentStatus', 'null'::jsonb), '""'::jsonb),
    'consentDate', coalesce(nullif(v_candidate->'consentDate', 'null'::jsonb), '""'::jsonb),
    'retentionUntil', coalesce(nullif(v_candidate->'retentionUntil', 'null'::jsonb), '""'::jsonb)
  );
  if jsonb_typeof(v_candidate_row.profile_snapshot) is distinct from 'object'
     or v_candidate_row.profile_snapshot is distinct from v_expected_profile
     or v_candidate_row.record_code is distinct from nullif(v_candidate->>'recordCode', '')
     or v_candidate_row.full_name is distinct from nullif(v_candidate->>'name', '')
     or v_candidate_row.role_title is distinct from nullif(v_candidate->>'role', '')
     or v_candidate_row.email is distinct from nullif(v_candidate->>'email', '')
     or v_candidate_row.phone is distinct from nullif(v_candidate->>'phone', '')
     or v_candidate_row.location is distinct from nullif(v_candidate->>'location', '')
     or v_candidate_row.experience_text is distinct from nullif(v_candidate->>'experience', '')
     or v_candidate_row.source is distinct from coalesce(nullif(v_candidate->>'source', ''), 'Direct')
     or v_candidate_row.status is distinct from coalesce(nullif(v_candidate->>'status', ''), 'Sourced')
     or v_candidate_row.recruiter_id is distinct from nullif(v_candidate->>'recruiterId', '')
     or v_candidate_row.recruiter_name is distinct from nullif(v_candidate->>'recruiter', '')
     or v_candidate_row.vendor_id is distinct from nullif(v_candidate->>'vendorId', '')
     or v_candidate_row.vendor_name is distinct from nullif(v_candidate->>'vendorName', '')
     or v_candidate_row.consent_status is distinct from coalesce(nullif(v_candidate->>'consentStatus', ''), 'Not captured')
     or v_candidate_row.consent_date is distinct from nullif(v_candidate->>'consentDate', '')::date
     or v_candidate_row.consent_withdrawn_at is distinct from nullif(v_candidate->>'consentWithdrawnAt', '')::timestamptz
     or v_candidate_row.retention_until is distinct from nullif(v_candidate->>'retentionUntil', '')::date
     or v_candidate_row.created_at is distinct from nullif(v_candidate->>'createdAt', '')::timestamptz
     or v_candidate_row.created_by is distinct from nullif(v_candidate->>'createdBy', '')
     or v_candidate_row.updated_at is distinct from nullif(v_candidate->>'updatedAt', '')::timestamptz
     or v_candidate_row.updated_by is distinct from nullif(v_candidate->>'updatedBy', '') then
    return jsonb_build_object('rows', '[]'::jsonb, 'total', 0, 'projection_ready', false);
  end if;
  v_activities := case when v_candidate->'activities' is null or v_candidate->'activities' = 'null'::jsonb
    then '[]'::jsonb else v_candidate->'activities' end;
  if jsonb_typeof(v_activities) is distinct from 'array' then
    raise exception 'RecruitOS candidate activity snapshot is invalid' using errcode = '22023';
  end if;
  select count(*) into v_event_count from public.candidate_events e
  where e.tenant_id = p_tenant_id and e.candidate_record_id = p_record_id;
  select count(*), count(distinct activity.value->>'id')
  into v_activity_count, v_distinct_activity_count
  from jsonb_array_elements(v_activities) as activity(value)
  where coalesce(activity.value->>'id', '') like 'ACT-%';
  if v_event_count <> v_activity_count or v_activity_count <> v_distinct_activity_count
     or exists (
       select 1 from public.candidate_events e
       where e.tenant_id = p_tenant_id and e.candidate_record_id = p_record_id
         and not exists (
           select 1 from jsonb_array_elements(v_activities) as activity(value)
           where activity.value->>'id' = 'ACT-' || e.event_id::text
             and activity.value->>'action' = case when e.action = 'created' then 'Candidate profile created' else 'Candidate profile updated' end
             and activity.value->>'details' = (
               select string_agg(field.value, ', ' order by field.ordinality)
               from jsonb_array_elements_text(e.changed_fields) with ordinality as field(value, ordinality)
             )
             and activity.value->>'actorId' = e.actor_id
             and activity.value->>'actorName' = e.actor_name
             and nullif(activity.value->>'at', '')::timestamptz is not distinct from e.occurred_at
         )
     ) then
    return jsonb_build_object('rows', '[]'::jsonb, 'total', 0, 'projection_ready', false);
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'eventId', history.event_id, 'action', history.action,
    'changedFields', history.changed_fields, 'occurredAt', history.occurred_at
  ) order by history.occurred_at desc, history.event_id desc), '[]'::jsonb)
  into v_history
  from (
    select e.event_id, e.action, e.changed_fields, e.occurred_at
    from public.candidate_events e
    where e.tenant_id = p_tenant_id and e.candidate_record_id = p_record_id
    order by e.occurred_at desc, e.event_id desc limit 50
  ) history;
  v_record := jsonb_build_object(
    'id', v_candidate_row.candidate_record_id, 'recordCode', coalesce(v_candidate_row.record_code, ''),
    'role', coalesce(v_candidate_row.role_title, ''), 'experience', coalesce(v_candidate_row.experience_text, ''),
    'status', v_candidate_row.status, 'source', v_candidate_row.source,
    'recruiterId', v_candidate_row.recruiter_id, 'vendorId', v_candidate_row.vendor_id,
    'skills', v_skills, 'consentStatus', v_candidate_row.consent_status,
    'consentDate', v_candidate_row.consent_date, 'needsReview', v_candidate_row.needs_review,
    'history', v_history, 'createdAt', v_candidate_row.created_at, 'updatedAt', v_candidate_row.updated_at
  );
  if p_include_pii then
    v_record := v_record || jsonb_build_object(
      'name', coalesce(v_candidate_row.full_name, ''), 'email', coalesce(v_candidate_row.email, ''),
      'phone', coalesce(v_candidate_row.phone, ''), 'location', coalesce(v_candidate_row.location, ''),
      'workHistory', v_work_history, 'education', v_education,
      'consentWithdrawnAt', v_candidate_row.consent_withdrawn_at, 'retentionUntil', v_candidate_row.retention_until
    );
  end if;
  return jsonb_build_object('rows', jsonb_build_array(v_record), 'total', 1, 'projection_ready', true);
end;
$$;
revoke all on function public.recruitos_get_candidate_registry_record(uuid, text, boolean) from public, anon, authenticated, service_role;
grant execute on function public.recruitos_get_candidate_registry_record(uuid, text, boolean) to service_role;
comment on function public.recruitos_get_candidate_registry_record(uuid, text, boolean)
  is 'Bounded tenant-scoped candidate detail read. Reconciles the full candidate snapshot, normalized child rows and append-only profile activity; PII is returned only when explicitly authorized by the Worker.';
