-- Bounded, tenant-scoped Requirements detail reads for Public API v1.
-- Depends on the Core ATS/CRM requirement, submission/interview and requirement-list read migrations.
-- Source-only until replayed, postflight-checked and rolled back in disposable PostgreSQL.

do $$
begin
  if to_regclass('public.agencies') is null
     or to_regclass('public.workspace_stores') is null
     or to_regclass('public.requirements') is null
     or to_regclass('public.requirement_events') is null
     or to_regclass('public.submissions') is null
     or to_regclass('public.interviews') is null
     or to_regprocedure('public.recruitos_list_requirement_registry(uuid,text,text,text,text,text,text,date,date,integer,integer)') is null then
    raise exception 'Apply the RecruitOS tenant, requirement, workflow and requirement-list migrations before the detail API.';
  end if;
end;
$$;

create or replace function public.recruitos_get_requirement_registry_record(
  p_tenant_id uuid,
  p_record_id text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_requirements jsonb;
  v_expected_count bigint := 0;
  v_distinct_count bigint := 0;
  v_registry_count bigint := 0;
  v_record jsonb;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception using errcode = '42501', message = 'RecruitOS requirement detail RPC is service-role only.';
  end if;
  if p_tenant_id is null
     or p_record_id is null
     or char_length(btrim(p_record_id)) not between 1 and 120
     or p_record_id <> btrim(p_record_id)
     or p_record_id ~ '[[:cntrl:]]' then
    raise exception using errcode = '22023', message = 'Requirement detail record ID is invalid.';
  end if;

  -- Requirement writes lock the agency row FOR UPDATE. The shared lock keeps
  -- the source snapshot and all relational rows stable for this read.
  perform 1 from public.agencies where id = p_tenant_id for share;
  if not found then
    raise exception using errcode = '23503', message = 'Requirement detail tenant does not exist.';
  end if;

  select payload -> 'requirements'
    into v_requirements
    from public.workspace_stores
   where tenant_id = p_tenant_id and store_key = 'workspace'
   for share;

  if not found or jsonb_typeof(v_requirements) is distinct from 'array' then
    return jsonb_build_object('rows', '[]'::jsonb, 'total', 0, 'projection_ready', false);
  end if;
  if jsonb_array_length(v_requirements) > 10000 then
    return jsonb_build_object('rows', '[]'::jsonb, 'total', 0, 'projection_ready', false);
  end if;

  select count(*), count(distinct nullif(btrim(value ->> 'id'), ''))
    into v_expected_count, v_distinct_count
    from jsonb_array_elements(v_requirements) as item(value);

  if v_expected_count <> v_distinct_count
     or exists (
       select 1
         from jsonb_array_elements(v_requirements) as item(value)
        where jsonb_typeof(value) is distinct from 'object'
           or jsonb_typeof(value -> 'id') is distinct from 'string'
           or nullif(btrim(value ->> 'id'), '') is null
           or char_length(value ->> 'id') > 120
           or value ->> 'id' <> btrim(value ->> 'id')
           or value ->> 'id' ~ '[[:cntrl:]]'
     ) then
    return jsonb_build_object('rows', '[]'::jsonb, 'total', 0, 'projection_ready', false);
  end if;

  select count(*) into v_registry_count
    from public.requirements r
   where r.tenant_id = p_tenant_id;

  -- Require an exact source snapshot match and reconcile the key normalized
  -- columns used by the public detail projection before returning any record.
  if v_registry_count <> v_expected_count
     or exists (
       select 1
         from jsonb_array_elements(v_requirements) as item(value)
        where not exists (
          select 1
            from public.requirements r
           where r.tenant_id = p_tenant_id
             and r.requirement_id = item.value ->> 'id'
             and r.source_snapshot = item.value
             and r.requirement_code is not distinct from nullif(btrim(item.value ->> 'recordCode'), '')
             and r.client_id is not distinct from nullif(btrim(item.value ->> 'clientId'), '')
             and r.client_name_snapshot is not distinct from coalesce(item.value ->> 'client', '')
             and r.agreement_id is not distinct from nullif(btrim(item.value ->> 'agreementId'), '')
             and r.agreement_name_snapshot is not distinct from coalesce(item.value ->> 'agreementName', '')
             and r.title is not distinct from coalesce(nullif(btrim(item.value ->> 'role'), ''), nullif(btrim(item.value ->> 'title'), ''))
             and r.status is not distinct from coalesce(nullif(btrim(item.value ->> 'status'), ''), 'Active')
             and r.priority is not distinct from coalesce(nullif(btrim(item.value ->> 'priority'), ''), 'Medium')
             and r.location is not distinct from coalesce(item.value ->> 'location', '')
             and r.description is not distinct from coalesce(item.value ->> 'description', '')
             and r.billing_terms_snapshot is not distinct from coalesce(item.value ->> 'billingTerms', '')
             and r.recruiter_id is not distinct from nullif(btrim(item.value ->> 'recruiterId'), '')
             and r.recruiter_name_snapshot is not distinct from coalesce(item.value ->> 'recruiter', '')
             and r.account_manager_id is not distinct from nullif(btrim(item.value ->> 'accountManagerId'), '')
             and r.account_manager_name_snapshot is not distinct from coalesce(item.value ->> 'accountManager', '')
             and r.due_date::text is not distinct from nullif(btrim(item.value ->> 'dueDate'), '')
        )
     )
     or exists (
       select 1
         from public.requirements r
        where r.tenant_id = p_tenant_id
          and not exists (
            select 1
              from jsonb_array_elements(v_requirements) as item(value)
             where item.value ->> 'id' = r.requirement_id
          )
     ) then
    return jsonb_build_object('rows', '[]'::jsonb, 'total', 0, 'projection_ready', false);
  end if;

  select jsonb_build_object(
    'id', r.requirement_id,
    'recordCode', coalesce(r.requirement_code, ''),
    'title', r.title,
    'role', r.title,
    'clientId', r.client_id,
    'client', r.client_name_snapshot,
    'agreementId', r.agreement_id,
    'agreementVersion', r.agreement_version,
    'agreementName', r.agreement_name_snapshot,
    'status', r.status,
    'priority', r.priority,
    'location', r.location,
    'openings', r.openings,
    'skills', r.skills,
    'minExperience', r.min_experience_years,
    'maxExperience', r.max_experience_years,
    'salaryMinMinor', r.salary_min_minor::text,
    'salaryMaxMinor', r.salary_max_minor::text,
    'currency', r.currency,
    'billingTerms', r.billing_terms_snapshot,
    'tatDays', r.tat_days,
    'dueDate', r.due_date,
    'description', r.description,
    'recruiterId', r.recruiter_id,
    'accountManagerId', r.account_manager_id,
    'candidateSubmissionCount', (
      select count(*) from public.submissions s
       where s.tenant_id = r.tenant_id
         and s.requirement_record_id = r.requirement_id
    ),
    'interviewCount', (
      select count(*) from public.interviews i
       where i.tenant_id = r.tenant_id
         and i.requirement_record_id = r.requirement_id
    ),
    'history', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'eventId', history.event_id,
        'type', history.event_type,
        'fromStatus', history.from_status,
        'toStatus', history.to_status,
        'changedFields', history.changed_fields,
        'occurredAt', history.occurred_at
      ) order by history.occurred_at desc, history.event_id desc), '[]'::jsonb)
      from (
        select e.event_id, e.event_type, e.from_status, e.to_status, e.changed_fields, e.occurred_at
          from public.requirement_events e
         where e.tenant_id = r.tenant_id
           and e.requirement_id = r.requirement_id
         order by e.occurred_at desc, e.event_id desc
         limit 50
      ) history
    ),
    'createdAt', r.created_at,
    'updatedAt', r.updated_at
  )
    into v_record
    from public.requirements r
   where r.tenant_id = p_tenant_id
     and r.requirement_id = p_record_id;

  if not found then
    return jsonb_build_object('rows', '[]'::jsonb, 'total', 0, 'projection_ready', true);
  end if;

  return jsonb_build_object('rows', jsonb_build_array(v_record), 'total', 1, 'projection_ready', true);
end;
$function$;

revoke all on function public.recruitos_get_requirement_registry_record(uuid, text)
  from public, anon, authenticated, service_role;
grant execute on function public.recruitos_get_requirement_registry_record(uuid, text)
  to service_role;

comment on function public.recruitos_get_requirement_registry_record(uuid, text)
  is 'Bounded tenant-scoped Requirements detail read. Reconciles the complete source register and key normalized columns; returns one allowlisted row with at most 50 metadata-only history events.';
