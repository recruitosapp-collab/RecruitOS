-- Tenant-scoped, indexed Agreement Registry read API.
-- Depends on the client/agreement write-side migration and current agencies/workspace_stores tenant model.
do $$
begin
  if to_regclass('public.agencies') is null
     or to_regclass('public.workspace_stores') is null
     or to_regclass('public.agreements') is null
     or to_regclass('public.agreement_versions') is null
     or to_regclass('public.agreement_events') is null
     or to_regprocedure('public.recruitos_record_agreement_registry(uuid,jsonb,jsonb,text)') is null then
    raise exception 'Apply the current tenant, client and agreement registry write migrations first.';
  end if;
end;
$$;

create index if not exists agreements_tenant_search_gin_idx
  on public.agreements using gin (
    to_tsvector('simple'::regconfig, concat_ws(' ', agreement_id, coalesce(agreement_code, ''), client_id,
      agreement_name, agreement_type, status, fee_model, payment_terms, notice_period, currency, client_name_snapshot))
  );
create index if not exists agreements_tenant_status_updated_idx
  on public.agreements (tenant_id, status, updated_at desc, agreement_id asc);
create index if not exists agreements_tenant_type_status_idx
  on public.agreements (tenant_id, agreement_type, status, updated_at desc, agreement_id asc);
create index if not exists agreements_tenant_effective_date_idx
  on public.agreements (tenant_id, effective_date, updated_at desc, agreement_id asc);
create index if not exists agreements_tenant_client_updated_idx
  on public.agreements (tenant_id, client_id, updated_at desc, agreement_id asc);

alter table public.agreements enable row level security;
alter table public.agreement_versions enable row level security;
alter table public.agreement_events enable row level security;

