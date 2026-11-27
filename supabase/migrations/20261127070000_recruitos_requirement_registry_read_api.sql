-- Bounded, tenant-scoped Requirements Registry reads.
-- API routes must authenticate the actor and enforce Requirements read permission before invoking this service-role RPC.
-- Apply only after the Core ATS/CRM write-side migration chain and its disposable-database preflight.

do $$
begin
  if to_regclass('public.agencies') is null
     or to_regclass('public.workspace_stores') is null
     or to_regclass('public.requirements') is null
     or to_regclass('public.submissions') is null
     or to_regclass('public.interviews') is null then
    raise exception 'Apply the RecruitOS tenant, requirement, candidate pipeline and interview migrations first.';
  end if;
end;
$$;

create index if not exists requirements_tenant_updated_read_idx
  on public.requirements (tenant_id, updated_at desc, requirement_id asc);
create index if not exists requirements_tenant_status_updated_read_idx
  on public.requirements (tenant_id, status, updated_at desc, requirement_id asc);
create index if not exists requirements_tenant_priority_updated_read_idx
  on public.requirements (tenant_id, priority, updated_at desc, requirement_id asc);
create index if not exists requirements_tenant_client_updated_read_idx
  on public.requirements (tenant_id, client_id, updated_at desc, requirement_id asc);
create index if not exists requirements_tenant_recruiter_updated_read_idx
  on public.requirements (tenant_id, recruiter_id, updated_at desc, requirement_id asc)
  where recruiter_id is not null;
create index if not exists requirements_tenant_manager_updated_read_idx
  on public.requirements (tenant_id, account_manager_id, updated_at desc, requirement_id asc)
  where account_manager_id is not null;
create index if not exists requirements_tenant_due_read_idx
  on public.requirements (tenant_id, due_date, updated_at desc, requirement_id asc)
  where due_date is not null;
create index if not exists requirements_tenant_search_read_idx
  on public.requirements using gin (
    to_tsvector(
      'simple'::regconfig,
      coalesce(requirement_id, '') || ' ' || coalesce(requirement_code, '') || ' ' || coalesce(title, '') || ' ' || coalesce(client_name_snapshot, '') || ' ' || coalesce(location, '') || ' ' || coalesce(description, '') || ' ' || coalesce(recruiter_name_snapshot, '') || ' ' || coalesce(account_manager_name_snapshot, '') || ' ' || coalesce(skills::text, '')
    )
  );
create index if not exists interviews_tenant_requirement_read_idx
  on public.interviews (tenant_id, requirement_record_id, start_at_utc)
  where requirement_record_id is not null;

