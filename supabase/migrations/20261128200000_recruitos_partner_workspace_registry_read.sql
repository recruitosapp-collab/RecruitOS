-- Bounded, tenant-scoped Recruiter/Vendor list reads over the workspace compatibility source.
-- This reduces Worker payload and excludes contact/PII fields; it does not create normalized profile tables.
do $$
begin
  if to_regclass('public.agencies') is null or to_regclass('public.workspace_stores') is null then
    raise exception 'Apply the RecruitOS tenant/workspace migrations before the partner registry read API.';
  end if;
end;
$$;

create index if not exists workspace_stores_partner_search_gin_idx
  on public.workspace_stores using gin (
    jsonb_to_tsvector(
      'simple'::regconfig,
      coalesce(payload #> '{workspaceData,Recruiters}', '[]'::jsonb)
        || coalesce(payload #> '{workspaceData,Vendors}', '[]'::jsonb),
      '["string", "numeric"]'::jsonb
    )
  )
  where store_key = 'workspace';

create or replace function public.recruitos_list_partner_workspace_registry(
  p_tenant_id uuid, p_view text, p_query text, p_status text, p_limit integer, p_offset integer
) returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_payload jsonb;
  v_records jsonb;
  v_expected_count bigint;
  v_distinct_count bigint;
  v_code_count bigint;
  v_total bigint;
  v_rows jsonb;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'RecruitOS partner registry RPC is service-role only' using errcode = '42501';
  end if;
  if p_tenant_id is null or p_view is null or p_view not in ('recruiters', 'vendors')
    or coalesce(char_length(btrim(p_query)), 0) > 120
    or coalesce(char_length(btrim(p_status)), 0) > 64
    or p_limit is null or p_limit < 1 or p_limit > 50
    or p_offset is null or p_offset < 0 or p_offset > 500000 then
    raise exception 'Invalid partner registry query' using errcode = '22023';
  end if;

  perform 1 from public.agencies where id = p_tenant_id for share;
  if not found then raise exception 'Workspace not found' using errcode = 'P0002'; end if;

  select payload into v_payload
  from public.workspace_stores
  where tenant_id = p_tenant_id and store_key = 'workspace'
  for share;
  if not found then return jsonb_build_object('projection_ready', false, 'rows', '[]'::jsonb, 'total', 0); end if;

  v_records := case when p_view = 'recruiters'
    then v_payload #> '{workspaceData,Recruiters}'
    else v_payload #> '{workspaceData,Vendors}' end;
  if jsonb_typeof(v_records) is distinct from 'array' then
    return jsonb_build_object('projection_ready', false, 'rows', '[]'::jsonb, 'total', 0);
  end if;

  select count(*), count(distinct nullif(btrim(value->>'id'), ''))
    into v_expected_count, v_distinct_count
  from jsonb_array_elements(v_records) as entry(value);
  if v_expected_count <> v_distinct_count or exists (
    select 1 from jsonb_array_elements(v_records) as entry(value)
    where jsonb_typeof(value) is distinct from 'object'
      or coalesce(btrim(value->>'id'), '') = ''
      or char_length(value->>'id') > 128
      or char_length(coalesce(value->>'status', '')) > 64
  ) then
    return jsonb_build_object('projection_ready', false, 'rows', '[]'::jsonb, 'total', 0);
  end if;

  if p_view = 'recruiters' then
    if exists (
      select 1 from jsonb_array_elements(v_records) as entry(value)
      where (value ? 'specialties' and jsonb_typeof(value->'specialties') not in ('array', 'string', 'null'))
        or (jsonb_typeof(value->'specialties') = 'array' and exists (
          select 1 from jsonb_array_elements(case when jsonb_typeof(value->'specialties') = 'array' then value->'specialties' else '[]'::jsonb end) as specialty(item)
          where jsonb_typeof(specialty.item) is distinct from 'string'
            or char_length(specialty.item #>> '{}') > 64
        ))
        or char_length(coalesce(value->>'recruiterCode', value->>'recordCode', value->>'code', '')) > 64
        or (value ? 'target' and jsonb_typeof(value->'target') not in ('number', 'string', 'null'))
        or char_length(coalesce(value->>'target', '')) > 80
    ) then
      return jsonb_build_object('projection_ready', false, 'rows', '[]'::jsonb, 'total', 0);
    end if;
    select count(distinct lower(btrim(coalesce(value->>'recruiterCode', value->>'recordCode', value->>'code'))))
      into v_code_count
    from jsonb_array_elements(v_records) as entry(value)
    where coalesce(btrim(coalesce(value->>'recruiterCode', value->>'recordCode', value->>'code')), '') <> '';
  else
    if exists (
      select 1 from jsonb_array_elements(v_records) as entry(value)
      where char_length(coalesce(value->>'vendorCode', value->>'recordCode', value->>'code', '')) > 64
        or char_length(coalesce(value->>'companyName', value->>'company', '')) > 180
        or char_length(coalesce(value->>'specialty', '')) > 120
        or (value ? 'commissionPercent' and jsonb_typeof(value->'commissionPercent') not in ('number', 'string', 'null'))
        or (coalesce(value->>'commissionPercent', '') <> ''
          and (value->>'commissionPercent' !~ '^[0-9]+([.][0-9]+)?$'
            or (value->>'commissionPercent')::numeric < 0
            or (value->>'commissionPercent')::numeric > 100))
    ) then
      return jsonb_build_object('projection_ready', false, 'rows', '[]'::jsonb, 'total', 0);
    end if;
    select count(distinct lower(btrim(coalesce(value->>'vendorCode', value->>'recordCode', value->>'code'))))
      into v_code_count
    from jsonb_array_elements(v_records) as entry(value)
    where coalesce(btrim(coalesce(value->>'vendorCode', value->>'recordCode', value->>'code')), '') <> '';
  end if;

  if v_code_count <> (
    select count(*) from jsonb_array_elements(v_records) as entry(value)
    where coalesce(btrim(case when p_view = 'recruiters'
      then coalesce(value->>'recruiterCode', value->>'recordCode', value->>'code')
      else coalesce(value->>'vendorCode', value->>'recordCode', value->>'code') end), '') <> ''
  ) then
    return jsonb_build_object('projection_ready', false, 'rows', '[]'::jsonb, 'total', 0);
  end if;

  -- GIN is a coarse tenant-local prefilter only; the final predicate searches safe fields exclusively.
  if coalesce(btrim(p_query), '') <> '' and not exists (
    select 1 from public.workspace_stores indexed
    where indexed.tenant_id = p_tenant_id and indexed.store_key = 'workspace'
      and jsonb_to_tsvector('simple'::regconfig,
        coalesce(indexed.payload #> '{workspaceData,Recruiters}', '[]'::jsonb)
          || coalesce(indexed.payload #> '{workspaceData,Vendors}', '[]'::jsonb),
        '["string", "numeric"]'::jsonb
      ) @@ plainto_tsquery('simple'::regconfig, btrim(p_query))
  ) then
    return jsonb_build_object('projection_ready', true, 'rows', '[]'::jsonb, 'total', 0);
  end if;

  with filtered as materialized (
    select entry.value
    from jsonb_array_elements(v_records) as entry(value)
    where (p_status is null or lower(coalesce(value->>'status', '')) = lower(p_status))
      and (coalesce(btrim(p_query), '') = ''
        or to_tsvector('simple'::regconfig, concat_ws(' ',
          value->>'id',
          case when p_view = 'recruiters'
            then coalesce(value->>'recruiterCode', value->>'recordCode', value->>'code')
            else coalesce(value->>'vendorCode', value->>'recordCode', value->>'code') end,
          value->>'status',
          case when p_view = 'recruiters'
            then coalesce(value->'specialties', '[]'::jsonb)::text || ' ' || (value->>'target')
            else concat_ws(' ', coalesce(value->>'companyName', value->>'company'), value->>'specialty', value->>'commissionPercent') end
        )) @@ plainto_tsquery('simple'::regconfig, btrim(p_query)))
  ),
  page as (
    select value,
      row_number() over (order by coalesce(value->>'updatedAt', '') desc, value->>'id' asc) as ordinal
    from filtered
    order by coalesce(value->>'updatedAt', '') desc, value->>'id' asc
    limit p_limit offset p_offset
  )
  select (select count(*) from filtered),
    coalesce(jsonb_agg(case when p_view = 'recruiters' then jsonb_build_object(
      'id', value->>'id',
      'recruiterCode', coalesce(value->>'recruiterCode', value->>'recordCode', value->>'code', ''),
      'status', coalesce(value->>'status', ''),
      'specialties', case
        when jsonb_typeof(value->'specialties') = 'array' then value->'specialties'
        when jsonb_typeof(value->'specialties') = 'string' and btrim(value->>'specialties') <> '' then jsonb_build_array(btrim(value->>'specialties'))
        else '[]'::jsonb end,
      'target', case when jsonb_typeof(value->'target') in ('number', 'string') then value->'target' else 'null'::jsonb end,
      'createdAt', value->'createdAt', 'updatedAt', value->'updatedAt'
    ) else jsonb_build_object(
      'id', value->>'id',
      'vendorCode', coalesce(value->>'vendorCode', value->>'recordCode', value->>'code', ''),
      'companyName', coalesce(value->>'companyName', value->>'company', ''),
      'status', coalesce(value->>'status', ''),
      'specialty', coalesce(value->>'specialty', ''),
      'commissionPercent', case when coalesce(value->>'commissionPercent', '') ~ '^[0-9]+([.][0-9]+)?$'
        then to_jsonb((value->>'commissionPercent')::numeric) else 'null'::jsonb end,
      'createdAt', value->'createdAt', 'updatedAt', value->'updatedAt'
    ) end order by ordinal), '[]'::jsonb)
    into v_total, v_rows
  from page;

  return jsonb_build_object('projection_ready', true, 'rows', v_rows, 'total', v_total);
end;
$$;

revoke all on function public.recruitos_list_partner_workspace_registry(uuid,text,text,text,integer,integer) from public, anon, authenticated;
grant execute on function public.recruitos_list_partner_workspace_registry(uuid,text,text,text,integer,integer) to service_role;
comment on function public.recruitos_list_partner_workspace_registry(uuid,text,text,text,integer,integer)
  is 'Tenant-scoped bounded recruiter/vendor list read over workspace JSONB; returns only non-contact fields and is not a normalized profile projection.';
