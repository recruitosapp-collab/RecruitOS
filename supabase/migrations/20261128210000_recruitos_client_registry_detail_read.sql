-- Bounded, tenant-scoped Client CRM detail reads.
-- Depends on 20261127022000_recruitos_client_registry.sql and the client list read contract.
-- Source only: replay and rollback in disposable PostgreSQL before any route flag is enabled.

do $$
begin
  if to_regclass('public.agencies') is null
     or to_regclass('public.workspace_stores') is null
     or to_regclass('public.clients') is null
     or to_regprocedure('public.recruitos_list_client_registry(uuid,text,text,text,text,date,date,integer,integer)') is null then
    raise exception 'Apply the tenant and client registry migrations before the client detail API.';
  end if;
end;
$$;

create or replace function public.recruitos_get_client_registry_record(
  p_tenant_id uuid,
  p_record_id text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_clients jsonb;
  v_expected_count bigint := 0;
  v_distinct_count bigint := 0;
  v_registry_count bigint := 0;
  v_total bigint := 0;
  v_rows jsonb := '[]'::jsonb;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception using errcode = '42501', message = 'RecruitOS client detail RPC is service-role only.';
  end if;
  if p_tenant_id is null
     or p_record_id is null
     or char_length(trim(p_record_id)) not between 1 and 120
     or p_record_id <> trim(p_record_id)
     or p_record_id ~ '[[:cntrl:]]' then
    raise exception using errcode = '22023', message = 'Client detail record ID is invalid.';
  end if;

  perform 1 from public.agencies where id = p_tenant_id for share;
  if not found then
    raise exception using errcode = '23503', message = 'Client detail tenant does not exist.';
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

  select count(*),
         coalesce(jsonb_agg(jsonb_build_object(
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
         ) order by c.client_id), '[]'::jsonb)
    into v_total, v_rows
    from public.clients c
   where c.tenant_id = p_tenant_id
     and c.client_id = p_record_id;

  return jsonb_build_object('rows', v_rows, 'total', v_total, 'projection_ready', true);
end;
$function$;

revoke all on function public.recruitos_get_client_registry_record(uuid, text)
  from public, anon, authenticated, service_role;
grant execute on function public.recruitos_get_client_registry_record(uuid, text)
  to service_role;

comment on function public.recruitos_get_client_registry_record(uuid, text)
  is 'Bounded tenant-scoped Client CRM detail read. Reconciles the complete source register before returning at most one company-only row; contact, tax, billing and notes are never projected.';
