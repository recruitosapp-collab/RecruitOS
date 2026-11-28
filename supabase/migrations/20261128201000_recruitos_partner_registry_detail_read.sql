-- Migration dependency guard.
do $$
begin
  if to_regclass('public.agencies') is null or to_regclass('public.workspace_stores') is null then
    raise exception 'Apply the RecruitOS tenant/workspace migrations before the partner detail read API.';
  end if;
end;
$$;

-- Bounded, tenant-scoped recruiter/vendor detail reads for Public API v1.
-- This remains a workspace JSONB compatibility projection, not normalized partner persistence.
create or replace function public.recruitos_get_partner_workspace_record(
  p_tenant_id uuid,
  p_view text,
  p_record_id text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_payload jsonb;
  v_records jsonb;
  v_record jsonb;
  v_projected jsonb;
  v_expected_count bigint;
  v_distinct_count bigint;
  v_code_count bigint;
  v_code_rows bigint;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'RecruitOS partner detail RPC is service-role only' using errcode = '42501';
  end if;
  if p_tenant_id is null
    or p_view is null or p_view not in ('recruiters', 'vendors')
    or p_record_id is null or char_length(btrim(p_record_id)) not between 1 and 128
    or p_record_id <> btrim(p_record_id) then
    raise exception 'Invalid partner detail query' using errcode = '22023';
  end if;

  perform 1 from public.agencies where id = p_tenant_id for share;
  if not found then raise exception 'Workspace not found' using errcode = 'P0002'; end if;

  select payload into v_payload
  from public.workspace_stores
  where tenant_id = p_tenant_id and store_key = 'workspace'
  for share;
  if not found then
    return jsonb_build_object('projection_ready', false, 'rows', '[]'::jsonb, 'total', 0);
  end if;

  v_records := case when p_view = 'recruiters'
    then v_payload #> '{workspaceData,Recruiters}'
    else v_payload #> '{workspaceData,Vendors}' end;
  if jsonb_typeof(v_records) is distinct from 'array' then
    return jsonb_build_object('projection_ready', false, 'rows', '[]'::jsonb, 'total', 0);
  end if;

  -- A detail response is trusted only when the complete source register has
  -- unique, bounded identities and codes; never serve one row from a partial
  -- or ambiguous compatibility projection.
  select count(*), count(distinct nullif(btrim(value->>'id'), ''))
    into v_expected_count, v_distinct_count
  from jsonb_array_elements(v_records) as entry(value);
  if v_expected_count <> v_distinct_count or exists (
    select 1 from jsonb_array_elements(v_records) as entry(value)
    where jsonb_typeof(value) is distinct from 'object'
      or coalesce(btrim(value->>'id'), '') = ''
      or jsonb_typeof(value->'id') is distinct from 'string'
      or value->>'id' <> btrim(value->>'id')
      or char_length(value->>'id') > 128
      or char_length(coalesce(value->>'status', '')) > 64
      or (value ? 'status' and jsonb_typeof(value->'status') not in ('string', 'null'))
  ) then
    return jsonb_build_object('projection_ready', false, 'rows', '[]'::jsonb, 'total', 0);
  end if;

  if p_view = 'recruiters' then
    if exists (
      select 1 from jsonb_array_elements(v_records) as entry(value)
      where (value ? 'recruiterCode' and jsonb_typeof(value->'recruiterCode') not in ('string', 'null'))
        or (value ? 'recordCode' and jsonb_typeof(value->'recordCode') not in ('string', 'null'))
        or (value ? 'code' and jsonb_typeof(value->'code') not in ('string', 'null'))
        or (value ? 'specialties' and jsonb_typeof(value->'specialties') not in ('array', 'string', 'null'))
        or (jsonb_typeof(value->'specialties') = 'string' and char_length(value->>'specialties') > 64)
        or (jsonb_typeof(value->'specialties') = 'array' and jsonb_array_length(value->'specialties') > 40)
        or (jsonb_typeof(value->'specialties') = 'array' and exists (
          select 1
          from jsonb_array_elements(case when jsonb_typeof(value->'specialties') = 'array' then value->'specialties' else '[]'::jsonb end) as specialty(item)
          where jsonb_typeof(specialty.item) is distinct from 'string'
            or char_length(specialty.item #>> '{}') > 64
        ))
        or char_length(coalesce(value->>'recruiterCode', value->>'recordCode', value->>'code', '')) > 64
        or (value ? 'target' and jsonb_typeof(value->'target') not in ('number', 'string', 'null'))
        or char_length(coalesce(value->>'target', '')) > 80
        or (value ? 'createdAt' and jsonb_typeof(value->'createdAt') not in ('string', 'null'))
        or (value ? 'updatedAt' and jsonb_typeof(value->'updatedAt') not in ('string', 'null'))
    ) then
      return jsonb_build_object('projection_ready', false, 'rows', '[]'::jsonb, 'total', 0);
    end if;
    select count(distinct lower(btrim(coalesce(value->>'recruiterCode', value->>'recordCode', value->>'code')))),
      count(*) filter (where coalesce(btrim(coalesce(value->>'recruiterCode', value->>'recordCode', value->>'code')), '') <> '')
      into v_code_count, v_code_rows
    from jsonb_array_elements(v_records) as entry(value);
  else
    if exists (
      select 1 from jsonb_array_elements(v_records) as entry(value)
      where (value ? 'vendorCode' and jsonb_typeof(value->'vendorCode') not in ('string', 'null'))
        or (value ? 'recordCode' and jsonb_typeof(value->'recordCode') not in ('string', 'null'))
        or (value ? 'code' and jsonb_typeof(value->'code') not in ('string', 'null'))
        or char_length(coalesce(value->>'vendorCode', value->>'recordCode', value->>'code', '')) > 64
        or char_length(coalesce(value->>'companyName', value->>'company', '')) > 180
        or char_length(coalesce(value->>'specialty', '')) > 120
        or (value ? 'companyName' and jsonb_typeof(value->'companyName') not in ('string', 'null'))
        or (value ? 'company' and jsonb_typeof(value->'company') not in ('string', 'null'))
        or (value ? 'specialty' and jsonb_typeof(value->'specialty') not in ('string', 'null'))
        or (value ? 'commissionPercent' and jsonb_typeof(value->'commissionPercent') not in ('number', 'string', 'null'))
        or (value ? 'createdAt' and jsonb_typeof(value->'createdAt') not in ('string', 'null'))
        or (value ? 'updatedAt' and jsonb_typeof(value->'updatedAt') not in ('string', 'null'))
        or (coalesce(value->>'commissionPercent', '') <> ''
          and (char_length(value->>'commissionPercent') > 18
            or value->>'commissionPercent' !~ '^[0-9]+([.][0-9]+)?$'
            or (value->>'commissionPercent')::numeric < 0
            or (value->>'commissionPercent')::numeric > 100))
    ) then
      return jsonb_build_object('projection_ready', false, 'rows', '[]'::jsonb, 'total', 0);
    end if;
    select count(distinct lower(btrim(coalesce(value->>'vendorCode', value->>'recordCode', value->>'code')))),
      count(*) filter (where coalesce(btrim(coalesce(value->>'vendorCode', value->>'recordCode', value->>'code')), '') <> '')
      into v_code_count, v_code_rows
    from jsonb_array_elements(v_records) as entry(value);
  end if;

  if v_code_count <> v_code_rows then
    return jsonb_build_object('projection_ready', false, 'rows', '[]'::jsonb, 'total', 0);
  end if;

  select value into v_record
  from jsonb_array_elements(v_records) as entry(value)
  where value->>'id' = p_record_id
  limit 1;
  if not found then
    return jsonb_build_object('projection_ready', true, 'rows', '[]'::jsonb, 'total', 0);
  end if;

  if p_view = 'recruiters' then
    v_projected := jsonb_build_object(
      'id', v_record->>'id',
      'recruiterCode', coalesce(v_record->>'recruiterCode', v_record->>'recordCode', v_record->>'code', ''),
      'status', coalesce(v_record->>'status', ''),
      'specialties', case
        when jsonb_typeof(v_record->'specialties') = 'array' then v_record->'specialties'
        when jsonb_typeof(v_record->'specialties') = 'string' and btrim(v_record->>'specialties') <> '' then jsonb_build_array(btrim(v_record->>'specialties'))
        else '[]'::jsonb end,
      'target', case when jsonb_typeof(v_record->'target') in ('number', 'string') then v_record->'target' else 'null'::jsonb end,
      'createdAt', v_record->'createdAt',
      'updatedAt', v_record->'updatedAt'
    );
  else
    v_projected := jsonb_build_object(
      'id', v_record->>'id',
      'vendorCode', coalesce(v_record->>'vendorCode', v_record->>'recordCode', v_record->>'code', ''),
      'companyName', coalesce(v_record->>'companyName', v_record->>'company', ''),
      'status', coalesce(v_record->>'status', ''),
      'specialty', coalesce(v_record->>'specialty', ''),
      'commissionPercent', case
        when coalesce(v_record->>'commissionPercent', '') ~ '^[0-9]+([.][0-9]+)?$'
          then to_jsonb((v_record->>'commissionPercent')::numeric)
        else 'null'::jsonb end,
      'createdAt', v_record->'createdAt',
      'updatedAt', v_record->'updatedAt'
    );
  end if;

  return jsonb_build_object('projection_ready', true, 'rows', jsonb_build_array(v_projected), 'total', 1);
end;
$function$;

revoke all on function public.recruitos_get_partner_workspace_record(uuid, text, text) from public, anon, authenticated, service_role;
grant execute on function public.recruitos_get_partner_workspace_record(uuid, text, text) to service_role;
comment on function public.recruitos_get_partner_workspace_record(uuid, text, text)
  is 'Tenant-scoped bounded recruiter/vendor detail read; returns only non-contact fields and requires complete source-register identity/code reconciliation.';