create or replace function public.recruitos_list_requirement_registry(
  p_tenant_id uuid,
  p_query text default '',
  p_status text default null,
  p_priority text default null,
  p_client_id text default null,
  p_recruiter_id text default null,
  p_account_manager_id text default null,
  p_due_from date default null,
  p_due_to date default null,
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
  v_workspace_count bigint := 0;
  v_registry_count bigint := 0;
  v_projection_ready boolean := false;
  v_query text := lower(trim(coalesce(p_query, '')));
  v_tsquery tsquery;
  v_status text := nullif(trim(coalesce(p_status, '')), '');
  v_priority text := nullif(trim(coalesce(p_priority, '')), '');
  v_client_id text := nullif(trim(coalesce(p_client_id, '')), '');
  v_recruiter_id text := nullif(trim(coalesce(p_recruiter_id, '')), '');
  v_account_manager_id text := nullif(trim(coalesce(p_account_manager_id, '')), '');
  v_total bigint := 0;
  v_rows jsonb := '[]'::jsonb;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'RecruitOS requirement registry read RPC is service-role only' using errcode = '42501';
  end if;
  if p_tenant_id is null
     or char_length(v_query) > 120
     or (v_status is not null and v_status not in (
       'Active', 'Open', 'In Progress', 'Candidates Submitted', 'Interview',
       'Offer', 'On Hold', 'Filled', 'Closed', 'Cancelled'
     ))
     or (v_priority is not null and v_priority not in ('High', 'Medium', 'Low'))
     or char_length(coalesce(v_client_id, '')) > 128
     or char_length(coalesce(v_recruiter_id, '')) > 128
     or char_length(coalesce(v_account_manager_id, '')) > 128
     or (p_due_from is not null and p_due_to is not null and p_due_from > p_due_to)
     or p_limit is null or p_limit < 1 or p_limit > 50
     or p_offset is null or p_offset < 0 or p_offset > 500000 then
    raise exception 'RecruitOS requirement registry read filters are invalid' using errcode = '22023';
  end if;

  v_tsquery := pg_catalog.plainto_tsquery('simple', v_query);

  -- Requirement writers lock this tenant row FOR UPDATE. A shared lock prevents
  -- a write transaction from changing the registry/snapshot while this page is assembled.
  perform 1 from public.agencies where id = p_tenant_id for share;
  if not found then
    raise exception 'RecruitOS workspace not found' using errcode = 'P0002';
  end if;

  select payload into v_workspace
  from public.workspace_stores
  where tenant_id = p_tenant_id and store_key = 'workspace';

  if v_workspace is null then
    if exists (select 1 from public.requirements r where r.tenant_id = p_tenant_id) then
      raise exception 'RecruitOS requirement workspace snapshot is missing' using errcode = '22023';
    end if;
    v_workspace := '{"requirements":[]}'::jsonb;
  end if;
  if jsonb_typeof(v_workspace) is distinct from 'object'
     or jsonb_typeof(v_workspace -> 'requirements') is distinct from 'array' then
    raise exception 'RecruitOS requirement compatibility snapshot is invalid' using errcode = '22023';
  end if;

  select count(*) into v_workspace_count
  from jsonb_array_elements(v_workspace -> 'requirements') as item(requirement);
  select count(*) into v_registry_count
  from public.requirements r
  where r.tenant_id = p_tenant_id;

  -- Never silently hide a legacy requirement or serve a partial relational register.
  v_projection_ready := v_workspace_count = v_registry_count
    and not exists (
      select 1
      from jsonb_array_elements(v_workspace -> 'requirements') as item(requirement)
      where nullif(trim(item.requirement ->> 'id'), '') is null
         or not exists (
           select 1
           from public.requirements r
           where r.tenant_id = p_tenant_id
             and r.requirement_id = trim(item.requirement ->> 'id')
         )
    )
    and not exists (
      select 1
      from public.requirements r
      where r.tenant_id = p_tenant_id
        and not exists (
          select 1
          from jsonb_array_elements(v_workspace -> 'requirements') as item(requirement)
          where item.requirement ->> 'id' = r.requirement_id
        )
    );

  if not v_projection_ready then
    return jsonb_build_object(
      'rows', '[]'::jsonb,
      'total', 0,
      'projection_ready', false
    );
  end if;

  select count(*) into v_total
  from public.requirements r
  where r.tenant_id = p_tenant_id
    and (v_status is null or r.status = v_status)
    and (v_priority is null or r.priority = v_priority)
    and (v_client_id is null or r.client_id = v_client_id)
    and (v_recruiter_id is null or r.recruiter_id = v_recruiter_id)
    and (v_account_manager_id is null or r.account_manager_id = v_account_manager_id)
    and (p_due_from is null or r.due_date >= p_due_from)
    and (p_due_to is null or r.due_date <= p_due_to)
    and (
      v_query = ''
      or to_tsvector(
        'simple'::regconfig,
        coalesce(r.requirement_id, '') || ' ' || coalesce(r.requirement_code, '') || ' ' || coalesce(r.title, '') || ' ' || coalesce(r.client_name_snapshot, '') || ' ' || coalesce(r.location, '') || ' ' || coalesce(r.description, '') || ' ' || coalesce(r.recruiter_name_snapshot, '') || ' ' || coalesce(r.account_manager_name_snapshot, '') || ' ' || coalesce(r.skills::text, '')
      ) @@ v_tsquery
    );

  select coalesce(
    jsonb_agg(page.row_data order by page.updated_at desc nulls last, page.requirement_id asc),
    '[]'::jsonb
  )
  into v_rows
  from (
    select
      r.updated_at,
      r.requirement_id,
      jsonb_build_object(
        'id', r.requirement_id,
        'recordCode', coalesce(r.requirement_code, ''),
        'clientId', r.client_id,
        'client', r.client_name_snapshot,
        'agreementId', r.agreement_id,
        'agreementVersion', r.agreement_version,
        'agreementName', r.agreement_name_snapshot,
        'role', r.title,
        'title', r.title,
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
        'recruiterId', r.recruiter_id,
        'recruiter', r.recruiter_name_snapshot,
        'accountManagerId', r.account_manager_id,
        'accountManager', r.account_manager_name_snapshot,
        'candidateSubmissionCount', (
          select count(*)
          from public.submissions s
          where s.tenant_id = r.tenant_id
            and s.requirement_record_id = r.requirement_id
        ),
        'interviewCount', (
          select count(*)
          from public.interviews i
          where i.tenant_id = r.tenant_id
            and i.requirement_record_id = r.requirement_id
        ),
        'createdAt', r.created_at,
        'updatedAt', r.updated_at
      ) as row_data
    from public.requirements r
    where r.tenant_id = p_tenant_id
      and (v_status is null or r.status = v_status)
      and (v_priority is null or r.priority = v_priority)
      and (v_client_id is null or r.client_id = v_client_id)
      and (v_recruiter_id is null or r.recruiter_id = v_recruiter_id)
      and (v_account_manager_id is null or r.account_manager_id = v_account_manager_id)
      and (p_due_from is null or r.due_date >= p_due_from)
      and (p_due_to is null or r.due_date <= p_due_to)
      and (
        v_query = ''
        or to_tsvector(
          'simple'::regconfig,
          coalesce(r.requirement_id, '') || ' ' || coalesce(r.requirement_code, '') || ' ' || coalesce(r.title, '') || ' ' || coalesce(r.client_name_snapshot, '') || ' ' || coalesce(r.location, '') || ' ' || coalesce(r.description, '') || ' ' || coalesce(r.recruiter_name_snapshot, '') || ' ' || coalesce(r.account_manager_name_snapshot, '') || ' ' || coalesce(r.skills::text, '')
        ) @@ v_tsquery
      )
    order by r.updated_at desc nulls last, r.requirement_id asc
    limit p_limit offset p_offset
  ) page;

  return jsonb_build_object(
    'rows', v_rows,
    'total', v_total,
    'projection_ready', true
  );
end;
$$;

revoke all on function public.recruitos_list_requirement_registry(uuid, text, text, text, text, text, text, date, date, integer, integer)
  from public, anon, authenticated, service_role;
grant execute on function public.recruitos_list_requirement_registry(uuid, text, text, text, text, text, text, date, date, integer, integer)
  to service_role;

comment on function public.recruitos_list_requirement_registry(uuid, text, text, text, text, text, text, date, date, integer, integer)
  is 'Bounded tenant-scoped requirement list read. API enforces authenticated Requirements permission; incomplete projections use the compatibility register.';
