-- Read-only, count-only finance normalization preflight. Run before the migration in disposable staging.
with workspace_rows as (
  select tenant_id,payload,
    jsonb_typeof(payload #> '{workspaceData,Invoices}')='array' as invoices_valid,
    jsonb_typeof(payload #> '{workspaceData,Collections}')='array' as collections_valid
  from public.workspace_stores where store_key='workspace'
),
invoice_rows as (
  select w.tenant_id,item.value
  from workspace_rows w
  cross join lateral jsonb_array_elements(case when w.invoices_valid then w.payload #> '{workspaceData,Invoices}' else '[]'::jsonb end) item(value)
),
collection_rows as (
  select w.tenant_id,item.value
  from workspace_rows w
  cross join lateral jsonb_array_elements(case when w.collections_valid then w.payload #> '{workspaceData,Collections}' else '[]'::jsonb end) item(value)
),
invoice_values as (
  select tenant_id,value,
    nullif(btrim(value->>'id'),'') invoice_id,
    nullif(btrim(coalesce(nullif(value->>'invoice',''),nullif(value->>'invoiceNumber',''))),'') invoice_number,
    nullif(btrim(coalesce(nullif(value->>'client',''),nullif(value->>'clientName',''))),'') client_name,
    upper(nullif(btrim(value->>'currency'),'')) currency,
    nullif(value->>'status','') status,
    coalesce(nullif(value->>'amount',''),nullif(value->>'total','')) amount_text,
    nullif(value->>'subtotal','') subtotal_text,
    coalesce(nullif(value->>'gstAmount',''),nullif(value->>'tax','')) tax_text,
    coalesce(nullif(value->>'tdsAmount',''),nullif(value->>'tds','')) tds_text
  from invoice_rows
),
line_rows as (
  select i.tenant_id,i.value->>'id' invoice_id,l.value
  from invoice_rows i
  cross join lateral jsonb_array_elements(case when jsonb_typeof(i.value->'lineItems')='array' then i.value->'lineItems' else '[]'::jsonb end) l(value)
),
adjustment_rows as (
  select i.tenant_id,i.value->>'id' invoice_id,n.value
  from invoice_rows i
  cross join lateral jsonb_array_elements(case when jsonb_typeof(i.value->'adjustments')='array' then i.value->'adjustments' else '[]'::jsonb end) n(value)
),
duplicate_invoice_ids as (
  select tenant_id,invoice_id from invoice_values where invoice_id is not null
  group by tenant_id,invoice_id having count(*)>1
),
duplicate_invoice_numbers as (
  select tenant_id,lower(invoice_number) invoice_number from invoice_values where invoice_number is not null
  group by tenant_id,lower(invoice_number) having count(*)>1
),
duplicate_adjustment_ids as (
  select tenant_id,invoice_id,value->>'id' adjustment_id from adjustment_rows
  where nullif(value->>'id','') is not null
  group by tenant_id,invoice_id,value->>'id' having count(*)>1
),
duplicate_adjustment_numbers as (
  select tenant_id,lower(value->>'number') adjustment_number from adjustment_rows
  where nullif(value->>'number','') is not null
  group by tenant_id,lower(value->>'number') having count(*)>1
),
payment_counts as (
  select tenant_id,count(*) payment_count from public.payments group by tenant_id
),
collection_counts as (
  select tenant_id,count(*) collection_count from collection_rows group by tenant_id
),
allocation_totals as (
  select tenant_id,payment_id,sum(amount_minor)::numeric allocated_minor,count(*) allocation_count
  from public.payment_allocations group by tenant_id,payment_id
),
active_invoice_allocations as (
  select a.tenant_id,a.invoice_id,sum(a.amount_minor)::numeric allocated_minor
  from public.payment_allocations a
  join public.payments p on p.tenant_id=a.tenant_id and p.payment_id=a.payment_id and p.status='Recorded'
  group by a.tenant_id,a.invoice_id
),
issued_adjustments as (
  select tenant_id,invoice_id,
    sum(case when value->>'kind'='Debit' then (value->>'amount')::numeric else -(value->>'amount')::numeric end) adjustment_amount
  from adjustment_rows
  where value->>'status'='Issued'
    and value->>'amount' ~ '^(0|[1-9][0-9]*)(\.[0-9]{1,2})?$'
  group by tenant_id,invoice_id
),
issues as (
  select 'blocker'::text severity,'workspace_invoice_register_invalid'::text code
  from workspace_rows where invoices_valid is not true
  union all
  select 'blocker','workspace_collection_register_invalid' from workspace_rows where collections_valid is not true
  union all
  select 'blocker','invoice_id_missing_or_invalid' from invoice_values where invoice_id is null or char_length(invoice_id)>120
  union all
  select 'blocker','invoice_id_duplicate' from duplicate_invoice_ids
  union all
  select 'blocker','invoice_number_missing_or_invalid' from invoice_values where invoice_number is null or char_length(invoice_number)>120
  union all
  select 'blocker','invoice_number_duplicate' from duplicate_invoice_numbers
  union all
  select 'blocker','invoice_client_snapshot_missing' from invoice_values where client_name is null or char_length(client_name)>200
  union all
  select 'blocker','invoice_currency_invalid' from invoice_values where currency is null or currency !~ '^[A-Z]{3}$'
  union all
  select 'blocker','invoice_status_invalid' from invoice_values where status is null or status not in ('Draft','Pending Approval','Approved','Sent','Partially Paid','Overdue','Paid','Credited')
  union all
  select 'blocker','invoice_amount_invalid' from invoice_values
    where amount_text is null or amount_text !~ '^(0|[1-9][0-9]*)(\.[0-9]{1,2})?$' or length(amount_text)>20
  union all
  select 'blocker','issued_invoice_tax_snapshot_incomplete' from invoice_values
    where status in ('Sent','Partially Paid','Paid','Overdue','Credited')
      and (subtotal_text is null or tax_text is null or tds_text is null)
  union all
  select 'blocker','invoice_tax_amount_invalid' from invoice_values
    where (subtotal_text is not null and subtotal_text !~ '^(0|[1-9][0-9]*)(\.[0-9]{1,2})?  union all
  select 'blocker','invoice_line_items_invalid' from invoice_rows
    where value ? 'lineItems' and (jsonb_typeof(value->'lineItems') is distinct from 'array'
      or jsonb_array_length(case when jsonb_typeof(value->'lineItems')='array' then value->'lineItems' else '[]'::jsonb end)>500)
  union all
  select 'blocker','invoice_adjustments_invalid' from invoice_rows
    where value ? 'adjustments' and (jsonb_typeof(value->'adjustments') is distinct from 'array'
      or jsonb_array_length(case when jsonb_typeof(value->'adjustments')='array' then value->'adjustments' else '[]'::jsonb end)>200)
  union all
  select 'blocker','invoice_line_item_invalid' from line_rows
    where jsonb_typeof(value) is distinct from 'object'
      or nullif(btrim(value->>'candidateId'),'') is null
      or coalesce(value->>'amount','') !~ '^(0|[1-9][0-9]*)(\.[0-9]{1,2})?$'
  union all
  select 'blocker','invoice_line_candidate_duplicate' from line_rows
    group by tenant_id,invoice_id,value->>'candidateId' having count(*)>1
  union all
  select 'blocker','invoice_adjustment_invalid' from adjustment_rows
    where jsonb_typeof(value) is distinct from 'object'
      or nullif(btrim(value->>'id'),'') is null
      or value->>'kind' is null or value->>'kind' not in ('Credit','Debit')
      or value->>'status' is null or value->>'status' not in ('Draft','Pending Approval','Approved','Issued')
      or nullif(btrim(value->>'reason'),'') is null
      or coalesce(value->>'amount','') !~ '^(0|[1-9][0-9]*)(\.[0-9]{1,2})?$'
  union all
  select 'blocker','invoice_adjustment_id_duplicate' from duplicate_adjustment_ids
  union all
  select 'blocker','invoice_adjustment_number_duplicate' from duplicate_adjustment_numbers
  union all
  select 'blocker','issued_adjustments_exceed_invoice_total' from invoice_values i
    join issued_adjustments a on a.tenant_id=i.tenant_id and a.invoice_id=i.invoice_id
    where a.adjustment_amount > (case when i.amount_text ~ '^(0|[1-9][0-9]*)(\.[0-9]{1,2})?$' then i.amount_text::numeric else 0 end)
  union all
  select 'blocker','collection_payment_count_mismatch' from payment_counts p
    full join collection_counts c using (tenant_id)
    where coalesce(p.payment_count,0)<>coalesce(c.collection_count,0)
  union all
  select 'blocker','collection_payment_missing' from collection_rows c
    where not exists(select 1 from public.payments p where p.tenant_id=c.tenant_id and p.payment_id=c.value->>'id')
  union all
  select 'blocker','payment_allocation_invoice_missing' from public.payment_allocations a
    where not exists(select 1 from invoice_values i where i.tenant_id=a.tenant_id and i.invoice_id=a.invoice_id)
  union all
  select 'blocker','payment_allocation_invoice_number_mismatch' from public.payment_allocations a
    join invoice_values i on i.tenant_id=a.tenant_id and i.invoice_id=a.invoice_id
    where a.invoice_number_snapshot<>i.invoice_number
  union all
  select 'blocker','payment_allocation_total_mismatch' from public.payments p
    left join allocation_totals a on a.tenant_id=p.tenant_id and a.payment_id=p.payment_id
    where coalesce(a.allocated_minor,0)<>p.amount_minor or coalesce(a.allocation_count,0)=0
  union all
  select 'blocker','active_payment_allocations_exceed_adjusted_invoice' from invoice_values i
    join active_invoice_allocations a on a.tenant_id=i.tenant_id and a.invoice_id=i.invoice_id
    left join issued_adjustments n on n.tenant_id=i.tenant_id and n.invoice_id=i.invoice_id
    where a.allocated_minor > greatest(0,round(((case when i.amount_text ~ '^(0|[1-9][0-9]*)(\.[0-9]{1,2})?$' then i.amount_text::numeric else 0 end)
      +coalesce(n.adjustment_amount,0))*100))
)
select severity,code,count(*) affected_records
from issues group by severity,code
order by case severity when 'blocker' then 1 else 2 end,code;
)
      or (tax_text is not null and tax_text !~ '^(0|[1-9][0-9]*)(\.[0-9]{1,2})?  union all
  select 'blocker','invoice_line_items_invalid' from invoice_rows
    where value ? 'lineItems' and (jsonb_typeof(value->'lineItems') is distinct from 'array'
      or jsonb_array_length(case when jsonb_typeof(value->'lineItems')='array' then value->'lineItems' else '[]'::jsonb end)>500)
  union all
  select 'blocker','invoice_adjustments_invalid' from invoice_rows
    where value ? 'adjustments' and (jsonb_typeof(value->'adjustments') is distinct from 'array'
      or jsonb_array_length(case when jsonb_typeof(value->'adjustments')='array' then value->'adjustments' else '[]'::jsonb end)>200)
  union all
  select 'blocker','invoice_line_item_invalid' from line_rows
    where jsonb_typeof(value) is distinct from 'object'
      or nullif(btrim(value->>'candidateId'),'') is null
      or coalesce(value->>'amount','') !~ '^(0|[1-9][0-9]*)(\.[0-9]{1,2})?$'
  union all
  select 'blocker','invoice_line_candidate_duplicate' from line_rows
    group by tenant_id,invoice_id,value->>'candidateId' having count(*)>1
  union all
  select 'blocker','invoice_adjustment_invalid' from adjustment_rows
    where jsonb_typeof(value) is distinct from 'object'
      or nullif(btrim(value->>'id'),'') is null
      or value->>'kind' is null or value->>'kind' not in ('Credit','Debit')
      or value->>'status' is null or value->>'status' not in ('Draft','Pending Approval','Approved','Issued')
      or nullif(btrim(value->>'reason'),'') is null
      or coalesce(value->>'amount','') !~ '^(0|[1-9][0-9]*)(\.[0-9]{1,2})?$'
  union all
  select 'blocker','invoice_adjustment_id_duplicate' from duplicate_adjustment_ids
  union all
  select 'blocker','invoice_adjustment_number_duplicate' from duplicate_adjustment_numbers
  union all
  select 'blocker','issued_adjustments_exceed_invoice_total' from invoice_values i
    join issued_adjustments a on a.tenant_id=i.tenant_id and a.invoice_id=i.invoice_id
    where a.adjustment_amount > (case when i.amount_text ~ '^(0|[1-9][0-9]*)(\.[0-9]{1,2})?$' then i.amount_text::numeric else 0 end)
  union all
  select 'blocker','collection_payment_count_mismatch' from payment_counts p
    full join collection_counts c using (tenant_id)
    where coalesce(p.payment_count,0)<>coalesce(c.collection_count,0)
  union all
  select 'blocker','collection_payment_missing' from collection_rows c
    where not exists(select 1 from public.payments p where p.tenant_id=c.tenant_id and p.payment_id=c.value->>'id')
  union all
  select 'blocker','payment_allocation_invoice_missing' from public.payment_allocations a
    where not exists(select 1 from invoice_values i where i.tenant_id=a.tenant_id and i.invoice_id=a.invoice_id)
  union all
  select 'blocker','payment_allocation_invoice_number_mismatch' from public.payment_allocations a
    join invoice_values i on i.tenant_id=a.tenant_id and i.invoice_id=a.invoice_id
    where a.invoice_number_snapshot<>i.invoice_number
  union all
  select 'blocker','payment_allocation_total_mismatch' from public.payments p
    left join allocation_totals a on a.tenant_id=p.tenant_id and a.payment_id=p.payment_id
    where coalesce(a.allocated_minor,0)<>p.amount_minor or coalesce(a.allocation_count,0)=0
  union all
  select 'blocker','active_payment_allocations_exceed_adjusted_invoice' from invoice_values i
    join active_invoice_allocations a on a.tenant_id=i.tenant_id and a.invoice_id=i.invoice_id
    left join issued_adjustments n on n.tenant_id=i.tenant_id and n.invoice_id=i.invoice_id
    where a.allocated_minor > greatest(0,round(((case when i.amount_text ~ '^(0|[1-9][0-9]*)(\.[0-9]{1,2})?$' then i.amount_text::numeric else 0 end)
      +coalesce(n.adjustment_amount,0))*100))
)
select severity,code,count(*) affected_records
from issues group by severity,code
order by case severity when 'blocker' then 1 else 2 end,code;
)
      or (tds_text is not null and tds_text !~ '^(0|[1-9][0-9]*)(\.[0-9]{1,2})?  union all
  select 'blocker','invoice_line_items_invalid' from invoice_rows
    where value ? 'lineItems' and (jsonb_typeof(value->'lineItems') is distinct from 'array'
      or jsonb_array_length(case when jsonb_typeof(value->'lineItems')='array' then value->'lineItems' else '[]'::jsonb end)>500)
  union all
  select 'blocker','invoice_adjustments_invalid' from invoice_rows
    where value ? 'adjustments' and (jsonb_typeof(value->'adjustments') is distinct from 'array'
      or jsonb_array_length(case when jsonb_typeof(value->'adjustments')='array' then value->'adjustments' else '[]'::jsonb end)>200)
  union all
  select 'blocker','invoice_line_item_invalid' from line_rows
    where jsonb_typeof(value) is distinct from 'object'
      or nullif(btrim(value->>'candidateId'),'') is null
      or coalesce(value->>'amount','') !~ '^(0|[1-9][0-9]*)(\.[0-9]{1,2})?$'
  union all
  select 'blocker','invoice_line_candidate_duplicate' from line_rows
    group by tenant_id,invoice_id,value->>'candidateId' having count(*)>1
  union all
  select 'blocker','invoice_adjustment_invalid' from adjustment_rows
    where jsonb_typeof(value) is distinct from 'object'
      or nullif(btrim(value->>'id'),'') is null
      or value->>'kind' is null or value->>'kind' not in ('Credit','Debit')
      or value->>'status' is null or value->>'status' not in ('Draft','Pending Approval','Approved','Issued')
      or nullif(btrim(value->>'reason'),'') is null
      or coalesce(value->>'amount','') !~ '^(0|[1-9][0-9]*)(\.[0-9]{1,2})?$'
  union all
  select 'blocker','invoice_adjustment_id_duplicate' from duplicate_adjustment_ids
  union all
  select 'blocker','invoice_adjustment_number_duplicate' from duplicate_adjustment_numbers
  union all
  select 'blocker','issued_adjustments_exceed_invoice_total' from invoice_values i
    join issued_adjustments a on a.tenant_id=i.tenant_id and a.invoice_id=i.invoice_id
    where a.adjustment_amount > (case when i.amount_text ~ '^(0|[1-9][0-9]*)(\.[0-9]{1,2})?$' then i.amount_text::numeric else 0 end)
  union all
  select 'blocker','collection_payment_count_mismatch' from payment_counts p
    full join collection_counts c using (tenant_id)
    where coalesce(p.payment_count,0)<>coalesce(c.collection_count,0)
  union all
  select 'blocker','collection_payment_missing' from collection_rows c
    where not exists(select 1 from public.payments p where p.tenant_id=c.tenant_id and p.payment_id=c.value->>'id')
  union all
  select 'blocker','payment_allocation_invoice_missing' from public.payment_allocations a
    where not exists(select 1 from invoice_values i where i.tenant_id=a.tenant_id and i.invoice_id=a.invoice_id)
  union all
  select 'blocker','payment_allocation_invoice_number_mismatch' from public.payment_allocations a
    join invoice_values i on i.tenant_id=a.tenant_id and i.invoice_id=a.invoice_id
    where a.invoice_number_snapshot<>i.invoice_number
  union all
  select 'blocker','payment_allocation_total_mismatch' from public.payments p
    left join allocation_totals a on a.tenant_id=p.tenant_id and a.payment_id=p.payment_id
    where coalesce(a.allocated_minor,0)<>p.amount_minor or coalesce(a.allocation_count,0)=0
  union all
  select 'blocker','active_payment_allocations_exceed_adjusted_invoice' from invoice_values i
    join active_invoice_allocations a on a.tenant_id=i.tenant_id and a.invoice_id=i.invoice_id
    left join issued_adjustments n on n.tenant_id=i.tenant_id and n.invoice_id=i.invoice_id
    where a.allocated_minor > greatest(0,round(((case when i.amount_text ~ '^(0|[1-9][0-9]*)(\.[0-9]{1,2})?$' then i.amount_text::numeric else 0 end)
      +coalesce(n.adjustment_amount,0))*100))
)
select severity,code,count(*) affected_records
from issues group by severity,code
order by case severity when 'blocker' then 1 else 2 end,code;
)
  union all
  select 'blocker','invoice_tax_total_mismatch' from invoice_values
    where subtotal_text ~ '^(0|[1-9][0-9]*)(\.[0-9]{1,2})?  union all
  select 'blocker','invoice_line_items_invalid' from invoice_rows
    where value ? 'lineItems' and (jsonb_typeof(value->'lineItems') is distinct from 'array'
      or jsonb_array_length(case when jsonb_typeof(value->'lineItems')='array' then value->'lineItems' else '[]'::jsonb end)>500)
  union all
  select 'blocker','invoice_adjustments_invalid' from invoice_rows
    where value ? 'adjustments' and (jsonb_typeof(value->'adjustments') is distinct from 'array'
      or jsonb_array_length(case when jsonb_typeof(value->'adjustments')='array' then value->'adjustments' else '[]'::jsonb end)>200)
  union all
  select 'blocker','invoice_line_item_invalid' from line_rows
    where jsonb_typeof(value) is distinct from 'object'
      or nullif(btrim(value->>'candidateId'),'') is null
      or coalesce(value->>'amount','') !~ '^(0|[1-9][0-9]*)(\.[0-9]{1,2})?$'
  union all
  select 'blocker','invoice_line_candidate_duplicate' from line_rows
    group by tenant_id,invoice_id,value->>'candidateId' having count(*)>1
  union all
  select 'blocker','invoice_adjustment_invalid' from adjustment_rows
    where jsonb_typeof(value) is distinct from 'object'
      or nullif(btrim(value->>'id'),'') is null
      or value->>'kind' is null or value->>'kind' not in ('Credit','Debit')
      or value->>'status' is null or value->>'status' not in ('Draft','Pending Approval','Approved','Issued')
      or nullif(btrim(value->>'reason'),'') is null
      or coalesce(value->>'amount','') !~ '^(0|[1-9][0-9]*)(\.[0-9]{1,2})?$'
  union all
  select 'blocker','invoice_adjustment_id_duplicate' from duplicate_adjustment_ids
  union all
  select 'blocker','invoice_adjustment_number_duplicate' from duplicate_adjustment_numbers
  union all
  select 'blocker','issued_adjustments_exceed_invoice_total' from invoice_values i
    join issued_adjustments a on a.tenant_id=i.tenant_id and a.invoice_id=i.invoice_id
    where a.adjustment_amount > (case when i.amount_text ~ '^(0|[1-9][0-9]*)(\.[0-9]{1,2})?$' then i.amount_text::numeric else 0 end)
  union all
  select 'blocker','collection_payment_count_mismatch' from payment_counts p
    full join collection_counts c using (tenant_id)
    where coalesce(p.payment_count,0)<>coalesce(c.collection_count,0)
  union all
  select 'blocker','collection_payment_missing' from collection_rows c
    where not exists(select 1 from public.payments p where p.tenant_id=c.tenant_id and p.payment_id=c.value->>'id')
  union all
  select 'blocker','payment_allocation_invoice_missing' from public.payment_allocations a
    where not exists(select 1 from invoice_values i where i.tenant_id=a.tenant_id and i.invoice_id=a.invoice_id)
  union all
  select 'blocker','payment_allocation_invoice_number_mismatch' from public.payment_allocations a
    join invoice_values i on i.tenant_id=a.tenant_id and i.invoice_id=a.invoice_id
    where a.invoice_number_snapshot<>i.invoice_number
  union all
  select 'blocker','payment_allocation_total_mismatch' from public.payments p
    left join allocation_totals a on a.tenant_id=p.tenant_id and a.payment_id=p.payment_id
    where coalesce(a.allocated_minor,0)<>p.amount_minor or coalesce(a.allocation_count,0)=0
  union all
  select 'blocker','active_payment_allocations_exceed_adjusted_invoice' from invoice_values i
    join active_invoice_allocations a on a.tenant_id=i.tenant_id and a.invoice_id=i.invoice_id
    left join issued_adjustments n on n.tenant_id=i.tenant_id and n.invoice_id=i.invoice_id
    where a.allocated_minor > greatest(0,round(((case when i.amount_text ~ '^(0|[1-9][0-9]*)(\.[0-9]{1,2})?$' then i.amount_text::numeric else 0 end)
      +coalesce(n.adjustment_amount,0))*100))
)
select severity,code,count(*) affected_records
from issues group by severity,code
order by case severity when 'blocker' then 1 else 2 end,code;

      and tax_text ~ '^(0|[1-9][0-9]*)(\.[0-9]{1,2})?  union all
  select 'blocker','invoice_line_items_invalid' from invoice_rows
    where value ? 'lineItems' and (jsonb_typeof(value->'lineItems') is distinct from 'array'
      or jsonb_array_length(case when jsonb_typeof(value->'lineItems')='array' then value->'lineItems' else '[]'::jsonb end)>500)
  union all
  select 'blocker','invoice_adjustments_invalid' from invoice_rows
    where value ? 'adjustments' and (jsonb_typeof(value->'adjustments') is distinct from 'array'
      or jsonb_array_length(case when jsonb_typeof(value->'adjustments')='array' then value->'adjustments' else '[]'::jsonb end)>200)
  union all
  select 'blocker','invoice_line_item_invalid' from line_rows
    where jsonb_typeof(value) is distinct from 'object'
      or nullif(btrim(value->>'candidateId'),'') is null
      or coalesce(value->>'amount','') !~ '^(0|[1-9][0-9]*)(\.[0-9]{1,2})?$'
  union all
  select 'blocker','invoice_line_candidate_duplicate' from line_rows
    group by tenant_id,invoice_id,value->>'candidateId' having count(*)>1
  union all
  select 'blocker','invoice_adjustment_invalid' from adjustment_rows
    where jsonb_typeof(value) is distinct from 'object'
      or nullif(btrim(value->>'id'),'') is null
      or value->>'kind' is null or value->>'kind' not in ('Credit','Debit')
      or value->>'status' is null or value->>'status' not in ('Draft','Pending Approval','Approved','Issued')
      or nullif(btrim(value->>'reason'),'') is null
      or coalesce(value->>'amount','') !~ '^(0|[1-9][0-9]*)(\.[0-9]{1,2})?$'
  union all
  select 'blocker','invoice_adjustment_id_duplicate' from duplicate_adjustment_ids
  union all
  select 'blocker','invoice_adjustment_number_duplicate' from duplicate_adjustment_numbers
  union all
  select 'blocker','issued_adjustments_exceed_invoice_total' from invoice_values i
    join issued_adjustments a on a.tenant_id=i.tenant_id and a.invoice_id=i.invoice_id
    where a.adjustment_amount > (case when i.amount_text ~ '^(0|[1-9][0-9]*)(\.[0-9]{1,2})?$' then i.amount_text::numeric else 0 end)
  union all
  select 'blocker','collection_payment_count_mismatch' from payment_counts p
    full join collection_counts c using (tenant_id)
    where coalesce(p.payment_count,0)<>coalesce(c.collection_count,0)
  union all
  select 'blocker','collection_payment_missing' from collection_rows c
    where not exists(select 1 from public.payments p where p.tenant_id=c.tenant_id and p.payment_id=c.value->>'id')
  union all
  select 'blocker','payment_allocation_invoice_missing' from public.payment_allocations a
    where not exists(select 1 from invoice_values i where i.tenant_id=a.tenant_id and i.invoice_id=a.invoice_id)
  union all
  select 'blocker','payment_allocation_invoice_number_mismatch' from public.payment_allocations a
    join invoice_values i on i.tenant_id=a.tenant_id and i.invoice_id=a.invoice_id
    where a.invoice_number_snapshot<>i.invoice_number
  union all
  select 'blocker','payment_allocation_total_mismatch' from public.payments p
    left join allocation_totals a on a.tenant_id=p.tenant_id and a.payment_id=p.payment_id
    where coalesce(a.allocated_minor,0)<>p.amount_minor or coalesce(a.allocation_count,0)=0
  union all
  select 'blocker','active_payment_allocations_exceed_adjusted_invoice' from invoice_values i
    join active_invoice_allocations a on a.tenant_id=i.tenant_id and a.invoice_id=i.invoice_id
    left join issued_adjustments n on n.tenant_id=i.tenant_id and n.invoice_id=i.invoice_id
    where a.allocated_minor > greatest(0,round(((case when i.amount_text ~ '^(0|[1-9][0-9]*)(\.[0-9]{1,2})?$' then i.amount_text::numeric else 0 end)
      +coalesce(n.adjustment_amount,0))*100))
)
select severity,code,count(*) affected_records
from issues group by severity,code
order by case severity when 'blocker' then 1 else 2 end,code;

      and tds_text ~ '^(0|[1-9][0-9]*)(\.[0-9]{1,2})?  union all
  select 'blocker','invoice_line_items_invalid' from invoice_rows
    where value ? 'lineItems' and (jsonb_typeof(value->'lineItems') is distinct from 'array'
      or jsonb_array_length(case when jsonb_typeof(value->'lineItems')='array' then value->'lineItems' else '[]'::jsonb end)>500)
  union all
  select 'blocker','invoice_adjustments_invalid' from invoice_rows
    where value ? 'adjustments' and (jsonb_typeof(value->'adjustments') is distinct from 'array'
      or jsonb_array_length(case when jsonb_typeof(value->'adjustments')='array' then value->'adjustments' else '[]'::jsonb end)>200)
  union all
  select 'blocker','invoice_line_item_invalid' from line_rows
    where jsonb_typeof(value) is distinct from 'object'
      or nullif(btrim(value->>'candidateId'),'') is null
      or coalesce(value->>'amount','') !~ '^(0|[1-9][0-9]*)(\.[0-9]{1,2})?$'
  union all
  select 'blocker','invoice_line_candidate_duplicate' from line_rows
    group by tenant_id,invoice_id,value->>'candidateId' having count(*)>1
  union all
  select 'blocker','invoice_adjustment_invalid' from adjustment_rows
    where jsonb_typeof(value) is distinct from 'object'
      or nullif(btrim(value->>'id'),'') is null
      or value->>'kind' is null or value->>'kind' not in ('Credit','Debit')
      or value->>'status' is null or value->>'status' not in ('Draft','Pending Approval','Approved','Issued')
      or nullif(btrim(value->>'reason'),'') is null
      or coalesce(value->>'amount','') !~ '^(0|[1-9][0-9]*)(\.[0-9]{1,2})?$'
  union all
  select 'blocker','invoice_adjustment_id_duplicate' from duplicate_adjustment_ids
  union all
  select 'blocker','invoice_adjustment_number_duplicate' from duplicate_adjustment_numbers
  union all
  select 'blocker','issued_adjustments_exceed_invoice_total' from invoice_values i
    join issued_adjustments a on a.tenant_id=i.tenant_id and a.invoice_id=i.invoice_id
    where a.adjustment_amount > (case when i.amount_text ~ '^(0|[1-9][0-9]*)(\.[0-9]{1,2})?$' then i.amount_text::numeric else 0 end)
  union all
  select 'blocker','collection_payment_count_mismatch' from payment_counts p
    full join collection_counts c using (tenant_id)
    where coalesce(p.payment_count,0)<>coalesce(c.collection_count,0)
  union all
  select 'blocker','collection_payment_missing' from collection_rows c
    where not exists(select 1 from public.payments p where p.tenant_id=c.tenant_id and p.payment_id=c.value->>'id')
  union all
  select 'blocker','payment_allocation_invoice_missing' from public.payment_allocations a
    where not exists(select 1 from invoice_values i where i.tenant_id=a.tenant_id and i.invoice_id=a.invoice_id)
  union all
  select 'blocker','payment_allocation_invoice_number_mismatch' from public.payment_allocations a
    join invoice_values i on i.tenant_id=a.tenant_id and i.invoice_id=a.invoice_id
    where a.invoice_number_snapshot<>i.invoice_number
  union all
  select 'blocker','payment_allocation_total_mismatch' from public.payments p
    left join allocation_totals a on a.tenant_id=p.tenant_id and a.payment_id=p.payment_id
    where coalesce(a.allocated_minor,0)<>p.amount_minor or coalesce(a.allocation_count,0)=0
  union all
  select 'blocker','active_payment_allocations_exceed_adjusted_invoice' from invoice_values i
    join active_invoice_allocations a on a.tenant_id=i.tenant_id and a.invoice_id=i.invoice_id
    left join issued_adjustments n on n.tenant_id=i.tenant_id and n.invoice_id=i.invoice_id
    where a.allocated_minor > greatest(0,round(((case when i.amount_text ~ '^(0|[1-9][0-9]*)(\.[0-9]{1,2})?$' then i.amount_text::numeric else 0 end)
      +coalesce(n.adjustment_amount,0))*100))
)
select severity,code,count(*) affected_records
from issues group by severity,code
order by case severity when 'blocker' then 1 else 2 end,code;

      and amount_text ~ '^(0|[1-9][0-9]*)(\.[0-9]{1,2})?  union all
  select 'blocker','invoice_line_items_invalid' from invoice_rows
    where value ? 'lineItems' and (jsonb_typeof(value->'lineItems') is distinct from 'array'
      or jsonb_array_length(case when jsonb_typeof(value->'lineItems')='array' then value->'lineItems' else '[]'::jsonb end)>500)
  union all
  select 'blocker','invoice_adjustments_invalid' from invoice_rows
    where value ? 'adjustments' and (jsonb_typeof(value->'adjustments') is distinct from 'array'
      or jsonb_array_length(case when jsonb_typeof(value->'adjustments')='array' then value->'adjustments' else '[]'::jsonb end)>200)
  union all
  select 'blocker','invoice_line_item_invalid' from line_rows
    where jsonb_typeof(value) is distinct from 'object'
      or nullif(btrim(value->>'candidateId'),'') is null
      or coalesce(value->>'amount','') !~ '^(0|[1-9][0-9]*)(\.[0-9]{1,2})?$'
  union all
  select 'blocker','invoice_line_candidate_duplicate' from line_rows
    group by tenant_id,invoice_id,value->>'candidateId' having count(*)>1
  union all
  select 'blocker','invoice_adjustment_invalid' from adjustment_rows
    where jsonb_typeof(value) is distinct from 'object'
      or nullif(btrim(value->>'id'),'') is null
      or value->>'kind' is null or value->>'kind' not in ('Credit','Debit')
      or value->>'status' is null or value->>'status' not in ('Draft','Pending Approval','Approved','Issued')
      or nullif(btrim(value->>'reason'),'') is null
      or coalesce(value->>'amount','') !~ '^(0|[1-9][0-9]*)(\.[0-9]{1,2})?$'
  union all
  select 'blocker','invoice_adjustment_id_duplicate' from duplicate_adjustment_ids
  union all
  select 'blocker','invoice_adjustment_number_duplicate' from duplicate_adjustment_numbers
  union all
  select 'blocker','issued_adjustments_exceed_invoice_total' from invoice_values i
    join issued_adjustments a on a.tenant_id=i.tenant_id and a.invoice_id=i.invoice_id
    where a.adjustment_amount > (case when i.amount_text ~ '^(0|[1-9][0-9]*)(\.[0-9]{1,2})?$' then i.amount_text::numeric else 0 end)
  union all
  select 'blocker','collection_payment_count_mismatch' from payment_counts p
    full join collection_counts c using (tenant_id)
    where coalesce(p.payment_count,0)<>coalesce(c.collection_count,0)
  union all
  select 'blocker','collection_payment_missing' from collection_rows c
    where not exists(select 1 from public.payments p where p.tenant_id=c.tenant_id and p.payment_id=c.value->>'id')
  union all
  select 'blocker','payment_allocation_invoice_missing' from public.payment_allocations a
    where not exists(select 1 from invoice_values i where i.tenant_id=a.tenant_id and i.invoice_id=a.invoice_id)
  union all
  select 'blocker','payment_allocation_invoice_number_mismatch' from public.payment_allocations a
    join invoice_values i on i.tenant_id=a.tenant_id and i.invoice_id=a.invoice_id
    where a.invoice_number_snapshot<>i.invoice_number
  union all
  select 'blocker','payment_allocation_total_mismatch' from public.payments p
    left join allocation_totals a on a.tenant_id=p.tenant_id and a.payment_id=p.payment_id
    where coalesce(a.allocated_minor,0)<>p.amount_minor or coalesce(a.allocation_count,0)=0
  union all
  select 'blocker','active_payment_allocations_exceed_adjusted_invoice' from invoice_values i
    join active_invoice_allocations a on a.tenant_id=i.tenant_id and a.invoice_id=i.invoice_id
    left join issued_adjustments n on n.tenant_id=i.tenant_id and n.invoice_id=i.invoice_id
    where a.allocated_minor > greatest(0,round(((case when i.amount_text ~ '^(0|[1-9][0-9]*)(\.[0-9]{1,2})?$' then i.amount_text::numeric else 0 end)
      +coalesce(n.adjustment_amount,0))*100))
)
select severity,code,count(*) affected_records
from issues group by severity,code
order by case severity when 'blocker' then 1 else 2 end,code;

      and round((subtotal_text::numeric+tax_text::numeric-tds_text::numeric)*100)<>round(amount_text::numeric*100)
  union all
  select 'blocker','invoice_line_items_invalid' from invoice_rows
    where value ? 'lineItems' and (jsonb_typeof(value->'lineItems') is distinct from 'array'
      or jsonb_array_length(case when jsonb_typeof(value->'lineItems')='array' then value->'lineItems' else '[]'::jsonb end)>500)
  union all
  select 'blocker','invoice_adjustments_invalid' from invoice_rows
    where value ? 'adjustments' and (jsonb_typeof(value->'adjustments') is distinct from 'array'
      or jsonb_array_length(case when jsonb_typeof(value->'adjustments')='array' then value->'adjustments' else '[]'::jsonb end)>200)
  union all
  select 'blocker','invoice_line_item_invalid' from line_rows
    where jsonb_typeof(value) is distinct from 'object'
      or nullif(btrim(value->>'candidateId'),'') is null
      or coalesce(value->>'amount','') !~ '^(0|[1-9][0-9]*)(\.[0-9]{1,2})?$'
  union all
  select 'blocker','invoice_line_candidate_duplicate' from line_rows
    group by tenant_id,invoice_id,value->>'candidateId' having count(*)>1
  union all
  select 'blocker','invoice_adjustment_invalid' from adjustment_rows
    where jsonb_typeof(value) is distinct from 'object'
      or nullif(btrim(value->>'id'),'') is null
      or value->>'kind' is null or value->>'kind' not in ('Credit','Debit')
      or value->>'status' is null or value->>'status' not in ('Draft','Pending Approval','Approved','Issued')
      or nullif(btrim(value->>'reason'),'') is null
      or coalesce(value->>'amount','') !~ '^(0|[1-9][0-9]*)(\.[0-9]{1,2})?$'
  union all
  select 'blocker','invoice_adjustment_id_duplicate' from duplicate_adjustment_ids
  union all
  select 'blocker','invoice_adjustment_number_duplicate' from duplicate_adjustment_numbers
  union all
  select 'blocker','issued_adjustments_exceed_invoice_total' from invoice_values i
    join issued_adjustments a on a.tenant_id=i.tenant_id and a.invoice_id=i.invoice_id
    where a.adjustment_amount > (case when i.amount_text ~ '^(0|[1-9][0-9]*)(\.[0-9]{1,2})?$' then i.amount_text::numeric else 0 end)
  union all
  select 'blocker','collection_payment_count_mismatch' from payment_counts p
    full join collection_counts c using (tenant_id)
    where coalesce(p.payment_count,0)<>coalesce(c.collection_count,0)
  union all
  select 'blocker','collection_payment_missing' from collection_rows c
    where not exists(select 1 from public.payments p where p.tenant_id=c.tenant_id and p.payment_id=c.value->>'id')
  union all
  select 'blocker','payment_allocation_invoice_missing' from public.payment_allocations a
    where not exists(select 1 from invoice_values i where i.tenant_id=a.tenant_id and i.invoice_id=a.invoice_id)
  union all
  select 'blocker','payment_allocation_invoice_number_mismatch' from public.payment_allocations a
    join invoice_values i on i.tenant_id=a.tenant_id and i.invoice_id=a.invoice_id
    where a.invoice_number_snapshot<>i.invoice_number
  union all
  select 'blocker','payment_allocation_total_mismatch' from public.payments p
    left join allocation_totals a on a.tenant_id=p.tenant_id and a.payment_id=p.payment_id
    where coalesce(a.allocated_minor,0)<>p.amount_minor or coalesce(a.allocation_count,0)=0
  union all
  select 'blocker','active_payment_allocations_exceed_adjusted_invoice' from invoice_values i
    join active_invoice_allocations a on a.tenant_id=i.tenant_id and a.invoice_id=i.invoice_id
    left join issued_adjustments n on n.tenant_id=i.tenant_id and n.invoice_id=i.invoice_id
    where a.allocated_minor > greatest(0,round(((case when i.amount_text ~ '^(0|[1-9][0-9]*)(\.[0-9]{1,2})?$' then i.amount_text::numeric else 0 end)
      +coalesce(n.adjustment_amount,0))*100))
)
select severity,code,count(*) affected_records
from issues group by severity,code
order by case severity when 'blocker' then 1 else 2 end,code;
