-- Bounded, tenant-scoped Client CRM list reads.
-- Depends on 20261127022000_recruitos_client_registry.sql.
-- Source only: replay and rollback in disposable PostgreSQL before any route flag is enabled.

do $$
begin
  if to_regclass('public.agencies') is null
     or to_regclass('public.workspace_stores') is null
     or to_regclass('public.clients') is null
     or to_regprocedure('public.recruitos_record_client_registry(uuid,jsonb,jsonb,text)') is null then
    raise exception 'Apply the tenant and client registry write migrations before the client read API.';
  end if;
end;
$$;

create index if not exists clients_tenant_search_gin_idx
  on public.clients using gin (
    to_tsvector('simple'::regconfig, concat_ws(' ', client_id, coalesce(client_code, ''),
      company_name, industry, company_size, city, status, lead_stage, source, coalesce(owner_id, '')))
  );
create index if not exists clients_tenant_status_updated_idx
  on public.clients (tenant_id, status, updated_at desc, client_id);
create index if not exists clients_tenant_lead_stage_updated_idx
  on public.clients (tenant_id, lead_stage, updated_at desc, client_id);

create or replace function public.recruitos_list_client_registry(
  p_tenant_id uuid,
  p_query text default '',
  p_status text default null,
  p_lead_stage text default null,
  p_owner_id text default null,
  p_follow_up_from date default null,
  p_follow_up_to date default null,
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
  v_clients jsonb;
  v_expected_count bigint := 0;
  v_distinct_count bigint := 0;
  v_registry_count bigint := 0;
  v_total bigint := 0;
  v_rows jsonb := '[]'::jsonb;
  v_query text := lower(trim(coalesce(p_query, '')));
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception using errcode = '42501', message = 'RecruitOS client registry read RPC is service-role only.';
  end if;
  if p_tenant_id is null
     or char_length(v_query) > 120
     or (p_status is not null and p_status not in ('Lead', 'Active', 'Paused', 'Inactive'))
     or (p_lead_stage is not null and p_lead_stage not in (
       'New', 'Contacted', 'Meeting Scheduled', 'Qualified', 'Proposal Sent',
       'Requirements Shared', 'Negotiation', 'Agreement Signed', 'Converted', 'Lost'
     ))
     or char_length(coalesce(p_owner_id, '')) > 128
     or (p_follow_up_from is not null and p_follow_up_to is not null and p_follow_up_from > p_follow_up_to)
     or p_limit is null or p_limit < 1 or p_limit > 50
     or p_offset is null or p_offset < 0 or p_offset > 500000 then
    raise exception using errcode = '22023', message = 'Client registry read filters are invalid.';
  end if;

  perform 1 from public.agencies where id = p_tenant_id for share;
  if not found then
    raise exception using errcode = '23503', message = 'Client registry tenant does not exist.';
  end if;

  select payload -> 'clients'
    into v_clients
    from public.workspace_stores
   where tenant_id = p_tenant_id and store_key = 'workspace'
   for share;
  if not found or jsonb_typeof(v_clients) is distinct from 'array' then
    return jsonb_build_object('rows', '[]'::jsonb, 'total', 0, 'projection_ready', false);
  end if;
  if jsonb_array_length(v_clients) > 10000 then
    return jsonb_build_object('rows', '[]'::jsonb, 'total', 0, 'projection_ready', false);
  end if;

  select count(*), count(distinct nullif(trim(item.value ->> 'id'), ''))
    into v_expected_count, v_distinct_count
    from jsonb_array_elements(v_clients) item(value);
  if v_expected_count <> v_distinct_count
     or exists (
       select 1 from jsonb_array_elements(v_clients) item(value)
       where jsonb_typeof(item.value) is distinct from 'object'
          or nullif(trim(item.value ->> 'id'), '') is null
     ) then
    return jsonb_build_object('rows', '[]'::jsonb, 'total', 0, 'projection_ready', false);
  end if;

  select count(*) into v_registry_count
    from public.clients c where c.tenant_id = p_tenant_id;
  if v_registry_count <> v_expected_count
     or exists (
       select 1 from jsonb_array_elements(v_clients) item(value)
       where not exists (
         select 1 from public.clients c
          where c.tenant_id = p_tenant_id
            and c.client_id = trim(item.value ->> 'id')
            and c.source_snapshot = item.value
            and c.client_code is not distinct from nullif(trim(item.value ->> 'recordCode'), '')
            and c.company_name is not distinct from nullif(trim(item.value ->> 'company'), '')
            and c.industry is not distinct from coalesce(item.value ->> 'industry', '')
            and c.company_size is not distinct from coalesce(item.value ->> 'companySize', '')
            and c.gstin is not distinct from coalesce(item.value ->> 'gstin', '')
            and c.billing_address is not distinct from coalesce(item.value ->> 'billingAddress', '')
            and c.owner_id is not distinct from nullif(trim(item.value ->> 'ownerId'), '')
            and c.owner_name_snapshot is not distinct from coalesce(item.value ->> 'ownerName', '')
            and c.primary_contact_name is not distinct from coalesce(item.value ->> 'contact', '')
            and c.primary_contact_email is not distinct from coalesce(item.value ->> 'email', '')
            and c.primary_contact_phone is not distinct from coalesce(item.value ->> 'phone', '')
            and c.city is not distinct from coalesce(item.value ->> 'city', '')
            and c.status is not distinct from item.value ->> 'status'
            and c.lead_stage is not distinct from coalesce(item.value ->> 'leadStage', '')
            and c.source is not distinct from coalesce(item.value ->> 'source', '')
            and c.follow_up_on::text is not distinct from nullif(trim(item.value ->> 'followUp'), '')
            and c.notes is not distinct from coalesce(item.value ->> 'notes', '')
       )
     )
     or exists (
       select 1 from public.clients c
        where c.tenant_id = p_tenant_id
          and not exists (
            select 1 from jsonb_array_elements(v_clients) item(value)
             where trim(item.value ->> 'id') = c.client_id
          )
     ) then
    return jsonb_build_object('rows', '[]'::jsonb, 'total', 0, 'projection_ready', false);
  end if;

  select count(*) into v_total
    from public.clients c
   where c.tenant_id = p_tenant_id
     and (p_status is null or c.status = p_status)
     and (p_lead_stage is null or c.lead_stage = p_lead_stage)
     and (p_owner_id is null or c.owner_id = p_owner_id)
     and (p_follow_up_from is null or c.follow_up_on >= p_follow_up_from)
     and (p_follow_up_to is null or c.follow_up_on <= p_follow_up_to)
     and (
       v_query = ''
       or to_tsvector('simple'::regconfig, concat_ws(' ', c.client_id, coalesce(c.client_code, ''),
         c.company_name, c.industry, c.company_size, c.city, c.status, c.lead_stage, c.source, coalesce(c.owner_id, '')))
          @@ plainto_tsquery('simple'::regconfig, v_query)
     );

  select coalesce(jsonb_agg(page.row_data order by page.updated_at desc nulls last, page.client_id asc), '[]'::jsonb)
    into v_rows
    from (
      select c.client_id, c.updated_at,
        jsonb_build_object(
          'id', c.client_id,
          'clientCode', coalesce(c.client_code, ''),
          'companyName', c.company_name,
          'name', c.company_name,
          'industry', c.industry,
          'companySize', c.company_size,
          'status', c.status,
          'pipelineStage', c.lead_stage,
          'ownerId', c.owner_id,
          'source', c.source,
          'createdAt', c.created_at,
          'updatedAt', c.updated_at
        ) as row_data
        from public.clients c
       where c.tenant_id = p_tenant_id
         and (p_status is null or c.status = p_status)
         and (p_lead_stage is null or c.lead_stage = p_lead_stage)
         and (p_owner_id is null or c.owner_id = p_owner_id)
         and (p_follow_up_from is null or c.follow_up_on >= p_follow_up_from)
         and (p_follow_up_to is null or c.follow_up_on <= p_follow_up_to)
         and (
           v_query = ''
           or to_tsvector('simple'::regconfig, concat_ws(' ', c.client_id, coalesce(c.client_code, ''),
             c.company_name, c.industry, c.company_size, c.city, c.status, c.lead_stage, c.source, coalesce(c.owner_id, '')))
              @@ plainto_tsquery('simple'::regconfig, v_query)
         )
       order by c.updated_at desc nulls last, c.client_id asc
       limit p_limit offset p_offset
    ) page;

  return jsonb_build_object('rows', v_rows, 'total', v_total, 'projection_ready', true);
end;
$$;

revoke all on function public.recruitos_list_client_registry(uuid, text, text, text, text, date, date, integer, integer)
  from public, anon, authenticated, service_role;
grant execute on function public.recruitos_list_client_registry(uuid, text, text, text, text, date, date, integer, integer)
  to service_role;

comment on function public.recruitos_list_client_registry(uuid, text, text, text, text, date, date, integer, integer)
  is 'Bounded tenant-scoped Client CRM list read. Only safe company fields are projected; contact, GSTIN, billing and notes remain private. An incomplete exact-ID/snapshot projection returns an explicit empty compatibility marker.';
