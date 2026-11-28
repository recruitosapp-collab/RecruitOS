-- Tenant-scoped indexed invoice and collections reads over the existing workspace compatibility source.
-- This is a read-side increment only: it does not create or backfill normalized financial tables.
create index if not exists workspace_stores_finance_search_gin_idx
  on public.workspace_stores using gin (
    jsonb_to_tsvector(
      'simple'::regconfig,
      coalesce(payload #> '{workspaceData,Invoices}', '[]'::jsonb)
        || coalesce(payload #> '{workspaceData,Collections}', '[]'::jsonb),
      '["string"]'::jsonb
    )
  )
  where store_key = 'workspace';

create or replace function public.recruitos_list_finance_workspace_registry(
  p_tenant_id uuid,
  p_view text,
  p_query text,
  p_status text,
  p_client_id text,
  p_invoice_id text,
  p_agreement_id text,
  p_candidate_id text,
  p_owner_id text,
  p_owner text,
  p_date_from date,
  p_date_to date,
  p_follow_up_from date,
  p_follow_up_to date,
  p_limit integer,
  p_offset integer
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
  v_total bigint;
  v_rows jsonb;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'RecruitOS finance registry RPC is service-role only' using errcode = '42501';
  end if;

  if p_tenant_id is null
    or p_view is null or p_view not in ('invoices', 'collections')
    or coalesce(char_length(btrim(p_query)), 0) > 120
    or coalesce(char_length(p_client_id), 0) > 128
    or coalesce(char_length(p_invoice_id), 0) > 128
    or coalesce(char_length(p_agreement_id), 0) > 128
    or coalesce(char_length(p_candidate_id), 0) > 128
    or coalesce(char_length(p_owner_id), 0) > 128
    or coalesce(char_length(p_owner), 0) > 128
    or (p_date_from is not null and p_date_to is not null and p_date_from > p_date_to)
    or (p_follow_up_from is not null and p_follow_up_to is not null and p_follow_up_from > p_follow_up_to)
    or (p_view = 'invoices' and p_status is not null and p_status not in ('Draft','Pending Approval','Approved','Sent','Partially Paid','Overdue','Paid','Credited'))
    or (p_view = 'collections' and p_status is not null and p_status not in ('Pending','Partial','Collected','Overdue'))
    or (p_view = 'invoices' and (p_owner_id is not null or p_owner is not null or p_follow_up_from is not null or p_follow_up_to is not null))
    or (p_view = 'collections' and (p_agreement_id is not null or p_candidate_id is not null))
    or p_limit is null or p_limit < 1 or p_limit > 50
    or p_offset is null or p_offset < 0 or p_offset > 500000 then
    raise exception 'Invalid finance registry query' using errcode = '22023';
  end if;

  perform 1 from public.agencies where id = p_tenant_id for share;
  if not found then
    raise exception 'Workspace not found' using errcode = 'P0002';
  end if;

  select payload into v_payload
  from public.workspace_stores
  where tenant_id = p_tenant_id and store_key = 'workspace'
  for share;

  if not found then
    return jsonb_build_object('projection_ready', false, 'rows', '[]'::jsonb, 'total', 0);
  end if;

  v_records := case when p_view = 'invoices'
    then v_payload #> '{workspaceData,Invoices}'
    else v_payload #> '{workspaceData,Collections}'
  end;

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
  ) then
    return jsonb_build_object('projection_ready', false, 'rows', '[]'::jsonb, 'total', 0);
  end if;

  if p_view = 'invoices' and exists (
    select 1 from jsonb_array_elements(v_records) as entry(value)
    where coalesce(btrim(value->>'invoice'), '') = ''
  ) then
    return jsonb_build_object('projection_ready', false, 'rows', '[]'::jsonb, 'total', 0);
  end if;

  if p_view = 'invoices' then
    select count(distinct lower(btrim(value->>'invoice'))) into v_distinct_count
    from jsonb_array_elements(v_records) as entry(value);
    if v_distinct_count <> v_expected_count then
      return jsonb_build_object('projection_ready', false, 'rows', '[]'::jsonb, 'total', 0);
    end if;
  end if;

  -- Use the tenant-scoped GIN index to reject workspaces that cannot contain the search terms.
  if coalesce(btrim(p_query), '') <> '' and not exists (
    select 1
    from public.workspace_stores indexed
    where indexed.tenant_id = p_tenant_id
      and indexed.store_key = 'workspace'
      and jsonb_to_tsvector(
        'simple'::regconfig,
        coalesce(indexed.payload #> '{workspaceData,Invoices}', '[]'::jsonb)
          || coalesce(indexed.payload #> '{workspaceData,Collections}', '[]'::jsonb),
        '["string"]'::jsonb
      ) @@ plainto_tsquery('simple'::regconfig, btrim(p_query))
  ) then
    return jsonb_build_object('projection_ready', true, 'rows', '[]'::jsonb, 'total', 0);
  end if;

  with filtered as materialized (
    select entry.value
    from jsonb_array_elements(v_records) as entry(value)
    where (p_status is null or value->>'status' = p_status)
      and (p_client_id is null or value->>'clientId' = p_client_id)
      and (
        p_invoice_id is null
        or (p_view = 'invoices' and (value->>'id' = p_invoice_id or value->>'invoice' = p_invoice_id))
        or (p_view = 'collections' and (value->>'invoiceId' = p_invoice_id or value->>'invoice' = p_invoice_id))
      )
      and (p_view <> 'invoices' or p_agreement_id is null or value->>'agreementId' = p_agreement_id)
      and (
        p_view <> 'invoices' or p_candidate_id is null
        or value->>'candidateId' = p_candidate_id
        or coalesce(value->'candidateIds', '[]'::jsonb) ? p_candidate_id
        or exists (
          select 1
          from jsonb_array_elements(
            case when jsonb_typeof(value->'lineItems') = 'array' then value->'lineItems' else '[]'::jsonb end
          ) as line(item)
          where line.item->>'candidateId' = p_candidate_id
        )
      )
      and (p_view <> 'collections' or p_owner_id is null or value->>'followUpOwnerId' = p_owner_id or value->>'ownerId' = p_owner_id)
      and (p_view <> 'collections' or p_owner is null or lower(btrim(value->>'followUpOwner')) = lower(btrim(p_owner)))
      and (
        p_date_from is null
        or left(case when p_view = 'invoices'
          then coalesce(nullif(value->>'issued',''), nullif(value->>'createdAt',''))
          else coalesce(nullif(value->>'dueDate',''), nullif(value->>'receivedAt',''))
        end, 10) >= p_date_from::text
      )
      and (
        p_date_to is null
        or left(case when p_view = 'invoices'
          then coalesce(nullif(value->>'issued',''), nullif(value->>'createdAt',''))
          else coalesce(nullif(value->>'dueDate',''), nullif(value->>'receivedAt',''))
        end, 10) <= p_date_to::text
      )
      and (p_view <> 'collections' or p_follow_up_from is null or left(nullif(value->>'followUpDate',''), 10) >= p_follow_up_from::text)
      and (p_view <> 'collections' or p_follow_up_to is null or left(nullif(value->>'followUpDate',''), 10) <= p_follow_up_to::text)
      and (
        coalesce(btrim(p_query), '') = ''
        or to_tsvector('simple'::regconfig, concat_ws(' ',
          value->>'id', value->>'invoice', value->>'invoiceId', value->>'client', value->>'clientId',
          value->>'candidate', value->>'candidateId', value->>'agreementId', value->>'status',
          value->>'paymentReference', value->>'paymentMethod', value->>'followUpOwner',
          value->>'followUpOwnerId', value->>'followUpNote', value->>'issued', value->>'dueDate',
          value->>'followUpDate', value->>'role', coalesce(value->'candidateIds', '[]'::jsonb)::text,
          coalesce(value->'lineItems', '[]'::jsonb)::text
        )) @@ plainto_tsquery('simple'::regconfig, btrim(p_query))
      )
  ),
  page as (
    select value,
      row_number() over (
        order by
          case when p_view = 'invoices' then coalesce(nullif(value->>'issued',''), nullif(value->>'createdAt','')) end desc nulls last,
          case when p_view = 'collections' then nullif(value->>'followUpDate','') end asc nulls last,
          case when p_view = 'collections' then nullif(value->>'dueDate','') end asc nulls last,
          coalesce(value->>'updatedAt','') desc,
          value->>'id' asc
      ) as ordinal
    from filtered
    order by
      case when p_view = 'invoices' then coalesce(nullif(value->>'issued',''), nullif(value->>'createdAt','')) end desc nulls last,
      case when p_view = 'collections' then nullif(value->>'followUpDate','') end asc nulls last,
      case when p_view = 'collections' then nullif(value->>'dueDate','') end asc nulls last,
      coalesce(value->>'updatedAt','') desc,
      value->>'id' asc
    limit p_limit offset p_offset
  )
  select (select count(*) from filtered),
    coalesce((select jsonb_agg(value order by ordinal) from page), '[]'::jsonb)
    into v_total, v_rows;

  return jsonb_build_object('projection_ready', true, 'rows', v_rows, 'total', v_total);
end;
$$;

revoke all on function public.recruitos_list_finance_workspace_registry(uuid,text,text,text,text,text,text,text,text,text,date,date,date,date,integer,integer) from public, anon, authenticated;
grant execute on function public.recruitos_list_finance_workspace_registry(uuid,text,text,text,text,text,text,text,text,text,date,date,date,date,integer,integer) to service_role;
comment on function public.recruitos_list_finance_workspace_registry(uuid,text,text,text,text,text,text,text,text,text,date,date,date,date,integer,integer)
  is 'Tenant-scoped indexed invoice and collections register read over the workspace compatibility source with bounded filters and stable pagination.';
