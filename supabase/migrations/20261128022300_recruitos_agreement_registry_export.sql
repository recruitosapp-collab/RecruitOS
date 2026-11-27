-- Bounded, transaction-consistent Agreement Registry CSV export.
-- Depends on 20261128010000_recruitos_agreement_registry_read_api.sql.
do $$
begin
  if to_regclass('public.agencies') is null
     or to_regclass('public.workspace_stores') is null
     or to_regclass('public.agreements') is null
     or to_regclass('public.agreement_versions') is null
     or to_regclass('public.agreement_events') is null
     or to_regprocedure('public.recruitos_list_agreement_registry(uuid,text,text,text,text,date,date,date,date,integer,integer)') is null then
    raise exception 'Apply the Agreement Registry read migration before the export migration.';
  end if;
end;
$$;

create or replace function public.recruitos_export_agreement_registry(
  p_tenant_id uuid,
  p_query text default '',
  p_status text default null,
  p_type text default null,
  p_client_id text default null,
  p_effective_from date default null,
  p_effective_to date default null,
  p_expiry_from date default null,
  p_expiry_to date default null,
  p_max_rows integer default 5000
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_page jsonb;
  v_page_rows jsonb;
  v_rows jsonb := '[]'::jsonb;
  v_total bigint := 0;
  v_offset integer := 0;
  v_count integer;
begin
  if auth.role() <> 'service_role' then
    raise exception using errcode = '42501', message = 'Service role is required for agreement registry exports.';
  end if;
  if p_tenant_id is null or p_max_rows is null or p_max_rows < 1 or p_max_rows > 5000 then
    raise exception using errcode = '22023', message = 'Agreement registry export limit is invalid.';
  end if;

  perform 1 from public.agencies where id = p_tenant_id for share;
  if not found then
    raise exception using errcode = '23503', message = 'Agreement export tenant does not exist.';
  end if;
  perform 1 from public.workspace_stores
   where tenant_id = p_tenant_id and store_key = 'workspace'
   for share;

  v_page := public.recruitos_list_agreement_registry(
    p_tenant_id, p_query, p_status, p_type, p_client_id,
    p_effective_from, p_effective_to, p_expiry_from, p_expiry_to, 50, 0
  );
  if jsonb_typeof(v_page) is distinct from 'object'
     or coalesce(v_page ->> 'projection_ready', 'false') <> 'true' then
    return jsonb_build_object('rows', '[]'::jsonb, 'total', 0, 'projection_ready', false, 'too_many', false);
  end if;
  v_total := (v_page ->> 'total')::bigint;
  if v_total > p_max_rows then
    return jsonb_build_object('rows', '[]'::jsonb, 'total', v_total, 'projection_ready', true, 'too_many', true);
  end if;
  v_page_rows := v_page -> 'rows';
  if jsonb_typeof(v_page_rows) is distinct from 'array' then
    raise exception using errcode = '22000', message = 'Agreement export page is invalid.';
  end if;
  v_rows := v_page_rows;
  v_offset := jsonb_array_length(v_page_rows);

  while v_offset < v_total loop
    v_page := public.recruitos_list_agreement_registry(
      p_tenant_id, p_query, p_status, p_type, p_client_id,
      p_effective_from, p_effective_to, p_expiry_from, p_expiry_to, 50, v_offset
    );
    if jsonb_typeof(v_page) is distinct from 'object'
       or coalesce(v_page ->> 'projection_ready', 'false') <> 'true'
       or (v_page ->> 'total')::bigint <> v_total then
      raise exception using errcode = '40001', message = 'Agreement registry changed during export; retry the export.';
    end if;
    v_page_rows := v_page -> 'rows';
    if jsonb_typeof(v_page_rows) is distinct from 'array' then
      raise exception using errcode = '22000', message = 'Agreement export page is invalid.';
    end if;
    v_count := jsonb_array_length(v_page_rows);
    if v_count = 0 or v_offset + v_count > v_total then
      raise exception using errcode = '40001', message = 'Agreement export pages are incomplete; retry the export.';
    end if;
    v_rows := v_rows || v_page_rows;
    v_offset := v_offset + v_count;
  end loop;

  if jsonb_array_length(v_rows) <> v_total then
    raise exception using errcode = '40001', message = 'Agreement export is incomplete; retry the export.';
  end if;
  return jsonb_build_object('rows', v_rows, 'total', v_total, 'projection_ready', true, 'too_many', false);
end;
$$;

revoke all on function public.recruitos_export_agreement_registry(uuid,text,text,text,text,date,date,date,date,integer) from public, anon, authenticated;
grant execute on function public.recruitos_export_agreement_registry(uuid,text,text,text,text,date,date,date,date,integer) to service_role;
comment on function public.recruitos_export_agreement_registry(uuid,text,text,text,text,date,date,date,date,integer)
  is 'Returns a transaction-consistent, tenant-scoped Agreement Registry export capped at 5000 rows.';
