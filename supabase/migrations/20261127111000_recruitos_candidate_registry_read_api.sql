-- Bounded, tenant-scoped candidate ATS list reads.
-- The RPC is service-role-only; the API must authenticate the actor and enforce Candidates read permission first.

create index if not exists candidates_tenant_created_idx
  on public.candidates (tenant_id, created_at desc, candidate_record_id asc);

create index if not exists candidates_tenant_status_created_idx
  on public.candidates (tenant_id, status, created_at desc, candidate_record_id asc);

create or replace function public.recruitos_list_candidate_registry(
  p_tenant_id uuid,
  p_query text default '',
  p_status text default null,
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
  v_workspace_count bigint := 0;
  v_registry_count bigint := 0;
  v_projection_ready boolean := false;
  v_query text := lower(trim(coalesce(p_query, '')));
  v_status text := nullif(trim(coalesce(p_status, '')), '');
  v_recruiter_id text := nullif(trim(coalesce(p_recruiter_id, '')), '');
  v_vendor_id text := nullif(trim(coalesce(p_vendor_id, '')), '');
  v_total bigint := 0;
  v_rows jsonb := '[]'::jsonb;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'RecruitOS candidate registry read RPC is service-role only' using errcode = '42501';
  end if;
  if p_tenant_id is null
     or char_length(v_query) > 120
     or (v_status is not null and v_status not in ('Sourced', 'Screening', 'Interview', 'Offered', 'Placed', 'Rejected'))
     or char_length(coalesce(v_recruiter_id, '')) > 128
     or char_length(coalesce(v_vendor_id, '')) > 128
     or p_limit is null or p_limit < 1 or p_limit > 50
     or p_offset is null or p_offset < 0 or p_offset > 500000 then
    raise exception 'RecruitOS candidate registry read filters are invalid' using errcode = '22023';
  end if;
  -- Serialize the bounded read with candidate workflow writers, which lock the same agency row FOR UPDATE.
  perform 1 from public.agencies where id = p_tenant_id for share;
  if not found then
    raise exception 'RecruitOS workspace not found' using errcode = 'P0002';
  end if;

  select payload into v_workspace
  from public.workspace_stores
  where tenant_id = p_tenant_id and store_key = 'workspace';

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

  select count(*) into v_workspace_count
  from jsonb_array_elements(v_workspace->'candidates') as item(candidate);
  select count(*) into v_registry_count
  from public.candidates c where c.tenant_id = p_tenant_id;

  -- Never silently hide legacy candidates or serve a partially projected register.
  v_projection_ready := v_workspace_count = v_registry_count
    and not exists (
      select 1
      from jsonb_array_elements(v_workspace->'candidates') as item(candidate)
      where nullif(trim(item.candidate->>'id'), '') is null
         or not exists (
           select 1 from public.candidates c
           where c.tenant_id = p_tenant_id
             and c.candidate_record_id = trim(item.candidate->>'id')
         )
    )
    and not exists (
      select 1 from public.candidates c
      where c.tenant_id = p_tenant_id
        and not exists (
          select 1
          from jsonb_array_elements(v_workspace->'candidates') as item(candidate)
          where item.candidate->>'id' = c.candidate_record_id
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
  from public.candidates c
  where c.tenant_id = p_tenant_id
    and (v_status is null or c.status = v_status)
    and (v_recruiter_id is null or c.recruiter_id = v_recruiter_id)
    and (v_vendor_id is null or c.vendor_id = v_vendor_id)
    and (
      v_query = ''
      or strpos(lower(coalesce(c.candidate_record_id, '')), v_query) > 0
      or strpos(lower(coalesce(c.record_code, '')), v_query) > 0
      or strpos(lower(coalesce(c.full_name, '')), v_query) > 0
      or strpos(lower(coalesce(c.role_title, '')), v_query) > 0
      or strpos(lower(coalesce(c.email, '')), v_query) > 0
      or strpos(lower(coalesce(c.phone, '')), v_query) > 0
      or strpos(lower(coalesce(c.location, '')), v_query) > 0
      or strpos(lower(coalesce(c.experience_text, '')), v_query) > 0
      or strpos(lower(coalesce(c.recruiter_name, '')), v_query) > 0
      or strpos(lower(coalesce(c.vendor_name, '')), v_query) > 0
      or exists (
        select 1 from public.candidate_skills s
        where s.tenant_id = c.tenant_id
          and s.candidate_record_id = c.candidate_record_id
          and strpos(lower(s.skill_label), v_query) > 0
      )
    );

  select coalesce(jsonb_agg(page.row_data order by page.created_at desc nulls last, page.candidate_record_id asc), '[]'::jsonb)
  into v_rows
  from (
    select
      c.created_at,
      c.candidate_record_id,
      jsonb_build_object(
        'id', c.candidate_record_id,
        'recordCode', coalesce(c.record_code, ''),
        'name', coalesce(c.full_name, ''),
        'role', coalesce(c.role_title, ''),
        'email', coalesce(c.email, ''),
        'phone', coalesce(c.phone, ''),
        'location', coalesce(c.location, ''),
        'experience', coalesce(c.experience_text, ''),
        'status', c.status,
        'source', c.source,
        'recruiterId', c.recruiter_id,
        'recruiter', coalesce(c.recruiter_name, ''),
        'vendorId', c.vendor_id,
        'vendorName', coalesce(c.vendor_name, ''),
        'skills', coalesce((
          select jsonb_agg(s.skill_label order by s.position, s.skill_key)
          from public.candidate_skills s
          where s.tenant_id = c.tenant_id and s.candidate_record_id = c.candidate_record_id
        ), '[]'::jsonb),
        'needsReview', c.needs_review,
        'createdAt', c.created_at,
        'updatedAt', c.updated_at
      ) as row_data
    from public.candidates c
    where c.tenant_id = p_tenant_id
      and (v_status is null or c.status = v_status)
      and (v_recruiter_id is null or c.recruiter_id = v_recruiter_id)
      and (v_vendor_id is null or c.vendor_id = v_vendor_id)
      and (
        v_query = ''
        or strpos(lower(coalesce(c.candidate_record_id, '')), v_query) > 0
        or strpos(lower(coalesce(c.record_code, '')), v_query) > 0
        or strpos(lower(coalesce(c.full_name, '')), v_query) > 0
        or strpos(lower(coalesce(c.role_title, '')), v_query) > 0
        or strpos(lower(coalesce(c.email, '')), v_query) > 0
        or strpos(lower(coalesce(c.phone, '')), v_query) > 0
        or strpos(lower(coalesce(c.location, '')), v_query) > 0
        or strpos(lower(coalesce(c.experience_text, '')), v_query) > 0
        or strpos(lower(coalesce(c.recruiter_name, '')), v_query) > 0
        or strpos(lower(coalesce(c.vendor_name, '')), v_query) > 0
        or exists (
          select 1 from public.candidate_skills s
          where s.tenant_id = c.tenant_id
            and s.candidate_record_id = c.candidate_record_id
            and strpos(lower(s.skill_label), v_query) > 0
        )
      )
    order by c.created_at desc nulls last, c.candidate_record_id asc
    limit p_limit offset p_offset
  ) page;

  return jsonb_build_object(
    'rows', v_rows,
    'total', v_total,
    'projection_ready', true
  );
end;
$$;

revoke all on function public.recruitos_list_candidate_registry(uuid, text, text, text, text, integer, integer) from public, anon, authenticated, service_role;
grant execute on function public.recruitos_list_candidate_registry(uuid, text, text, text, text, integer, integer) to service_role;

comment on function public.recruitos_list_candidate_registry(uuid, text, text, text, text, integer, integer)
  is 'Bounded tenant-scoped candidate list read. API enforces authenticated Candidates permission; incomplete projections are reported for compatibility fallback.';
