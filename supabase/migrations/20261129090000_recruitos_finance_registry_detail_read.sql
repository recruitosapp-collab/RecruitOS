-- Bounded exact-ID invoice/collection detail reads over the current workspace compatibility source.
-- This is deliberately not a normalized invoice or collection persistence migration.
do $preflight$
begin
  if to_regclass('public.agencies') is null or to_regclass('public.workspace_stores') is null then
    raise exception 'RecruitOS finance detail prerequisites are missing';
  end if;
end;
$preflight$;

create or replace function public.recruitos_get_finance_workspace_record(
  p_tenant_id uuid, p_view text, p_record_id text
) returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_rows jsonb; v_row jsonb; v_record jsonb;
  v_total integer; v_unique integer; v_invoice_total integer; v_invoice_unique integer;
  v_invoice_number text;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception using errcode = '42501', message = 'Service role is required for finance detail reads.';
  end if;
  if p_tenant_id is null or p_view is null or p_view not in ('invoices','collections')
    or p_record_id is null or char_length(p_record_id) not between 1 and 128
    or p_record_id <> btrim(p_record_id) or p_record_id ~ '[[:cntrl:]]'
    or position('/' in p_record_id)>0 or position(chr(92) in p_record_id)>0 then
    raise exception using errcode = '22023', message = 'Finance detail query is invalid.';
  end if;
  perform 1 from public.agencies where id=p_tenant_id for share;
  if not found then raise exception using errcode = '23503', message = 'Finance detail tenant does not exist.'; end if;
  if p_view='invoices' then
    select ws.payload #> '{workspaceData,Invoices}' into v_rows
      from public.workspace_stores ws where ws.tenant_id=p_tenant_id and ws.store_key='workspace' for share;
  else
    select ws.payload #> '{workspaceData,Collections}' into v_rows
      from public.workspace_stores ws where ws.tenant_id=p_tenant_id and ws.store_key='workspace' for share;
  end if;
  if not found or jsonb_typeof(v_rows) is distinct from 'array' then
    return jsonb_build_object('projection_ready',false,'record',null);
  end if;
  if jsonb_array_length(v_rows)>10000 then
    return jsonb_build_object('projection_ready',false,'record',null);
  end if;
  select count(*)::integer,count(distinct nullif(btrim(item.value->>'id'),''))::integer
    into v_total,v_unique from jsonb_array_elements(v_rows) as item(value);
  if v_total<>v_unique or exists (
    select 1 from jsonb_array_elements(v_rows) as item(value)
    where jsonb_typeof(item.value) is distinct from 'object' or nullif(btrim(item.value->>'id'),'') is null
  ) then return jsonb_build_object('projection_ready',false,'record',null); end if;
  if p_view='invoices' then
    select count(*)::integer,
      count(distinct lower(btrim(coalesce(nullif(item.value->>'invoice',''),nullif(item.value->>'invoiceNumber','')))))::integer
      into v_invoice_total,v_invoice_unique from jsonb_array_elements(v_rows) as item(value);
    if v_invoice_total<>v_invoice_unique or exists (
      select 1 from jsonb_array_elements(v_rows) as item(value)
      where nullif(btrim(coalesce(nullif(item.value->>'invoice',''),nullif(item.value->>'invoiceNumber',''))),'') is null
    ) then return jsonb_build_object('projection_ready',false,'record',null); end if;
  end if;
  select item.value into v_row from jsonb_array_elements(v_rows) as item(value)
   where item.value->>'id'=p_record_id limit 1;
  if not found then return jsonb_build_object('projection_ready',true,'record',null); end if;
  if p_view='invoices' then
    if (v_row ? 'lineItems' and v_row->'lineItems'<>'null'::jsonb and jsonb_typeof(v_row->'lineItems') is distinct from 'array')
      or (v_row ? 'adjustments' and v_row->'adjustments'<>'null'::jsonb and jsonb_typeof(v_row->'adjustments') is distinct from 'array') then
      return jsonb_build_object('projection_ready',false,'record',null);
    end if;
    v_invoice_number:=coalesce(nullif(v_row->>'invoice',''),nullif(v_row->>'invoiceNumber',''));
    v_record:=jsonb_strip_nulls(jsonb_build_object(
      'id',v_row->>'id','invoice',v_invoice_number,
      'clientId',nullif(v_row->>'clientId',''),'agreementId',nullif(v_row->>'agreementId',''),
      'issued',coalesce(nullif(v_row->>'issued',''),nullif(v_row->>'issueDate','')),
      'dueDate',nullif(v_row->>'dueDate',''),'currency',coalesce(nullif(v_row->>'currency',''),'INR'),
      'subtotal',coalesce(v_row->'subtotal',v_row->'amount'),'tax',coalesce(v_row->'tax','0'::jsonb),
      'tds',coalesce(v_row->'tds','0'::jsonb),'total',coalesce(v_row->'total',v_row->'amount'),
      'balance',coalesce(v_row->'balance',v_row->'total',v_row->'amount'),
      'status',nullif(v_row->>'status',''),
      'lineItemCount',case when jsonb_typeof(v_row->'lineItems')='array' then jsonb_array_length(v_row->'lineItems') else 0 end,
      'adjustmentCount',case when jsonb_typeof(v_row->'adjustments')='array' then jsonb_array_length(v_row->'adjustments') else 0 end,
      'createdAt',nullif(v_row->>'createdAt',''),'updatedAt',nullif(v_row->>'updatedAt','')
    ));
  else
    v_record:=jsonb_strip_nulls(jsonb_build_object(
      'id',v_row->>'id','invoiceId',nullif(v_row->>'invoiceId',''),'clientId',nullif(v_row->>'clientId',''),
      'paymentReference',coalesce(nullif(v_row->>'paymentReference',''),nullif(v_row->>'reference','')),
      'received',coalesce(v_row->'received',v_row->'amount'),'currency',coalesce(nullif(v_row->>'currency',''),'INR'),
      'paymentMethod',coalesce(nullif(v_row->>'paymentMethod',''),nullif(v_row->>'method','')),
      'status',nullif(v_row->>'status',''),'receivedAt',nullif(v_row->>'receivedAt',''),
      'followUpOwnerId',coalesce(nullif(v_row->>'followUpOwnerId',''),nullif(v_row->>'ownerId','')),
      'followUpDate',coalesce(nullif(v_row->>'followUpDate',''),nullif(v_row->>'nextFollowUpAt','')),
      'createdAt',nullif(v_row->>'createdAt',''),'updatedAt',nullif(v_row->>'updatedAt','')
    ));
  end if;
  return jsonb_build_object('projection_ready',true,'record',v_record);
end;
$function$;

revoke all on function public.recruitos_get_finance_workspace_record(uuid,text,text) from public,anon,authenticated,service_role;
grant execute on function public.recruitos_get_finance_workspace_record(uuid,text,text) to service_role;
comment on function public.recruitos_get_finance_workspace_record(uuid,text,text)
  is 'Returns one allowlisted tenant-scoped invoice or collection detail from the workspace JSONB compatibility source; not normalized finance-table persistence.';