create or replace function public.recruitos_list_agreement_registry(
  p_tenant_id uuid,
  p_query text default '',
  p_status text default null,
  p_type text default null,
  p_client_id text default null,
  p_effective_from date default null,
  p_effective_to date default null,
  p_expiry_from date default null,
  p_expiry_to date default null,
  p_limit integer default 25,
  p_offset integer default 0
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_legacy jsonb;
  v_legacy_count integer;
  v_legacy_unique integer;
  v_relational_count integer;
  v_projection_ready boolean := false;
  v_total bigint;
  v_rows jsonb;
begin
  if auth.role() <> 'service_role' then
    raise exception using errcode = '42501', message = 'Service role is required for agreement registry reads.';
  end if;
  if p_tenant_id is null
     or char_length(coalesce(p_query, '')) > 120
     or char_length(coalesce(p_client_id, '')) > 128
     or p_limit is null or p_limit < 1 or p_limit > 50
     or p_offset is null or p_offset < 0 or p_offset > 500000
     or (p_status is not null and p_status not in ('Draft', 'Pending', 'Active', 'Expired'))
     or (p_type is not null and p_type not in ('MSA', 'NDA', 'SOW', 'Retainer', 'Contingency', 'Contract Staffing', 'Other'))
     or (p_effective_from is not null and p_effective_to is not null and p_effective_from > p_effective_to)
     or (p_expiry_from is not null and p_expiry_to is not null and p_expiry_from > p_expiry_to) then
    raise exception using errcode = '22023', message = 'Agreement registry query is invalid.';
  end if;

  perform 1 from public.agencies where id = p_tenant_id for share;
  if not found then
    raise exception using errcode = '23503', message = 'Agreement registry tenant does not exist.';
  end if;

  select ws.payload #> '{workspaceData,Agreements}'
    into v_legacy
    from public.workspace_stores ws
   where ws.tenant_id = p_tenant_id and ws.store_key = 'workspace'
   for share;

  if not found or jsonb_typeof(v_legacy) is distinct from 'array' then
    return jsonb_build_object('rows', '[]'::jsonb, 'total', 0, 'projection_ready', false);
  end if;
  if jsonb_array_length(v_legacy) > 10000 then
    return jsonb_build_object('rows', '[]'::jsonb, 'total', 0, 'projection_ready', false);
  end if;

  select count(*)::integer,
         count(distinct nullif(trim(x.value ->> 'id'), ''))::integer
    into v_legacy_count, v_legacy_unique
    from jsonb_array_elements(v_legacy) x(value);

  if v_legacy_count <> v_legacy_unique
     or exists (
       select 1 from jsonb_array_elements(v_legacy) x(value)
       where jsonb_typeof(x.value) is distinct from 'object'
          or nullif(trim(x.value ->> 'id'), '') is null
     )
     or exists (
       select lower(trim(x.value ->> 'recordCode'))
         from jsonb_array_elements(v_legacy) x(value)
        where nullif(trim(x.value ->> 'recordCode'), '') is not null
        group by lower(trim(x.value ->> 'recordCode'))
       having count(*) > 1
     ) then
    return jsonb_build_object('rows', '[]'::jsonb, 'total', 0, 'projection_ready', false);
  end if;

  select count(*)::integer into v_relational_count
    from public.agreements a where a.tenant_id = p_tenant_id;

  if v_relational_count <> v_legacy_count
     or exists (
       select 1 from public.agreements a
        where a.tenant_id = p_tenant_id
          and not exists (
            select 1 from jsonb_array_elements(v_legacy) x(value)
             where nullif(trim(x.value ->> 'id'), '') = a.agreement_id
          )
     )
     or exists (
       select 1 from jsonb_array_elements(v_legacy) x(value)
        where not exists (
          select 1 from public.agreements a
           where a.tenant_id = p_tenant_id
             and a.agreement_id = nullif(trim(x.value ->> 'id'), '')
        )
     )
     or exists (
       select 1 from public.agreements a
        where a.tenant_id = p_tenant_id
          and not exists (
            select 1 from public.agreement_versions av
             where av.tenant_id = a.tenant_id
               and av.agreement_id = a.agreement_id
               and av.version_no = a.current_version
          )
     ) then
    return jsonb_build_object('rows', '[]'::jsonb, 'total', 0, 'projection_ready', false);
  end if;
  v_projection_ready := true;

  with matched as (
    select
      a.tenant_id, a.agreement_id, a.agreement_code, a.client_id, a.client_name_snapshot,
      a.agreement_name, a.agreement_type, a.status, a.currency, a.fee_model,
      a.fee_rate_basis_points, a.fixed_fee_minor, a.retainer_amount_minor,
      a.shortlist_amount_minor, a.completion_amount_minor, a.staffing_rate_minor,
      a.staffing_unit, a.payment_terms, a.replacement_days, a.notice_period,
      a.effective_date, a.expiry_date, a.annual_value_minor, a.current_version,
      a.approved_at, a.approved_by, a.created_at, a.created_by, a.updated_at, a.updated_by,
      (select count(*)::integer from public.agreement_versions av
        where av.tenant_id = a.tenant_id and av.agreement_id = a.agreement_id) as version_count,
      (select count(*)::integer from public.agreement_events ae
        where ae.tenant_id = a.tenant_id and ae.agreement_id = a.agreement_id) as event_count,
      (select max(ae.occurred_at) from public.agreement_events ae
        where ae.tenant_id = a.tenant_id and ae.agreement_id = a.agreement_id) as latest_event_at,
      (select av.document_asset_id from public.agreement_versions av
        where av.tenant_id = a.tenant_id and av.agreement_id = a.agreement_id
          and av.version_no = a.current_version) as document_asset_id
    from public.agreements a
    where a.tenant_id = p_tenant_id
      and (p_status is null or a.status = p_status)
      and (p_type is null or a.agreement_type = p_type)
      and (p_client_id is null or a.client_id = p_client_id)
      and (p_effective_from is null or a.effective_date >= p_effective_from)
      and (p_effective_to is null or a.effective_date <= p_effective_to)
      and (p_expiry_from is null or a.expiry_date >= p_expiry_from)
      and (p_expiry_to is null or a.expiry_date <= p_expiry_to)
      and (coalesce(trim(p_query), '') = '' or
        to_tsvector('simple'::regconfig, concat_ws(' ', a.agreement_id, coalesce(a.agreement_code, ''), a.client_id,
          a.agreement_name, a.agreement_type, a.status, a.fee_model, a.payment_terms, a.notice_period, a.currency, a.client_name_snapshot))
        @@ plainto_tsquery('simple'::regconfig, trim(p_query)))
  ),
  counted as (
    select count(*)::bigint as total from matched
  ),
  paged as (
    select * from matched
    order by updated_at desc, agreement_id asc
    limit p_limit offset p_offset
  )
  select
    coalesce(
      (select jsonb_agg(jsonb_build_object(
        'id', p.agreement_id,
        'recordCode', coalesce(p.agreement_code, ''),
        'clientId', p.client_id,
        'client', p.client_name_snapshot,
        'agreement', p.agreement_name,
        'type', p.agreement_type,
        'status', p.status,
        'feeModel', p.fee_model,
        'feeRate', p.fee_rate_basis_points::numeric / 100,
        'fixedFee', p.fixed_fee_minor::numeric / 100,
        'retainerAmount', p.retainer_amount_minor::numeric / 100,
        'shortlistAmount', p.shortlist_amount_minor::numeric / 100,
        'completionAmount', p.completion_amount_minor::numeric / 100,
        'staffingRate', p.staffing_rate_minor::numeric / 100,
        'staffingUnit', p.staffing_unit,
        'paymentTerms', p.payment_terms,
        'replacementDays', p.replacement_days,
        'noticePeriod', p.notice_period,
        'startDate', coalesce(p.effective_date::text, ''),
        'endDate', coalesce(p.expiry_date::text, ''),
        'value', p.annual_value_minor::numeric / 100,
        'currency', trim(p.currency),
        'currentVersion', p.current_version,
        'approvedAt', p.approved_at,
        'approvedById', p.approved_by,
        'createdAt', p.created_at,
        'createdBy', p.created_by,
        'updatedAt', p.updated_at,
        'updatedBy', p.updated_by,
        'versionCount', p.version_count,
        'eventCount', p.event_count,
        'latestEventAt', p.latest_event_at,
        'documentAssetId', p.document_asset_id
      ) order by p.updated_at desc, p.agreement_id asc)
      from paged p), '[]'::jsonb),
    counted.total
    into v_rows, v_total
    from counted;

  return jsonb_build_object(
    'rows', coalesce(v_rows, '[]'::jsonb),
    'total', coalesce(v_total, 0),
    'projection_ready', v_projection_ready
  );
end;
$$;

revoke all on function public.recruitos_list_agreement_registry(uuid,text,text,text,text,date,date,date,date,integer,integer) from public, anon, authenticated;
grant execute on function public.recruitos_list_agreement_registry(uuid,text,text,text,text,date,date,date,date,integer,integer) to service_role;
comment on function public.recruitos_list_agreement_registry(uuid,text,text,text,text,date,date,date,date,integer,integer)
  is 'Returns bounded tenant-scoped agreement pages only after exact legacy/relational identity reconciliation.';
