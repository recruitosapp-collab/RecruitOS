-- Read-only legacy receipt preflight before the first normalized payment projection.
-- Run after the bank statement migration and before applying/using the payment ledger.
-- Each returned row identifies one condition that would make the first atomic
-- collection-finance write fail closed. No data is changed.

with workspaces as (
  select
    tenant_id,
    payload,
    case when jsonb_typeof(payload #> '{workspaceData,Collections}') = 'array'
      then payload #> '{workspaceData,Collections}' else '[]'::jsonb end as collections,
    case when jsonb_typeof(payload #> '{workspaceData,Invoices}') = 'array'
      then payload #> '{workspaceData,Invoices}' else '[]'::jsonb end as invoices,
    jsonb_typeof(payload #> '{workspaceData,Collections}') as collections_type,
    jsonb_typeof(payload #> '{workspaceData,Invoices}') as invoices_type
  from public.workspace_stores
  where store_key = 'workspace'
),
register_issues as (
  select tenant_id, null::text as payment_id,
    case
      when collections_type is distinct from 'array' then 'Collections register is missing or is not an array'
      else 'Invoices register is missing or is not an array'
    end as issue
  from workspaces
  where collections_type is distinct from 'array' or invoices_type is distinct from 'array'
),
receipts as (
  select w.tenant_id, w.invoices, r.value as receipt
  from workspaces w
  cross join lateral jsonb_array_elements(w.collections) r(value)
),
receipt_issues as (
  select tenant_id, receipt ->> 'id' as payment_id,
    case
      when nullif(trim(receipt ->> 'id'), '') is null then 'Payment receipt ID is missing'
      when coalesce(receipt ->> 'received', '') !~ '^[0-9]+([.][0-9]{1,2})?      when coalesce(receipt ->> 'receivedDate', '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}([T].*)?$' then 'Receipt date is missing or invalid'
      when coalesce(receipt ->> 'paymentMethod', '') not in ('Bank Transfer', 'UPI', 'Cheque', 'Cash', 'Other') then 'Payment method is unsupported'
      when receipt ->> 'paymentMethod' in ('Bank Transfer', 'UPI', 'Cheque')
        and nullif(trim(receipt ->> 'paymentReference'), '') is null then 'Payment reference is required for the selected method'
      when nullif(receipt ->> 'voidedAt', '') is not null
        and (nullif(receipt ->> 'voidedBy', '') is null or char_length(trim(coalesce(receipt ->> 'voidReason', ''))) not between 8 and 500)
        then 'Voided receipt lacks actor or a valid reason'
    end as issue
  from receipts
  where nullif(trim(receipt ->> 'id'), '') is null
     or coalesce(receipt ->> 'received', '') !~ '^[0-9]+([.][0-9]{1,2})?     or coalesce(receipt ->> 'receivedDate', '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}([T].*)?$'
     or coalesce(receipt ->> 'paymentMethod', '') not in ('Bank Transfer', 'UPI', 'Cheque', 'Cash', 'Other')
     or (receipt ->> 'paymentMethod' in ('Bank Transfer', 'UPI', 'Cheque') and nullif(trim(receipt ->> 'paymentReference'), '') is null)
     or (coalesce(receipt ->> 'status', '') = 'Voided' and nullif(receipt ->> 'voidedAt', '') is null)
     or (nullif(receipt ->> 'voidedAt', '') is not null
       and (nullif(receipt ->> 'voidedBy', '') is null or char_length(trim(coalesce(receipt ->> 'voidReason', ''))) not between 8 and 500))
),
allocation_input as (
  select
    r.tenant_id,
    r.invoices,
    r.receipt,
    a.value as allocation,
    jsonb_typeof(r.receipt -> 'allocations') = 'array' as is_split
  from receipts r
  cross join lateral jsonb_array_elements(
    case when jsonb_typeof(r.receipt -> 'allocations') = 'array'
      then r.receipt -> 'allocations'
      else jsonb_build_array(jsonb_build_object(
        'invoiceId', r.receipt ->> 'invoiceId',
        'invoice', r.receipt ->> 'invoice',
        'amount', r.receipt ->> 'received'
      ))
    end
  ) a(value)
),
resolved_allocations as (
  select
    a.tenant_id,
    a.receipt ->> 'id' as payment_id,
    a.receipt,
    a.allocation,
    a.is_split,
    case
      when a.is_split then nullif(trim(a.allocation ->> 'invoiceId'), '')
      else coalesce(
        nullif(trim(a.allocation ->> 'invoiceId'), ''),
        (select min(i.value ->> 'id')
         from jsonb_array_elements(a.invoices) i(value)
         where trim(coalesce(i.value ->> 'invoice', '')) = trim(coalesce(a.allocation ->> 'invoice', '')))
      )
    end as invoice_id,
    (select count(*) from jsonb_array_elements(a.invoices) i(value)
     where trim(coalesce(i.value ->> 'invoice', '')) = trim(coalesce(a.allocation ->> 'invoice', ''))) as invoice_number_count,
    (select count(*) from jsonb_array_elements(a.invoices) i(value)
     where i.value ->> 'id' = case
       when a.is_split then nullif(trim(a.allocation ->> 'invoiceId'), '')
       else coalesce(
         nullif(trim(a.allocation ->> 'invoiceId'), ''),
         (select min(j.value ->> 'id')
          from jsonb_array_elements(a.invoices) j(value)
          where trim(coalesce(j.value ->> 'invoice', '')) = trim(coalesce(a.allocation ->> 'invoice', '')))
       )
     end) as invoice_id_count,
    (select value from jsonb_array_elements(a.invoices) i(value)
     where i.value ->> 'id' = case
       when a.is_split then nullif(trim(a.allocation ->> 'invoiceId'), '')
       else coalesce(
         nullif(trim(a.allocation ->> 'invoiceId'), ''),
         (select min(j.value ->> 'id')
          from jsonb_array_elements(a.invoices) j(value)
          where trim(coalesce(j.value ->> 'invoice', '')) = trim(coalesce(a.allocation ->> 'invoice', '')))
       )
     end limit 1) as invoice
  from allocation_input a
),
allocation_issues as (
  select tenant_id, payment_id,
    case
      when (not is_split and nullif(trim(allocation ->> 'invoiceId'), '') is null and invoice_number_count <> 1) then 'Legacy receipt invoice number is missing or ambiguous'
      when invoice_id is null or invoice_id_count <> 1 then 'Allocation does not resolve to exactly one tenant invoice'
      when coalesce(allocation ->> 'amount', '') !~ '^[0-9]+([.][0-9]{1,2})?$' then 'Allocation amount is not a positive two-decimal value'
      when (allocation ->> 'amount')::numeric <= 0 then 'Allocation amount must be positive'
      when invoice is null then 'Allocation invoice snapshot is missing'
      when nullif(allocation ->> 'invoice', '') is not null
        and trim(allocation ->> 'invoice') <> trim(coalesce(invoice ->> 'invoice', '')) then 'Allocation invoice number differs from the linked invoice'
      when lower(trim(coalesce(receipt ->> 'client', ''))) <> lower(trim(coalesce(invoice ->> 'client', ''))) then 'Payment client differs from the linked invoice client'
      when nullif(receipt ->> 'clientId', '') is not null and nullif(invoice ->> 'clientId', '') is not null and receipt ->> 'clientId' <> invoice ->> 'clientId' then 'Payment client ID differs from the linked invoice client ID'
      when upper(trim(coalesce(nullif(receipt ->> 'currency', ''), invoice ->> 'currency', ''))) <> upper(trim(coalesce(invoice ->> 'currency', ''))) then 'Payment currency differs from the linked invoice currency'
      when coalesce(invoice ->> 'status', '') not in ('Sent', 'Partially Paid', 'Overdue', 'Paid') then 'Payment allocation references an invoice that is not issued'
    end as issue
  from resolved_allocations
  where invoice_id is null or invoice_id_count <> 1
     or coalesce(allocation ->> 'amount', '') !~ '^[0-9]+([.][0-9]{1,2})?$'
     or ((allocation ->> 'amount') ~ '^[0-9]+([.][0-9]{1,2})?$' and (allocation ->> 'amount')::numeric <= 0)
     or invoice is null
     or (nullif(allocation ->> 'invoice', '') is not null and trim(allocation ->> 'invoice') <> trim(coalesce(invoice ->> 'invoice', '')))
     or (not is_split and nullif(trim(allocation ->> 'invoiceId'), '') is null and invoice_number_count <> 1)
     or lower(trim(coalesce(receipt ->> 'client', ''))) <> lower(trim(coalesce(invoice ->> 'client', '')))
     or (nullif(receipt ->> 'clientId', '') is not null and nullif(invoice ->> 'clientId', '') is not null and receipt ->> 'clientId' <> invoice ->> 'clientId')
     or upper(trim(coalesce(nullif(receipt ->> 'currency', ''), invoice ->> 'currency', ''))) <> upper(trim(coalesce(invoice ->> 'currency', '')))
     or coalesce(invoice ->> 'status', '') not in ('Sent', 'Partially Paid', 'Overdue', 'Paid')
),
allocation_totals as (
  select tenant_id, payment_id,
    sum((allocation ->> 'amount')::numeric) as allocated,
    max((receipt ->> 'received')::numeric) as received
  from resolved_allocations
  where coalesce(allocation ->> 'amount', '') ~ '^[0-9]+([.][0-9]{1,2})?$'
  group by tenant_id, payment_id
),
duplicate_allocation_issues as (
  select tenant_id, payment_id, 'Payment contains duplicate invoice allocation IDs' as issue
  from resolved_allocations
  group by tenant_id, payment_id, invoice_id
  having count(*) > 1
),
total_issues as (
  select tenant_id, payment_id, 'Allocation total does not equal the payment receipt amount' as issue
  from allocation_totals
  where abs(allocated - received) > 0.0000001
),
duplicate_ids as (
  select tenant_id, receipt ->> 'id' as payment_id,
    'Duplicate payment receipt ID in workspace JSON' as issue
  from receipts
  group by tenant_id, receipt ->> 'id'
  having count(*) > 1
),
bank_match_issues as (
  select b.tenant_id, b.matched_collection_id as payment_id,
    'Matched bank row has no matching workspace receipt' as issue
  from public.bank_statement_rows b
  where b.status = 'Matched'
    and not exists (
      select 1
      from workspaces w
      cross join lateral jsonb_array_elements(w.collections) r(value)
      where w.tenant_id = b.tenant_id and r.value ->> 'id' = b.matched_collection_id
    )
)
select tenant_id, payment_id, issue from register_issues
union all
select tenant_id, payment_id, issue from receipt_issues
union all
select tenant_id, payment_id, issue from allocation_issues
union all
select tenant_id, payment_id, issue from total_issues
union all
select tenant_id, payment_id, issue from duplicate_allocation_issues
union all
select tenant_id, payment_id, issue from duplicate_ids
union all
select tenant_id, payment_id, issue from bank_match_issues
order by tenant_id, payment_id nulls first, issue;
 then 'Receipt amount is not a positive two-decimal value'
      when (receipt ->> 'received') ~ '^[0-9]+([.][0-9]{1,2})?      when coalesce(receipt ->> 'receivedDate', '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}([T].*)?$' then 'Receipt date is missing or invalid'
      when coalesce(receipt ->> 'paymentMethod', '') not in ('Bank Transfer', 'UPI', 'Cheque', 'Cash', 'Other') then 'Payment method is unsupported'
      when receipt ->> 'paymentMethod' in ('Bank Transfer', 'UPI', 'Cheque')
        and nullif(trim(receipt ->> 'paymentReference'), '') is null then 'Payment reference is required for the selected method'
      when nullif(receipt ->> 'voidedAt', '') is not null
        and (nullif(receipt ->> 'voidedBy', '') is null or char_length(trim(coalesce(receipt ->> 'voidReason', ''))) not between 8 and 500)
        then 'Voided receipt lacks actor or a valid reason'
    end as issue
  from receipts
  where nullif(trim(receipt ->> 'id'), '') is null
     or coalesce(receipt ->> 'received', '') !~ '^[0-9]+([.][0-9]{1,2})?$'
     or coalesce(receipt ->> 'receivedDate', '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}([T].*)?$'
     or coalesce(receipt ->> 'paymentMethod', '') not in ('Bank Transfer', 'UPI', 'Cheque', 'Cash', 'Other')
     or (receipt ->> 'paymentMethod' in ('Bank Transfer', 'UPI', 'Cheque') and nullif(trim(receipt ->> 'paymentReference'), '') is null)
     or (nullif(receipt ->> 'voidedAt', '') is not null
       and (nullif(receipt ->> 'voidedBy', '') is null or char_length(trim(coalesce(receipt ->> 'voidReason', ''))) not between 8 and 500))
),
allocation_input as (
  select
    r.tenant_id,
    r.invoices,
    r.receipt,
    a.value as allocation,
    jsonb_typeof(r.receipt -> 'allocations') = 'array' as is_split
  from receipts r
  cross join lateral jsonb_array_elements(
    case when jsonb_typeof(r.receipt -> 'allocations') = 'array'
      then r.receipt -> 'allocations'
      else jsonb_build_array(jsonb_build_object(
        'invoiceId', r.receipt ->> 'invoiceId',
        'invoice', r.receipt ->> 'invoice',
        'amount', r.receipt ->> 'received'
      ))
    end
  ) a(value)
),
resolved_allocations as (
  select
    a.tenant_id,
    a.receipt ->> 'id' as payment_id,
    a.receipt,
    a.allocation,
    a.is_split,
    case
      when a.is_split then nullif(trim(a.allocation ->> 'invoiceId'), '')
      else coalesce(
        nullif(trim(a.allocation ->> 'invoiceId'), ''),
        (select min(i.value ->> 'id')
         from jsonb_array_elements(a.invoices) i(value)
         where trim(coalesce(i.value ->> 'invoice', '')) = trim(coalesce(a.allocation ->> 'invoice', '')))
      )
    end as invoice_id,
    (select count(*) from jsonb_array_elements(a.invoices) i(value)
     where i.value ->> 'id' = case
       when a.is_split then nullif(trim(a.allocation ->> 'invoiceId'), '')
       else coalesce(
         nullif(trim(a.allocation ->> 'invoiceId'), ''),
         (select min(j.value ->> 'id')
          from jsonb_array_elements(a.invoices) j(value)
          where trim(coalesce(j.value ->> 'invoice', '')) = trim(coalesce(a.allocation ->> 'invoice', '')))
       )
     end) as invoice_id_count,
    (select value from jsonb_array_elements(a.invoices) i(value)
     where i.value ->> 'id' = case
       when a.is_split then nullif(trim(a.allocation ->> 'invoiceId'), '')
       else coalesce(
         nullif(trim(a.allocation ->> 'invoiceId'), ''),
         (select min(j.value ->> 'id')
          from jsonb_array_elements(a.invoices) j(value)
          where trim(coalesce(j.value ->> 'invoice', '')) = trim(coalesce(a.allocation ->> 'invoice', '')))
       )
     end limit 1) as invoice
  from allocation_input a
),
allocation_issues as (
  select tenant_id, payment_id,
    case
      when invoice_id is null or invoice_id_count <> 1 then 'Allocation does not resolve to exactly one tenant invoice'
      when coalesce(allocation ->> 'amount', '') !~ '^[0-9]+([.][0-9]{1,2})?$' then 'Allocation amount is not a positive two-decimal value'
      when (allocation ->> 'amount')::numeric <= 0 then 'Allocation amount must be positive'
      when invoice is null then 'Allocation invoice snapshot is missing'
      when nullif(allocation ->> 'invoice', '') is not null
        and trim(allocation ->> 'invoice') <> trim(coalesce(invoice ->> 'invoice', '')) then 'Allocation invoice number differs from the linked invoice'
      when lower(trim(coalesce(receipt ->> 'client', ''))) <> lower(trim(coalesce(invoice ->> 'client', ''))) then 'Payment client differs from the linked invoice client'
      when upper(trim(coalesce(receipt ->> 'currency', invoice ->> 'currency', ''))) <> upper(trim(coalesce(invoice ->> 'currency', ''))) then 'Payment currency differs from the linked invoice currency'
    end as issue
  from resolved_allocations
  where invoice_id is null or invoice_id_count <> 1
     or coalesce(allocation ->> 'amount', '') !~ '^[0-9]+([.][0-9]{1,2})?$'
     or ((allocation ->> 'amount') ~ '^[0-9]+([.][0-9]{1,2})?$' and (allocation ->> 'amount')::numeric <= 0)
     or invoice is null
     or (nullif(allocation ->> 'invoice', '') is not null and trim(allocation ->> 'invoice') <> trim(coalesce(invoice ->> 'invoice', '')))
     or lower(trim(coalesce(receipt ->> 'client', ''))) <> lower(trim(coalesce(invoice ->> 'client', '')))
     or upper(trim(coalesce(receipt ->> 'currency', invoice ->> 'currency', ''))) <> upper(trim(coalesce(invoice ->> 'currency', '')))
),
allocation_totals as (
  select tenant_id, payment_id,
    sum((allocation ->> 'amount')::numeric) as allocated,
    max((receipt ->> 'received')::numeric) as received
  from resolved_allocations
  where coalesce(allocation ->> 'amount', '') ~ '^[0-9]+([.][0-9]{1,2})?$'
  group by tenant_id, payment_id
),
total_issues as (
  select tenant_id, payment_id, 'Allocation total does not equal the payment receipt amount' as issue
  from allocation_totals
  where abs(allocated - received) > 0.0000001
),
duplicate_ids as (
  select tenant_id, receipt ->> 'id' as payment_id,
    'Duplicate payment receipt ID in workspace JSON' as issue
  from receipts
  group by tenant_id, receipt ->> 'id'
  having count(*) > 1
),
bank_match_issues as (
  select b.tenant_id, b.matched_collection_id as payment_id,
    'Matched bank row has no matching workspace receipt' as issue
  from public.bank_statement_rows b
  where b.status = 'Matched'
    and not exists (
      select 1
      from workspaces w
      cross join lateral jsonb_array_elements(w.collections) r(value)
      where w.tenant_id = b.tenant_id and r.value ->> 'id' = b.matched_collection_id
    )
)
select tenant_id, payment_id, issue from register_issues
union all
select tenant_id, payment_id, issue from receipt_issues
union all
select tenant_id, payment_id, issue from allocation_issues
union all
select tenant_id, payment_id, issue from total_issues
union all
select tenant_id, payment_id, issue from duplicate_ids
union all
select tenant_id, payment_id, issue from bank_match_issues
order by tenant_id, payment_id nulls first, issue;
 and (receipt ->> 'received')::numeric <= 0 then 'Receipt amount must be positive'
      when jsonb_typeof(receipt -> 'allocations') = 'array' and (jsonb_array_length(receipt -> 'allocations') < 1 or jsonb_array_length(receipt -> 'allocations') > 50) then 'Split payment must contain between one and 50 allocations'
      when jsonb_typeof(receipt -> 'allocations') = 'array' and (coalesce(receipt ->> 'amount', '') !~ '^[0-9]+([.][0-9]{1,2})?      when coalesce(receipt ->> 'receivedDate', '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}([T].*)?$' then 'Receipt date is missing or invalid'
      when coalesce(receipt ->> 'paymentMethod', '') not in ('Bank Transfer', 'UPI', 'Cheque', 'Cash', 'Other') then 'Payment method is unsupported'
      when receipt ->> 'paymentMethod' in ('Bank Transfer', 'UPI', 'Cheque')
        and nullif(trim(receipt ->> 'paymentReference'), '') is null then 'Payment reference is required for the selected method'
      when nullif(receipt ->> 'voidedAt', '') is not null
        and (nullif(receipt ->> 'voidedBy', '') is null or char_length(trim(coalesce(receipt ->> 'voidReason', ''))) not between 8 and 500)
        then 'Voided receipt lacks actor or a valid reason'
    end as issue
  from receipts
  where nullif(trim(receipt ->> 'id'), '') is null
     or coalesce(receipt ->> 'received', '') !~ '^[0-9]+([.][0-9]{1,2})?$'
     or coalesce(receipt ->> 'receivedDate', '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}([T].*)?$'
     or coalesce(receipt ->> 'paymentMethod', '') not in ('Bank Transfer', 'UPI', 'Cheque', 'Cash', 'Other')
     or (receipt ->> 'paymentMethod' in ('Bank Transfer', 'UPI', 'Cheque') and nullif(trim(receipt ->> 'paymentReference'), '') is null)
     or (nullif(receipt ->> 'voidedAt', '') is not null
       and (nullif(receipt ->> 'voidedBy', '') is null or char_length(trim(coalesce(receipt ->> 'voidReason', ''))) not between 8 and 500))
),
allocation_input as (
  select
    r.tenant_id,
    r.invoices,
    r.receipt,
    a.value as allocation,
    jsonb_typeof(r.receipt -> 'allocations') = 'array' as is_split
  from receipts r
  cross join lateral jsonb_array_elements(
    case when jsonb_typeof(r.receipt -> 'allocations') = 'array'
      then r.receipt -> 'allocations'
      else jsonb_build_array(jsonb_build_object(
        'invoiceId', r.receipt ->> 'invoiceId',
        'invoice', r.receipt ->> 'invoice',
        'amount', r.receipt ->> 'received'
      ))
    end
  ) a(value)
),
resolved_allocations as (
  select
    a.tenant_id,
    a.receipt ->> 'id' as payment_id,
    a.receipt,
    a.allocation,
    a.is_split,
    case
      when a.is_split then nullif(trim(a.allocation ->> 'invoiceId'), '')
      else coalesce(
        nullif(trim(a.allocation ->> 'invoiceId'), ''),
        (select min(i.value ->> 'id')
         from jsonb_array_elements(a.invoices) i(value)
         where trim(coalesce(i.value ->> 'invoice', '')) = trim(coalesce(a.allocation ->> 'invoice', '')))
      )
    end as invoice_id,
    (select count(*) from jsonb_array_elements(a.invoices) i(value)
     where i.value ->> 'id' = case
       when a.is_split then nullif(trim(a.allocation ->> 'invoiceId'), '')
       else coalesce(
         nullif(trim(a.allocation ->> 'invoiceId'), ''),
         (select min(j.value ->> 'id')
          from jsonb_array_elements(a.invoices) j(value)
          where trim(coalesce(j.value ->> 'invoice', '')) = trim(coalesce(a.allocation ->> 'invoice', '')))
       )
     end) as invoice_id_count,
    (select value from jsonb_array_elements(a.invoices) i(value)
     where i.value ->> 'id' = case
       when a.is_split then nullif(trim(a.allocation ->> 'invoiceId'), '')
       else coalesce(
         nullif(trim(a.allocation ->> 'invoiceId'), ''),
         (select min(j.value ->> 'id')
          from jsonb_array_elements(a.invoices) j(value)
          where trim(coalesce(j.value ->> 'invoice', '')) = trim(coalesce(a.allocation ->> 'invoice', '')))
       )
     end limit 1) as invoice
  from allocation_input a
),
allocation_issues as (
  select tenant_id, payment_id,
    case
      when invoice_id is null or invoice_id_count <> 1 then 'Allocation does not resolve to exactly one tenant invoice'
      when coalesce(allocation ->> 'amount', '') !~ '^[0-9]+([.][0-9]{1,2})?$' then 'Allocation amount is not a positive two-decimal value'
      when (allocation ->> 'amount')::numeric <= 0 then 'Allocation amount must be positive'
      when invoice is null then 'Allocation invoice snapshot is missing'
      when nullif(allocation ->> 'invoice', '') is not null
        and trim(allocation ->> 'invoice') <> trim(coalesce(invoice ->> 'invoice', '')) then 'Allocation invoice number differs from the linked invoice'
      when lower(trim(coalesce(receipt ->> 'client', ''))) <> lower(trim(coalesce(invoice ->> 'client', ''))) then 'Payment client differs from the linked invoice client'
      when upper(trim(coalesce(receipt ->> 'currency', invoice ->> 'currency', ''))) <> upper(trim(coalesce(invoice ->> 'currency', ''))) then 'Payment currency differs from the linked invoice currency'
    end as issue
  from resolved_allocations
  where invoice_id is null or invoice_id_count <> 1
     or coalesce(allocation ->> 'amount', '') !~ '^[0-9]+([.][0-9]{1,2})?$'
     or ((allocation ->> 'amount') ~ '^[0-9]+([.][0-9]{1,2})?$' and (allocation ->> 'amount')::numeric <= 0)
     or invoice is null
     or (nullif(allocation ->> 'invoice', '') is not null and trim(allocation ->> 'invoice') <> trim(coalesce(invoice ->> 'invoice', '')))
     or lower(trim(coalesce(receipt ->> 'client', ''))) <> lower(trim(coalesce(invoice ->> 'client', '')))
     or upper(trim(coalesce(receipt ->> 'currency', invoice ->> 'currency', ''))) <> upper(trim(coalesce(invoice ->> 'currency', '')))
),
allocation_totals as (
  select tenant_id, payment_id,
    sum((allocation ->> 'amount')::numeric) as allocated,
    max((receipt ->> 'received')::numeric) as received
  from resolved_allocations
  where coalesce(allocation ->> 'amount', '') ~ '^[0-9]+([.][0-9]{1,2})?$'
  group by tenant_id, payment_id
),
total_issues as (
  select tenant_id, payment_id, 'Allocation total does not equal the payment receipt amount' as issue
  from allocation_totals
  where abs(allocated - received) > 0.0000001
),
duplicate_ids as (
  select tenant_id, receipt ->> 'id' as payment_id,
    'Duplicate payment receipt ID in workspace JSON' as issue
  from receipts
  group by tenant_id, receipt ->> 'id'
  having count(*) > 1
),
bank_match_issues as (
  select b.tenant_id, b.matched_collection_id as payment_id,
    'Matched bank row has no matching workspace receipt' as issue
  from public.bank_statement_rows b
  where b.status = 'Matched'
    and not exists (
      select 1
      from workspaces w
      cross join lateral jsonb_array_elements(w.collections) r(value)
      where w.tenant_id = b.tenant_id and r.value ->> 'id' = b.matched_collection_id
    )
)
select tenant_id, payment_id, issue from register_issues
union all
select tenant_id, payment_id, issue from receipt_issues
union all
select tenant_id, payment_id, issue from allocation_issues
union all
select tenant_id, payment_id, issue from total_issues
union all
select tenant_id, payment_id, issue from duplicate_ids
union all
select tenant_id, payment_id, issue from bank_match_issues
order by tenant_id, payment_id nulls first, issue;
 or abs((receipt ->> 'amount')::numeric - (receipt ->> 'received')::numeric) > 0.0000001) then 'Split payment amount does not equal its receipt total'
      when coalesce(receipt ->> 'receivedDate', '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}([T].*)?$' then 'Receipt date is missing or invalid'
      when coalesce(receipt ->> 'paymentMethod', '') not in ('Bank Transfer', 'UPI', 'Cheque', 'Cash', 'Other') then 'Payment method is unsupported'
      when receipt ->> 'paymentMethod' in ('Bank Transfer', 'UPI', 'Cheque')
        and nullif(trim(receipt ->> 'paymentReference'), '') is null then 'Payment reference is required for the selected method'
      when nullif(receipt ->> 'voidedAt', '') is not null
        and (nullif(receipt ->> 'voidedBy', '') is null or char_length(trim(coalesce(receipt ->> 'voidReason', ''))) not between 8 and 500)
        then 'Voided receipt lacks actor or a valid reason'
    end as issue
  from receipts
  where nullif(trim(receipt ->> 'id'), '') is null
     or coalesce(receipt ->> 'received', '') !~ '^[0-9]+([.][0-9]{1,2})?$'
     or coalesce(receipt ->> 'receivedDate', '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}([T].*)?$'
     or coalesce(receipt ->> 'paymentMethod', '') not in ('Bank Transfer', 'UPI', 'Cheque', 'Cash', 'Other')
     or (receipt ->> 'paymentMethod' in ('Bank Transfer', 'UPI', 'Cheque') and nullif(trim(receipt ->> 'paymentReference'), '') is null)
     or (nullif(receipt ->> 'voidedAt', '') is not null
       and (nullif(receipt ->> 'voidedBy', '') is null or char_length(trim(coalesce(receipt ->> 'voidReason', ''))) not between 8 and 500))
),
allocation_input as (
  select
    r.tenant_id,
    r.invoices,
    r.receipt,
    a.value as allocation,
    jsonb_typeof(r.receipt -> 'allocations') = 'array' as is_split
  from receipts r
  cross join lateral jsonb_array_elements(
    case when jsonb_typeof(r.receipt -> 'allocations') = 'array'
      then r.receipt -> 'allocations'
      else jsonb_build_array(jsonb_build_object(
        'invoiceId', r.receipt ->> 'invoiceId',
        'invoice', r.receipt ->> 'invoice',
        'amount', r.receipt ->> 'received'
      ))
    end
  ) a(value)
),
resolved_allocations as (
  select
    a.tenant_id,
    a.receipt ->> 'id' as payment_id,
    a.receipt,
    a.allocation,
    a.is_split,
    case
      when a.is_split then nullif(trim(a.allocation ->> 'invoiceId'), '')
      else coalesce(
        nullif(trim(a.allocation ->> 'invoiceId'), ''),
        (select min(i.value ->> 'id')
         from jsonb_array_elements(a.invoices) i(value)
         where trim(coalesce(i.value ->> 'invoice', '')) = trim(coalesce(a.allocation ->> 'invoice', '')))
      )
    end as invoice_id,
    (select count(*) from jsonb_array_elements(a.invoices) i(value)
     where i.value ->> 'id' = case
       when a.is_split then nullif(trim(a.allocation ->> 'invoiceId'), '')
       else coalesce(
         nullif(trim(a.allocation ->> 'invoiceId'), ''),
         (select min(j.value ->> 'id')
          from jsonb_array_elements(a.invoices) j(value)
          where trim(coalesce(j.value ->> 'invoice', '')) = trim(coalesce(a.allocation ->> 'invoice', '')))
       )
     end) as invoice_id_count,
    (select value from jsonb_array_elements(a.invoices) i(value)
     where i.value ->> 'id' = case
       when a.is_split then nullif(trim(a.allocation ->> 'invoiceId'), '')
       else coalesce(
         nullif(trim(a.allocation ->> 'invoiceId'), ''),
         (select min(j.value ->> 'id')
          from jsonb_array_elements(a.invoices) j(value)
          where trim(coalesce(j.value ->> 'invoice', '')) = trim(coalesce(a.allocation ->> 'invoice', '')))
       )
     end limit 1) as invoice
  from allocation_input a
),
allocation_issues as (
  select tenant_id, payment_id,
    case
      when invoice_id is null or invoice_id_count <> 1 then 'Allocation does not resolve to exactly one tenant invoice'
      when coalesce(allocation ->> 'amount', '') !~ '^[0-9]+([.][0-9]{1,2})?$' then 'Allocation amount is not a positive two-decimal value'
      when (allocation ->> 'amount')::numeric <= 0 then 'Allocation amount must be positive'
      when invoice is null then 'Allocation invoice snapshot is missing'
      when nullif(allocation ->> 'invoice', '') is not null
        and trim(allocation ->> 'invoice') <> trim(coalesce(invoice ->> 'invoice', '')) then 'Allocation invoice number differs from the linked invoice'
      when lower(trim(coalesce(receipt ->> 'client', ''))) <> lower(trim(coalesce(invoice ->> 'client', ''))) then 'Payment client differs from the linked invoice client'
      when upper(trim(coalesce(receipt ->> 'currency', invoice ->> 'currency', ''))) <> upper(trim(coalesce(invoice ->> 'currency', ''))) then 'Payment currency differs from the linked invoice currency'
    end as issue
  from resolved_allocations
  where invoice_id is null or invoice_id_count <> 1
     or coalesce(allocation ->> 'amount', '') !~ '^[0-9]+([.][0-9]{1,2})?$'
     or ((allocation ->> 'amount') ~ '^[0-9]+([.][0-9]{1,2})?$' and (allocation ->> 'amount')::numeric <= 0)
     or invoice is null
     or (nullif(allocation ->> 'invoice', '') is not null and trim(allocation ->> 'invoice') <> trim(coalesce(invoice ->> 'invoice', '')))
     or lower(trim(coalesce(receipt ->> 'client', ''))) <> lower(trim(coalesce(invoice ->> 'client', '')))
     or upper(trim(coalesce(receipt ->> 'currency', invoice ->> 'currency', ''))) <> upper(trim(coalesce(invoice ->> 'currency', '')))
),
allocation_totals as (
  select tenant_id, payment_id,
    sum((allocation ->> 'amount')::numeric) as allocated,
    max((receipt ->> 'received')::numeric) as received
  from resolved_allocations
  where coalesce(allocation ->> 'amount', '') ~ '^[0-9]+([.][0-9]{1,2})?$'
  group by tenant_id, payment_id
),
total_issues as (
  select tenant_id, payment_id, 'Allocation total does not equal the payment receipt amount' as issue
  from allocation_totals
  where abs(allocated - received) > 0.0000001
),
duplicate_ids as (
  select tenant_id, receipt ->> 'id' as payment_id,
    'Duplicate payment receipt ID in workspace JSON' as issue
  from receipts
  group by tenant_id, receipt ->> 'id'
  having count(*) > 1
),
bank_match_issues as (
  select b.tenant_id, b.matched_collection_id as payment_id,
    'Matched bank row has no matching workspace receipt' as issue
  from public.bank_statement_rows b
  where b.status = 'Matched'
    and not exists (
      select 1
      from workspaces w
      cross join lateral jsonb_array_elements(w.collections) r(value)
      where w.tenant_id = b.tenant_id and r.value ->> 'id' = b.matched_collection_id
    )
)
select tenant_id, payment_id, issue from register_issues
union all
select tenant_id, payment_id, issue from receipt_issues
union all
select tenant_id, payment_id, issue from allocation_issues
union all
select tenant_id, payment_id, issue from total_issues
union all
select tenant_id, payment_id, issue from duplicate_ids
union all
select tenant_id, payment_id, issue from bank_match_issues
order by tenant_id, payment_id nulls first, issue;

     or ((receipt ->> 'received') ~ '^[0-9]+([.][0-9]{1,2})?     or coalesce(receipt ->> 'receivedDate', '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}([T].*)?$'
     or coalesce(receipt ->> 'paymentMethod', '') not in ('Bank Transfer', 'UPI', 'Cheque', 'Cash', 'Other')
     or (receipt ->> 'paymentMethod' in ('Bank Transfer', 'UPI', 'Cheque') and nullif(trim(receipt ->> 'paymentReference'), '') is null)
     or (nullif(receipt ->> 'voidedAt', '') is not null
       and (nullif(receipt ->> 'voidedBy', '') is null or char_length(trim(coalesce(receipt ->> 'voidReason', ''))) not between 8 and 500))
),
allocation_input as (
  select
    r.tenant_id,
    r.invoices,
    r.receipt,
    a.value as allocation,
    jsonb_typeof(r.receipt -> 'allocations') = 'array' as is_split
  from receipts r
  cross join lateral jsonb_array_elements(
    case when jsonb_typeof(r.receipt -> 'allocations') = 'array'
      then r.receipt -> 'allocations'
      else jsonb_build_array(jsonb_build_object(
        'invoiceId', r.receipt ->> 'invoiceId',
        'invoice', r.receipt ->> 'invoice',
        'amount', r.receipt ->> 'received'
      ))
    end
  ) a(value)
),
resolved_allocations as (
  select
    a.tenant_id,
    a.receipt ->> 'id' as payment_id,
    a.receipt,
    a.allocation,
    a.is_split,
    case
      when a.is_split then nullif(trim(a.allocation ->> 'invoiceId'), '')
      else coalesce(
        nullif(trim(a.allocation ->> 'invoiceId'), ''),
        (select min(i.value ->> 'id')
         from jsonb_array_elements(a.invoices) i(value)
         where trim(coalesce(i.value ->> 'invoice', '')) = trim(coalesce(a.allocation ->> 'invoice', '')))
      )
    end as invoice_id,
    (select count(*) from jsonb_array_elements(a.invoices) i(value)
     where i.value ->> 'id' = case
       when a.is_split then nullif(trim(a.allocation ->> 'invoiceId'), '')
       else coalesce(
         nullif(trim(a.allocation ->> 'invoiceId'), ''),
         (select min(j.value ->> 'id')
          from jsonb_array_elements(a.invoices) j(value)
          where trim(coalesce(j.value ->> 'invoice', '')) = trim(coalesce(a.allocation ->> 'invoice', '')))
       )
     end) as invoice_id_count,
    (select value from jsonb_array_elements(a.invoices) i(value)
     where i.value ->> 'id' = case
       when a.is_split then nullif(trim(a.allocation ->> 'invoiceId'), '')
       else coalesce(
         nullif(trim(a.allocation ->> 'invoiceId'), ''),
         (select min(j.value ->> 'id')
          from jsonb_array_elements(a.invoices) j(value)
          where trim(coalesce(j.value ->> 'invoice', '')) = trim(coalesce(a.allocation ->> 'invoice', '')))
       )
     end limit 1) as invoice
  from allocation_input a
),
allocation_issues as (
  select tenant_id, payment_id,
    case
      when invoice_id is null or invoice_id_count <> 1 then 'Allocation does not resolve to exactly one tenant invoice'
      when coalesce(allocation ->> 'amount', '') !~ '^[0-9]+([.][0-9]{1,2})?$' then 'Allocation amount is not a positive two-decimal value'
      when (allocation ->> 'amount')::numeric <= 0 then 'Allocation amount must be positive'
      when invoice is null then 'Allocation invoice snapshot is missing'
      when nullif(allocation ->> 'invoice', '') is not null
        and trim(allocation ->> 'invoice') <> trim(coalesce(invoice ->> 'invoice', '')) then 'Allocation invoice number differs from the linked invoice'
      when lower(trim(coalesce(receipt ->> 'client', ''))) <> lower(trim(coalesce(invoice ->> 'client', ''))) then 'Payment client differs from the linked invoice client'
      when upper(trim(coalesce(receipt ->> 'currency', invoice ->> 'currency', ''))) <> upper(trim(coalesce(invoice ->> 'currency', ''))) then 'Payment currency differs from the linked invoice currency'
    end as issue
  from resolved_allocations
  where invoice_id is null or invoice_id_count <> 1
     or coalesce(allocation ->> 'amount', '') !~ '^[0-9]+([.][0-9]{1,2})?$'
     or ((allocation ->> 'amount') ~ '^[0-9]+([.][0-9]{1,2})?$' and (allocation ->> 'amount')::numeric <= 0)
     or invoice is null
     or (nullif(allocation ->> 'invoice', '') is not null and trim(allocation ->> 'invoice') <> trim(coalesce(invoice ->> 'invoice', '')))
     or lower(trim(coalesce(receipt ->> 'client', ''))) <> lower(trim(coalesce(invoice ->> 'client', '')))
     or upper(trim(coalesce(receipt ->> 'currency', invoice ->> 'currency', ''))) <> upper(trim(coalesce(invoice ->> 'currency', '')))
),
allocation_totals as (
  select tenant_id, payment_id,
    sum((allocation ->> 'amount')::numeric) as allocated,
    max((receipt ->> 'received')::numeric) as received
  from resolved_allocations
  where coalesce(allocation ->> 'amount', '') ~ '^[0-9]+([.][0-9]{1,2})?$'
  group by tenant_id, payment_id
),
total_issues as (
  select tenant_id, payment_id, 'Allocation total does not equal the payment receipt amount' as issue
  from allocation_totals
  where abs(allocated - received) > 0.0000001
),
duplicate_ids as (
  select tenant_id, receipt ->> 'id' as payment_id,
    'Duplicate payment receipt ID in workspace JSON' as issue
  from receipts
  group by tenant_id, receipt ->> 'id'
  having count(*) > 1
),
bank_match_issues as (
  select b.tenant_id, b.matched_collection_id as payment_id,
    'Matched bank row has no matching workspace receipt' as issue
  from public.bank_statement_rows b
  where b.status = 'Matched'
    and not exists (
      select 1
      from workspaces w
      cross join lateral jsonb_array_elements(w.collections) r(value)
      where w.tenant_id = b.tenant_id and r.value ->> 'id' = b.matched_collection_id
    )
)
select tenant_id, payment_id, issue from register_issues
union all
select tenant_id, payment_id, issue from receipt_issues
union all
select tenant_id, payment_id, issue from allocation_issues
union all
select tenant_id, payment_id, issue from total_issues
union all
select tenant_id, payment_id, issue from duplicate_ids
union all
select tenant_id, payment_id, issue from bank_match_issues
order by tenant_id, payment_id nulls first, issue;
 then 'Receipt amount is not a positive two-decimal value'
      when (receipt ->> 'received') ~ '^[0-9]+([.][0-9]{1,2})?      when coalesce(receipt ->> 'receivedDate', '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}([T].*)?$' then 'Receipt date is missing or invalid'
      when coalesce(receipt ->> 'paymentMethod', '') not in ('Bank Transfer', 'UPI', 'Cheque', 'Cash', 'Other') then 'Payment method is unsupported'
      when receipt ->> 'paymentMethod' in ('Bank Transfer', 'UPI', 'Cheque')
        and nullif(trim(receipt ->> 'paymentReference'), '') is null then 'Payment reference is required for the selected method'
      when nullif(receipt ->> 'voidedAt', '') is not null
        and (nullif(receipt ->> 'voidedBy', '') is null or char_length(trim(coalesce(receipt ->> 'voidReason', ''))) not between 8 and 500)
        then 'Voided receipt lacks actor or a valid reason'
    end as issue
  from receipts
  where nullif(trim(receipt ->> 'id'), '') is null
     or coalesce(receipt ->> 'received', '') !~ '^[0-9]+([.][0-9]{1,2})?$'
     or coalesce(receipt ->> 'receivedDate', '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}([T].*)?$'
     or coalesce(receipt ->> 'paymentMethod', '') not in ('Bank Transfer', 'UPI', 'Cheque', 'Cash', 'Other')
     or (receipt ->> 'paymentMethod' in ('Bank Transfer', 'UPI', 'Cheque') and nullif(trim(receipt ->> 'paymentReference'), '') is null)
     or (nullif(receipt ->> 'voidedAt', '') is not null
       and (nullif(receipt ->> 'voidedBy', '') is null or char_length(trim(coalesce(receipt ->> 'voidReason', ''))) not between 8 and 500))
),
allocation_input as (
  select
    r.tenant_id,
    r.invoices,
    r.receipt,
    a.value as allocation,
    jsonb_typeof(r.receipt -> 'allocations') = 'array' as is_split
  from receipts r
  cross join lateral jsonb_array_elements(
    case when jsonb_typeof(r.receipt -> 'allocations') = 'array'
      then r.receipt -> 'allocations'
      else jsonb_build_array(jsonb_build_object(
        'invoiceId', r.receipt ->> 'invoiceId',
        'invoice', r.receipt ->> 'invoice',
        'amount', r.receipt ->> 'received'
      ))
    end
  ) a(value)
),
resolved_allocations as (
  select
    a.tenant_id,
    a.receipt ->> 'id' as payment_id,
    a.receipt,
    a.allocation,
    a.is_split,
    case
      when a.is_split then nullif(trim(a.allocation ->> 'invoiceId'), '')
      else coalesce(
        nullif(trim(a.allocation ->> 'invoiceId'), ''),
        (select min(i.value ->> 'id')
         from jsonb_array_elements(a.invoices) i(value)
         where trim(coalesce(i.value ->> 'invoice', '')) = trim(coalesce(a.allocation ->> 'invoice', '')))
      )
    end as invoice_id,
    (select count(*) from jsonb_array_elements(a.invoices) i(value)
     where i.value ->> 'id' = case
       when a.is_split then nullif(trim(a.allocation ->> 'invoiceId'), '')
       else coalesce(
         nullif(trim(a.allocation ->> 'invoiceId'), ''),
         (select min(j.value ->> 'id')
          from jsonb_array_elements(a.invoices) j(value)
          where trim(coalesce(j.value ->> 'invoice', '')) = trim(coalesce(a.allocation ->> 'invoice', '')))
       )
     end) as invoice_id_count,
    (select value from jsonb_array_elements(a.invoices) i(value)
     where i.value ->> 'id' = case
       when a.is_split then nullif(trim(a.allocation ->> 'invoiceId'), '')
       else coalesce(
         nullif(trim(a.allocation ->> 'invoiceId'), ''),
         (select min(j.value ->> 'id')
          from jsonb_array_elements(a.invoices) j(value)
          where trim(coalesce(j.value ->> 'invoice', '')) = trim(coalesce(a.allocation ->> 'invoice', '')))
       )
     end limit 1) as invoice
  from allocation_input a
),
allocation_issues as (
  select tenant_id, payment_id,
    case
      when invoice_id is null or invoice_id_count <> 1 then 'Allocation does not resolve to exactly one tenant invoice'
      when coalesce(allocation ->> 'amount', '') !~ '^[0-9]+([.][0-9]{1,2})?$' then 'Allocation amount is not a positive two-decimal value'
      when (allocation ->> 'amount')::numeric <= 0 then 'Allocation amount must be positive'
      when invoice is null then 'Allocation invoice snapshot is missing'
      when nullif(allocation ->> 'invoice', '') is not null
        and trim(allocation ->> 'invoice') <> trim(coalesce(invoice ->> 'invoice', '')) then 'Allocation invoice number differs from the linked invoice'
      when lower(trim(coalesce(receipt ->> 'client', ''))) <> lower(trim(coalesce(invoice ->> 'client', ''))) then 'Payment client differs from the linked invoice client'
      when upper(trim(coalesce(receipt ->> 'currency', invoice ->> 'currency', ''))) <> upper(trim(coalesce(invoice ->> 'currency', ''))) then 'Payment currency differs from the linked invoice currency'
    end as issue
  from resolved_allocations
  where invoice_id is null or invoice_id_count <> 1
     or coalesce(allocation ->> 'amount', '') !~ '^[0-9]+([.][0-9]{1,2})?$'
     or ((allocation ->> 'amount') ~ '^[0-9]+([.][0-9]{1,2})?$' and (allocation ->> 'amount')::numeric <= 0)
     or invoice is null
     or (nullif(allocation ->> 'invoice', '') is not null and trim(allocation ->> 'invoice') <> trim(coalesce(invoice ->> 'invoice', '')))
     or lower(trim(coalesce(receipt ->> 'client', ''))) <> lower(trim(coalesce(invoice ->> 'client', '')))
     or upper(trim(coalesce(receipt ->> 'currency', invoice ->> 'currency', ''))) <> upper(trim(coalesce(invoice ->> 'currency', '')))
),
allocation_totals as (
  select tenant_id, payment_id,
    sum((allocation ->> 'amount')::numeric) as allocated,
    max((receipt ->> 'received')::numeric) as received
  from resolved_allocations
  where coalesce(allocation ->> 'amount', '') ~ '^[0-9]+([.][0-9]{1,2})?$'
  group by tenant_id, payment_id
),
total_issues as (
  select tenant_id, payment_id, 'Allocation total does not equal the payment receipt amount' as issue
  from allocation_totals
  where abs(allocated - received) > 0.0000001
),
duplicate_ids as (
  select tenant_id, receipt ->> 'id' as payment_id,
    'Duplicate payment receipt ID in workspace JSON' as issue
  from receipts
  group by tenant_id, receipt ->> 'id'
  having count(*) > 1
),
bank_match_issues as (
  select b.tenant_id, b.matched_collection_id as payment_id,
    'Matched bank row has no matching workspace receipt' as issue
  from public.bank_statement_rows b
  where b.status = 'Matched'
    and not exists (
      select 1
      from workspaces w
      cross join lateral jsonb_array_elements(w.collections) r(value)
      where w.tenant_id = b.tenant_id and r.value ->> 'id' = b.matched_collection_id
    )
)
select tenant_id, payment_id, issue from register_issues
union all
select tenant_id, payment_id, issue from receipt_issues
union all
select tenant_id, payment_id, issue from allocation_issues
union all
select tenant_id, payment_id, issue from total_issues
union all
select tenant_id, payment_id, issue from duplicate_ids
union all
select tenant_id, payment_id, issue from bank_match_issues
order by tenant_id, payment_id nulls first, issue;
 and (receipt ->> 'received')::numeric <= 0 then 'Receipt amount must be positive'
      when jsonb_typeof(receipt -> 'allocations') = 'array' and (jsonb_array_length(receipt -> 'allocations') < 1 or jsonb_array_length(receipt -> 'allocations') > 50) then 'Split payment must contain between one and 50 allocations'
      when jsonb_typeof(receipt -> 'allocations') = 'array' and (coalesce(receipt ->> 'amount', '') !~ '^[0-9]+([.][0-9]{1,2})?      when coalesce(receipt ->> 'receivedDate', '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}([T].*)?$' then 'Receipt date is missing or invalid'
      when coalesce(receipt ->> 'paymentMethod', '') not in ('Bank Transfer', 'UPI', 'Cheque', 'Cash', 'Other') then 'Payment method is unsupported'
      when receipt ->> 'paymentMethod' in ('Bank Transfer', 'UPI', 'Cheque')
        and nullif(trim(receipt ->> 'paymentReference'), '') is null then 'Payment reference is required for the selected method'
      when nullif(receipt ->> 'voidedAt', '') is not null
        and (nullif(receipt ->> 'voidedBy', '') is null or char_length(trim(coalesce(receipt ->> 'voidReason', ''))) not between 8 and 500)
        then 'Voided receipt lacks actor or a valid reason'
    end as issue
  from receipts
  where nullif(trim(receipt ->> 'id'), '') is null
     or coalesce(receipt ->> 'received', '') !~ '^[0-9]+([.][0-9]{1,2})?$'
     or coalesce(receipt ->> 'receivedDate', '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}([T].*)?$'
     or coalesce(receipt ->> 'paymentMethod', '') not in ('Bank Transfer', 'UPI', 'Cheque', 'Cash', 'Other')
     or (receipt ->> 'paymentMethod' in ('Bank Transfer', 'UPI', 'Cheque') and nullif(trim(receipt ->> 'paymentReference'), '') is null)
     or (nullif(receipt ->> 'voidedAt', '') is not null
       and (nullif(receipt ->> 'voidedBy', '') is null or char_length(trim(coalesce(receipt ->> 'voidReason', ''))) not between 8 and 500))
),
allocation_input as (
  select
    r.tenant_id,
    r.invoices,
    r.receipt,
    a.value as allocation,
    jsonb_typeof(r.receipt -> 'allocations') = 'array' as is_split
  from receipts r
  cross join lateral jsonb_array_elements(
    case when jsonb_typeof(r.receipt -> 'allocations') = 'array'
      then r.receipt -> 'allocations'
      else jsonb_build_array(jsonb_build_object(
        'invoiceId', r.receipt ->> 'invoiceId',
        'invoice', r.receipt ->> 'invoice',
        'amount', r.receipt ->> 'received'
      ))
    end
  ) a(value)
),
resolved_allocations as (
  select
    a.tenant_id,
    a.receipt ->> 'id' as payment_id,
    a.receipt,
    a.allocation,
    a.is_split,
    case
      when a.is_split then nullif(trim(a.allocation ->> 'invoiceId'), '')
      else coalesce(
        nullif(trim(a.allocation ->> 'invoiceId'), ''),
        (select min(i.value ->> 'id')
         from jsonb_array_elements(a.invoices) i(value)
         where trim(coalesce(i.value ->> 'invoice', '')) = trim(coalesce(a.allocation ->> 'invoice', '')))
      )
    end as invoice_id,
    (select count(*) from jsonb_array_elements(a.invoices) i(value)
     where i.value ->> 'id' = case
       when a.is_split then nullif(trim(a.allocation ->> 'invoiceId'), '')
       else coalesce(
         nullif(trim(a.allocation ->> 'invoiceId'), ''),
         (select min(j.value ->> 'id')
          from jsonb_array_elements(a.invoices) j(value)
          where trim(coalesce(j.value ->> 'invoice', '')) = trim(coalesce(a.allocation ->> 'invoice', '')))
       )
     end) as invoice_id_count,
    (select value from jsonb_array_elements(a.invoices) i(value)
     where i.value ->> 'id' = case
       when a.is_split then nullif(trim(a.allocation ->> 'invoiceId'), '')
       else coalesce(
         nullif(trim(a.allocation ->> 'invoiceId'), ''),
         (select min(j.value ->> 'id')
          from jsonb_array_elements(a.invoices) j(value)
          where trim(coalesce(j.value ->> 'invoice', '')) = trim(coalesce(a.allocation ->> 'invoice', '')))
       )
     end limit 1) as invoice
  from allocation_input a
),
allocation_issues as (
  select tenant_id, payment_id,
    case
      when invoice_id is null or invoice_id_count <> 1 then 'Allocation does not resolve to exactly one tenant invoice'
      when coalesce(allocation ->> 'amount', '') !~ '^[0-9]+([.][0-9]{1,2})?$' then 'Allocation amount is not a positive two-decimal value'
      when (allocation ->> 'amount')::numeric <= 0 then 'Allocation amount must be positive'
      when invoice is null then 'Allocation invoice snapshot is missing'
      when nullif(allocation ->> 'invoice', '') is not null
        and trim(allocation ->> 'invoice') <> trim(coalesce(invoice ->> 'invoice', '')) then 'Allocation invoice number differs from the linked invoice'
      when lower(trim(coalesce(receipt ->> 'client', ''))) <> lower(trim(coalesce(invoice ->> 'client', ''))) then 'Payment client differs from the linked invoice client'
      when upper(trim(coalesce(receipt ->> 'currency', invoice ->> 'currency', ''))) <> upper(trim(coalesce(invoice ->> 'currency', ''))) then 'Payment currency differs from the linked invoice currency'
    end as issue
  from resolved_allocations
  where invoice_id is null or invoice_id_count <> 1
     or coalesce(allocation ->> 'amount', '') !~ '^[0-9]+([.][0-9]{1,2})?$'
     or ((allocation ->> 'amount') ~ '^[0-9]+([.][0-9]{1,2})?$' and (allocation ->> 'amount')::numeric <= 0)
     or invoice is null
     or (nullif(allocation ->> 'invoice', '') is not null and trim(allocation ->> 'invoice') <> trim(coalesce(invoice ->> 'invoice', '')))
     or lower(trim(coalesce(receipt ->> 'client', ''))) <> lower(trim(coalesce(invoice ->> 'client', '')))
     or upper(trim(coalesce(receipt ->> 'currency', invoice ->> 'currency', ''))) <> upper(trim(coalesce(invoice ->> 'currency', '')))
),
allocation_totals as (
  select tenant_id, payment_id,
    sum((allocation ->> 'amount')::numeric) as allocated,
    max((receipt ->> 'received')::numeric) as received
  from resolved_allocations
  where coalesce(allocation ->> 'amount', '') ~ '^[0-9]+([.][0-9]{1,2})?$'
  group by tenant_id, payment_id
),
total_issues as (
  select tenant_id, payment_id, 'Allocation total does not equal the payment receipt amount' as issue
  from allocation_totals
  where abs(allocated - received) > 0.0000001
),
duplicate_ids as (
  select tenant_id, receipt ->> 'id' as payment_id,
    'Duplicate payment receipt ID in workspace JSON' as issue
  from receipts
  group by tenant_id, receipt ->> 'id'
  having count(*) > 1
),
bank_match_issues as (
  select b.tenant_id, b.matched_collection_id as payment_id,
    'Matched bank row has no matching workspace receipt' as issue
  from public.bank_statement_rows b
  where b.status = 'Matched'
    and not exists (
      select 1
      from workspaces w
      cross join lateral jsonb_array_elements(w.collections) r(value)
      where w.tenant_id = b.tenant_id and r.value ->> 'id' = b.matched_collection_id
    )
)
select tenant_id, payment_id, issue from register_issues
union all
select tenant_id, payment_id, issue from receipt_issues
union all
select tenant_id, payment_id, issue from allocation_issues
union all
select tenant_id, payment_id, issue from total_issues
union all
select tenant_id, payment_id, issue from duplicate_ids
union all
select tenant_id, payment_id, issue from bank_match_issues
order by tenant_id, payment_id nulls first, issue;
 or abs((receipt ->> 'amount')::numeric - (receipt ->> 'received')::numeric) > 0.0000001) then 'Split payment amount does not equal its receipt total'
      when coalesce(receipt ->> 'receivedDate', '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}([T].*)?$' then 'Receipt date is missing or invalid'
      when coalesce(receipt ->> 'paymentMethod', '') not in ('Bank Transfer', 'UPI', 'Cheque', 'Cash', 'Other') then 'Payment method is unsupported'
      when receipt ->> 'paymentMethod' in ('Bank Transfer', 'UPI', 'Cheque')
        and nullif(trim(receipt ->> 'paymentReference'), '') is null then 'Payment reference is required for the selected method'
      when nullif(receipt ->> 'voidedAt', '') is not null
        and (nullif(receipt ->> 'voidedBy', '') is null or char_length(trim(coalesce(receipt ->> 'voidReason', ''))) not between 8 and 500)
        then 'Voided receipt lacks actor or a valid reason'
    end as issue
  from receipts
  where nullif(trim(receipt ->> 'id'), '') is null
     or coalesce(receipt ->> 'received', '') !~ '^[0-9]+([.][0-9]{1,2})?$'
     or coalesce(receipt ->> 'receivedDate', '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}([T].*)?$'
     or coalesce(receipt ->> 'paymentMethod', '') not in ('Bank Transfer', 'UPI', 'Cheque', 'Cash', 'Other')
     or (receipt ->> 'paymentMethod' in ('Bank Transfer', 'UPI', 'Cheque') and nullif(trim(receipt ->> 'paymentReference'), '') is null)
     or (nullif(receipt ->> 'voidedAt', '') is not null
       and (nullif(receipt ->> 'voidedBy', '') is null or char_length(trim(coalesce(receipt ->> 'voidReason', ''))) not between 8 and 500))
),
allocation_input as (
  select
    r.tenant_id,
    r.invoices,
    r.receipt,
    a.value as allocation,
    jsonb_typeof(r.receipt -> 'allocations') = 'array' as is_split
  from receipts r
  cross join lateral jsonb_array_elements(
    case when jsonb_typeof(r.receipt -> 'allocations') = 'array'
      then r.receipt -> 'allocations'
      else jsonb_build_array(jsonb_build_object(
        'invoiceId', r.receipt ->> 'invoiceId',
        'invoice', r.receipt ->> 'invoice',
        'amount', r.receipt ->> 'received'
      ))
    end
  ) a(value)
),
resolved_allocations as (
  select
    a.tenant_id,
    a.receipt ->> 'id' as payment_id,
    a.receipt,
    a.allocation,
    a.is_split,
    case
      when a.is_split then nullif(trim(a.allocation ->> 'invoiceId'), '')
      else coalesce(
        nullif(trim(a.allocation ->> 'invoiceId'), ''),
        (select min(i.value ->> 'id')
         from jsonb_array_elements(a.invoices) i(value)
         where trim(coalesce(i.value ->> 'invoice', '')) = trim(coalesce(a.allocation ->> 'invoice', '')))
      )
    end as invoice_id,
    (select count(*) from jsonb_array_elements(a.invoices) i(value)
     where i.value ->> 'id' = case
       when a.is_split then nullif(trim(a.allocation ->> 'invoiceId'), '')
       else coalesce(
         nullif(trim(a.allocation ->> 'invoiceId'), ''),
         (select min(j.value ->> 'id')
          from jsonb_array_elements(a.invoices) j(value)
          where trim(coalesce(j.value ->> 'invoice', '')) = trim(coalesce(a.allocation ->> 'invoice', '')))
       )
     end) as invoice_id_count,
    (select value from jsonb_array_elements(a.invoices) i(value)
     where i.value ->> 'id' = case
       when a.is_split then nullif(trim(a.allocation ->> 'invoiceId'), '')
       else coalesce(
         nullif(trim(a.allocation ->> 'invoiceId'), ''),
         (select min(j.value ->> 'id')
          from jsonb_array_elements(a.invoices) j(value)
          where trim(coalesce(j.value ->> 'invoice', '')) = trim(coalesce(a.allocation ->> 'invoice', '')))
       )
     end limit 1) as invoice
  from allocation_input a
),
allocation_issues as (
  select tenant_id, payment_id,
    case
      when invoice_id is null or invoice_id_count <> 1 then 'Allocation does not resolve to exactly one tenant invoice'
      when coalesce(allocation ->> 'amount', '') !~ '^[0-9]+([.][0-9]{1,2})?$' then 'Allocation amount is not a positive two-decimal value'
      when (allocation ->> 'amount')::numeric <= 0 then 'Allocation amount must be positive'
      when invoice is null then 'Allocation invoice snapshot is missing'
      when nullif(allocation ->> 'invoice', '') is not null
        and trim(allocation ->> 'invoice') <> trim(coalesce(invoice ->> 'invoice', '')) then 'Allocation invoice number differs from the linked invoice'
      when lower(trim(coalesce(receipt ->> 'client', ''))) <> lower(trim(coalesce(invoice ->> 'client', ''))) then 'Payment client differs from the linked invoice client'
      when upper(trim(coalesce(receipt ->> 'currency', invoice ->> 'currency', ''))) <> upper(trim(coalesce(invoice ->> 'currency', ''))) then 'Payment currency differs from the linked invoice currency'
    end as issue
  from resolved_allocations
  where invoice_id is null or invoice_id_count <> 1
     or coalesce(allocation ->> 'amount', '') !~ '^[0-9]+([.][0-9]{1,2})?$'
     or ((allocation ->> 'amount') ~ '^[0-9]+([.][0-9]{1,2})?$' and (allocation ->> 'amount')::numeric <= 0)
     or invoice is null
     or (nullif(allocation ->> 'invoice', '') is not null and trim(allocation ->> 'invoice') <> trim(coalesce(invoice ->> 'invoice', '')))
     or lower(trim(coalesce(receipt ->> 'client', ''))) <> lower(trim(coalesce(invoice ->> 'client', '')))
     or upper(trim(coalesce(receipt ->> 'currency', invoice ->> 'currency', ''))) <> upper(trim(coalesce(invoice ->> 'currency', '')))
),
allocation_totals as (
  select tenant_id, payment_id,
    sum((allocation ->> 'amount')::numeric) as allocated,
    max((receipt ->> 'received')::numeric) as received
  from resolved_allocations
  where coalesce(allocation ->> 'amount', '') ~ '^[0-9]+([.][0-9]{1,2})?$'
  group by tenant_id, payment_id
),
total_issues as (
  select tenant_id, payment_id, 'Allocation total does not equal the payment receipt amount' as issue
  from allocation_totals
  where abs(allocated - received) > 0.0000001
),
duplicate_ids as (
  select tenant_id, receipt ->> 'id' as payment_id,
    'Duplicate payment receipt ID in workspace JSON' as issue
  from receipts
  group by tenant_id, receipt ->> 'id'
  having count(*) > 1
),
bank_match_issues as (
  select b.tenant_id, b.matched_collection_id as payment_id,
    'Matched bank row has no matching workspace receipt' as issue
  from public.bank_statement_rows b
  where b.status = 'Matched'
    and not exists (
      select 1
      from workspaces w
      cross join lateral jsonb_array_elements(w.collections) r(value)
      where w.tenant_id = b.tenant_id and r.value ->> 'id' = b.matched_collection_id
    )
)
select tenant_id, payment_id, issue from register_issues
union all
select tenant_id, payment_id, issue from receipt_issues
union all
select tenant_id, payment_id, issue from allocation_issues
union all
select tenant_id, payment_id, issue from total_issues
union all
select tenant_id, payment_id, issue from duplicate_ids
union all
select tenant_id, payment_id, issue from bank_match_issues
order by tenant_id, payment_id nulls first, issue;
 and (receipt ->> 'received')::numeric <= 0)
     or (jsonb_typeof(receipt -> 'allocations') = 'array' and (jsonb_array_length(receipt -> 'allocations') < 1 or jsonb_array_length(receipt -> 'allocations') > 50))
     or (jsonb_typeof(receipt -> 'allocations') = 'array' and (coalesce(receipt ->> 'amount', '') !~ '^[0-9]+([.][0-9]{1,2})?     or coalesce(receipt ->> 'receivedDate', '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}([T].*)?$'
     or coalesce(receipt ->> 'paymentMethod', '') not in ('Bank Transfer', 'UPI', 'Cheque', 'Cash', 'Other')
     or (receipt ->> 'paymentMethod' in ('Bank Transfer', 'UPI', 'Cheque') and nullif(trim(receipt ->> 'paymentReference'), '') is null)
     or (nullif(receipt ->> 'voidedAt', '') is not null
       and (nullif(receipt ->> 'voidedBy', '') is null or char_length(trim(coalesce(receipt ->> 'voidReason', ''))) not between 8 and 500))
),
allocation_input as (
  select
    r.tenant_id,
    r.invoices,
    r.receipt,
    a.value as allocation,
    jsonb_typeof(r.receipt -> 'allocations') = 'array' as is_split
  from receipts r
  cross join lateral jsonb_array_elements(
    case when jsonb_typeof(r.receipt -> 'allocations') = 'array'
      then r.receipt -> 'allocations'
      else jsonb_build_array(jsonb_build_object(
        'invoiceId', r.receipt ->> 'invoiceId',
        'invoice', r.receipt ->> 'invoice',
        'amount', r.receipt ->> 'received'
      ))
    end
  ) a(value)
),
resolved_allocations as (
  select
    a.tenant_id,
    a.receipt ->> 'id' as payment_id,
    a.receipt,
    a.allocation,
    a.is_split,
    case
      when a.is_split then nullif(trim(a.allocation ->> 'invoiceId'), '')
      else coalesce(
        nullif(trim(a.allocation ->> 'invoiceId'), ''),
        (select min(i.value ->> 'id')
         from jsonb_array_elements(a.invoices) i(value)
         where trim(coalesce(i.value ->> 'invoice', '')) = trim(coalesce(a.allocation ->> 'invoice', '')))
      )
    end as invoice_id,
    (select count(*) from jsonb_array_elements(a.invoices) i(value)
     where i.value ->> 'id' = case
       when a.is_split then nullif(trim(a.allocation ->> 'invoiceId'), '')
       else coalesce(
         nullif(trim(a.allocation ->> 'invoiceId'), ''),
         (select min(j.value ->> 'id')
          from jsonb_array_elements(a.invoices) j(value)
          where trim(coalesce(j.value ->> 'invoice', '')) = trim(coalesce(a.allocation ->> 'invoice', '')))
       )
     end) as invoice_id_count,
    (select value from jsonb_array_elements(a.invoices) i(value)
     where i.value ->> 'id' = case
       when a.is_split then nullif(trim(a.allocation ->> 'invoiceId'), '')
       else coalesce(
         nullif(trim(a.allocation ->> 'invoiceId'), ''),
         (select min(j.value ->> 'id')
          from jsonb_array_elements(a.invoices) j(value)
          where trim(coalesce(j.value ->> 'invoice', '')) = trim(coalesce(a.allocation ->> 'invoice', '')))
       )
     end limit 1) as invoice
  from allocation_input a
),
allocation_issues as (
  select tenant_id, payment_id,
    case
      when invoice_id is null or invoice_id_count <> 1 then 'Allocation does not resolve to exactly one tenant invoice'
      when coalesce(allocation ->> 'amount', '') !~ '^[0-9]+([.][0-9]{1,2})?$' then 'Allocation amount is not a positive two-decimal value'
      when (allocation ->> 'amount')::numeric <= 0 then 'Allocation amount must be positive'
      when invoice is null then 'Allocation invoice snapshot is missing'
      when nullif(allocation ->> 'invoice', '') is not null
        and trim(allocation ->> 'invoice') <> trim(coalesce(invoice ->> 'invoice', '')) then 'Allocation invoice number differs from the linked invoice'
      when lower(trim(coalesce(receipt ->> 'client', ''))) <> lower(trim(coalesce(invoice ->> 'client', ''))) then 'Payment client differs from the linked invoice client'
      when upper(trim(coalesce(receipt ->> 'currency', invoice ->> 'currency', ''))) <> upper(trim(coalesce(invoice ->> 'currency', ''))) then 'Payment currency differs from the linked invoice currency'
    end as issue
  from resolved_allocations
  where invoice_id is null or invoice_id_count <> 1
     or coalesce(allocation ->> 'amount', '') !~ '^[0-9]+([.][0-9]{1,2})?$'
     or ((allocation ->> 'amount') ~ '^[0-9]+([.][0-9]{1,2})?$' and (allocation ->> 'amount')::numeric <= 0)
     or invoice is null
     or (nullif(allocation ->> 'invoice', '') is not null and trim(allocation ->> 'invoice') <> trim(coalesce(invoice ->> 'invoice', '')))
     or lower(trim(coalesce(receipt ->> 'client', ''))) <> lower(trim(coalesce(invoice ->> 'client', '')))
     or upper(trim(coalesce(receipt ->> 'currency', invoice ->> 'currency', ''))) <> upper(trim(coalesce(invoice ->> 'currency', '')))
),
allocation_totals as (
  select tenant_id, payment_id,
    sum((allocation ->> 'amount')::numeric) as allocated,
    max((receipt ->> 'received')::numeric) as received
  from resolved_allocations
  where coalesce(allocation ->> 'amount', '') ~ '^[0-9]+([.][0-9]{1,2})?$'
  group by tenant_id, payment_id
),
total_issues as (
  select tenant_id, payment_id, 'Allocation total does not equal the payment receipt amount' as issue
  from allocation_totals
  where abs(allocated - received) > 0.0000001
),
duplicate_ids as (
  select tenant_id, receipt ->> 'id' as payment_id,
    'Duplicate payment receipt ID in workspace JSON' as issue
  from receipts
  group by tenant_id, receipt ->> 'id'
  having count(*) > 1
),
bank_match_issues as (
  select b.tenant_id, b.matched_collection_id as payment_id,
    'Matched bank row has no matching workspace receipt' as issue
  from public.bank_statement_rows b
  where b.status = 'Matched'
    and not exists (
      select 1
      from workspaces w
      cross join lateral jsonb_array_elements(w.collections) r(value)
      where w.tenant_id = b.tenant_id and r.value ->> 'id' = b.matched_collection_id
    )
)
select tenant_id, payment_id, issue from register_issues
union all
select tenant_id, payment_id, issue from receipt_issues
union all
select tenant_id, payment_id, issue from allocation_issues
union all
select tenant_id, payment_id, issue from total_issues
union all
select tenant_id, payment_id, issue from duplicate_ids
union all
select tenant_id, payment_id, issue from bank_match_issues
order by tenant_id, payment_id nulls first, issue;
 then 'Receipt amount is not a positive two-decimal value'
      when (receipt ->> 'received') ~ '^[0-9]+([.][0-9]{1,2})?      when coalesce(receipt ->> 'receivedDate', '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}([T].*)?$' then 'Receipt date is missing or invalid'
      when coalesce(receipt ->> 'paymentMethod', '') not in ('Bank Transfer', 'UPI', 'Cheque', 'Cash', 'Other') then 'Payment method is unsupported'
      when receipt ->> 'paymentMethod' in ('Bank Transfer', 'UPI', 'Cheque')
        and nullif(trim(receipt ->> 'paymentReference'), '') is null then 'Payment reference is required for the selected method'
      when nullif(receipt ->> 'voidedAt', '') is not null
        and (nullif(receipt ->> 'voidedBy', '') is null or char_length(trim(coalesce(receipt ->> 'voidReason', ''))) not between 8 and 500)
        then 'Voided receipt lacks actor or a valid reason'
    end as issue
  from receipts
  where nullif(trim(receipt ->> 'id'), '') is null
     or coalesce(receipt ->> 'received', '') !~ '^[0-9]+([.][0-9]{1,2})?$'
     or coalesce(receipt ->> 'receivedDate', '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}([T].*)?$'
     or coalesce(receipt ->> 'paymentMethod', '') not in ('Bank Transfer', 'UPI', 'Cheque', 'Cash', 'Other')
     or (receipt ->> 'paymentMethod' in ('Bank Transfer', 'UPI', 'Cheque') and nullif(trim(receipt ->> 'paymentReference'), '') is null)
     or (nullif(receipt ->> 'voidedAt', '') is not null
       and (nullif(receipt ->> 'voidedBy', '') is null or char_length(trim(coalesce(receipt ->> 'voidReason', ''))) not between 8 and 500))
),
allocation_input as (
  select
    r.tenant_id,
    r.invoices,
    r.receipt,
    a.value as allocation,
    jsonb_typeof(r.receipt -> 'allocations') = 'array' as is_split
  from receipts r
  cross join lateral jsonb_array_elements(
    case when jsonb_typeof(r.receipt -> 'allocations') = 'array'
      then r.receipt -> 'allocations'
      else jsonb_build_array(jsonb_build_object(
        'invoiceId', r.receipt ->> 'invoiceId',
        'invoice', r.receipt ->> 'invoice',
        'amount', r.receipt ->> 'received'
      ))
    end
  ) a(value)
),
resolved_allocations as (
  select
    a.tenant_id,
    a.receipt ->> 'id' as payment_id,
    a.receipt,
    a.allocation,
    a.is_split,
    case
      when a.is_split then nullif(trim(a.allocation ->> 'invoiceId'), '')
      else coalesce(
        nullif(trim(a.allocation ->> 'invoiceId'), ''),
        (select min(i.value ->> 'id')
         from jsonb_array_elements(a.invoices) i(value)
         where trim(coalesce(i.value ->> 'invoice', '')) = trim(coalesce(a.allocation ->> 'invoice', '')))
      )
    end as invoice_id,
    (select count(*) from jsonb_array_elements(a.invoices) i(value)
     where i.value ->> 'id' = case
       when a.is_split then nullif(trim(a.allocation ->> 'invoiceId'), '')
       else coalesce(
         nullif(trim(a.allocation ->> 'invoiceId'), ''),
         (select min(j.value ->> 'id')
          from jsonb_array_elements(a.invoices) j(value)
          where trim(coalesce(j.value ->> 'invoice', '')) = trim(coalesce(a.allocation ->> 'invoice', '')))
       )
     end) as invoice_id_count,
    (select value from jsonb_array_elements(a.invoices) i(value)
     where i.value ->> 'id' = case
       when a.is_split then nullif(trim(a.allocation ->> 'invoiceId'), '')
       else coalesce(
         nullif(trim(a.allocation ->> 'invoiceId'), ''),
         (select min(j.value ->> 'id')
          from jsonb_array_elements(a.invoices) j(value)
          where trim(coalesce(j.value ->> 'invoice', '')) = trim(coalesce(a.allocation ->> 'invoice', '')))
       )
     end limit 1) as invoice
  from allocation_input a
),
allocation_issues as (
  select tenant_id, payment_id,
    case
      when invoice_id is null or invoice_id_count <> 1 then 'Allocation does not resolve to exactly one tenant invoice'
      when coalesce(allocation ->> 'amount', '') !~ '^[0-9]+([.][0-9]{1,2})?$' then 'Allocation amount is not a positive two-decimal value'
      when (allocation ->> 'amount')::numeric <= 0 then 'Allocation amount must be positive'
      when invoice is null then 'Allocation invoice snapshot is missing'
      when nullif(allocation ->> 'invoice', '') is not null
        and trim(allocation ->> 'invoice') <> trim(coalesce(invoice ->> 'invoice', '')) then 'Allocation invoice number differs from the linked invoice'
      when lower(trim(coalesce(receipt ->> 'client', ''))) <> lower(trim(coalesce(invoice ->> 'client', ''))) then 'Payment client differs from the linked invoice client'
      when upper(trim(coalesce(receipt ->> 'currency', invoice ->> 'currency', ''))) <> upper(trim(coalesce(invoice ->> 'currency', ''))) then 'Payment currency differs from the linked invoice currency'
    end as issue
  from resolved_allocations
  where invoice_id is null or invoice_id_count <> 1
     or coalesce(allocation ->> 'amount', '') !~ '^[0-9]+([.][0-9]{1,2})?$'
     or ((allocation ->> 'amount') ~ '^[0-9]+([.][0-9]{1,2})?$' and (allocation ->> 'amount')::numeric <= 0)
     or invoice is null
     or (nullif(allocation ->> 'invoice', '') is not null and trim(allocation ->> 'invoice') <> trim(coalesce(invoice ->> 'invoice', '')))
     or lower(trim(coalesce(receipt ->> 'client', ''))) <> lower(trim(coalesce(invoice ->> 'client', '')))
     or upper(trim(coalesce(receipt ->> 'currency', invoice ->> 'currency', ''))) <> upper(trim(coalesce(invoice ->> 'currency', '')))
),
allocation_totals as (
  select tenant_id, payment_id,
    sum((allocation ->> 'amount')::numeric) as allocated,
    max((receipt ->> 'received')::numeric) as received
  from resolved_allocations
  where coalesce(allocation ->> 'amount', '') ~ '^[0-9]+([.][0-9]{1,2})?$'
  group by tenant_id, payment_id
),
total_issues as (
  select tenant_id, payment_id, 'Allocation total does not equal the payment receipt amount' as issue
  from allocation_totals
  where abs(allocated - received) > 0.0000001
),
duplicate_ids as (
  select tenant_id, receipt ->> 'id' as payment_id,
    'Duplicate payment receipt ID in workspace JSON' as issue
  from receipts
  group by tenant_id, receipt ->> 'id'
  having count(*) > 1
),
bank_match_issues as (
  select b.tenant_id, b.matched_collection_id as payment_id,
    'Matched bank row has no matching workspace receipt' as issue
  from public.bank_statement_rows b
  where b.status = 'Matched'
    and not exists (
      select 1
      from workspaces w
      cross join lateral jsonb_array_elements(w.collections) r(value)
      where w.tenant_id = b.tenant_id and r.value ->> 'id' = b.matched_collection_id
    )
)
select tenant_id, payment_id, issue from register_issues
union all
select tenant_id, payment_id, issue from receipt_issues
union all
select tenant_id, payment_id, issue from allocation_issues
union all
select tenant_id, payment_id, issue from total_issues
union all
select tenant_id, payment_id, issue from duplicate_ids
union all
select tenant_id, payment_id, issue from bank_match_issues
order by tenant_id, payment_id nulls first, issue;
 and (receipt ->> 'received')::numeric <= 0 then 'Receipt amount must be positive'
      when jsonb_typeof(receipt -> 'allocations') = 'array' and (jsonb_array_length(receipt -> 'allocations') < 1 or jsonb_array_length(receipt -> 'allocations') > 50) then 'Split payment must contain between one and 50 allocations'
      when jsonb_typeof(receipt -> 'allocations') = 'array' and (coalesce(receipt ->> 'amount', '') !~ '^[0-9]+([.][0-9]{1,2})?      when coalesce(receipt ->> 'receivedDate', '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}([T].*)?$' then 'Receipt date is missing or invalid'
      when coalesce(receipt ->> 'paymentMethod', '') not in ('Bank Transfer', 'UPI', 'Cheque', 'Cash', 'Other') then 'Payment method is unsupported'
      when receipt ->> 'paymentMethod' in ('Bank Transfer', 'UPI', 'Cheque')
        and nullif(trim(receipt ->> 'paymentReference'), '') is null then 'Payment reference is required for the selected method'
      when nullif(receipt ->> 'voidedAt', '') is not null
        and (nullif(receipt ->> 'voidedBy', '') is null or char_length(trim(coalesce(receipt ->> 'voidReason', ''))) not between 8 and 500)
        then 'Voided receipt lacks actor or a valid reason'
    end as issue
  from receipts
  where nullif(trim(receipt ->> 'id'), '') is null
     or coalesce(receipt ->> 'received', '') !~ '^[0-9]+([.][0-9]{1,2})?$'
     or coalesce(receipt ->> 'receivedDate', '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}([T].*)?$'
     or coalesce(receipt ->> 'paymentMethod', '') not in ('Bank Transfer', 'UPI', 'Cheque', 'Cash', 'Other')
     or (receipt ->> 'paymentMethod' in ('Bank Transfer', 'UPI', 'Cheque') and nullif(trim(receipt ->> 'paymentReference'), '') is null)
     or (nullif(receipt ->> 'voidedAt', '') is not null
       and (nullif(receipt ->> 'voidedBy', '') is null or char_length(trim(coalesce(receipt ->> 'voidReason', ''))) not between 8 and 500))
),
allocation_input as (
  select
    r.tenant_id,
    r.invoices,
    r.receipt,
    a.value as allocation,
    jsonb_typeof(r.receipt -> 'allocations') = 'array' as is_split
  from receipts r
  cross join lateral jsonb_array_elements(
    case when jsonb_typeof(r.receipt -> 'allocations') = 'array'
      then r.receipt -> 'allocations'
      else jsonb_build_array(jsonb_build_object(
        'invoiceId', r.receipt ->> 'invoiceId',
        'invoice', r.receipt ->> 'invoice',
        'amount', r.receipt ->> 'received'
      ))
    end
  ) a(value)
),
resolved_allocations as (
  select
    a.tenant_id,
    a.receipt ->> 'id' as payment_id,
    a.receipt,
    a.allocation,
    a.is_split,
    case
      when a.is_split then nullif(trim(a.allocation ->> 'invoiceId'), '')
      else coalesce(
        nullif(trim(a.allocation ->> 'invoiceId'), ''),
        (select min(i.value ->> 'id')
         from jsonb_array_elements(a.invoices) i(value)
         where trim(coalesce(i.value ->> 'invoice', '')) = trim(coalesce(a.allocation ->> 'invoice', '')))
      )
    end as invoice_id,
    (select count(*) from jsonb_array_elements(a.invoices) i(value)
     where i.value ->> 'id' = case
       when a.is_split then nullif(trim(a.allocation ->> 'invoiceId'), '')
       else coalesce(
         nullif(trim(a.allocation ->> 'invoiceId'), ''),
         (select min(j.value ->> 'id')
          from jsonb_array_elements(a.invoices) j(value)
          where trim(coalesce(j.value ->> 'invoice', '')) = trim(coalesce(a.allocation ->> 'invoice', '')))
       )
     end) as invoice_id_count,
    (select value from jsonb_array_elements(a.invoices) i(value)
     where i.value ->> 'id' = case
       when a.is_split then nullif(trim(a.allocation ->> 'invoiceId'), '')
       else coalesce(
         nullif(trim(a.allocation ->> 'invoiceId'), ''),
         (select min(j.value ->> 'id')
          from jsonb_array_elements(a.invoices) j(value)
          where trim(coalesce(j.value ->> 'invoice', '')) = trim(coalesce(a.allocation ->> 'invoice', '')))
       )
     end limit 1) as invoice
  from allocation_input a
),
allocation_issues as (
  select tenant_id, payment_id,
    case
      when invoice_id is null or invoice_id_count <> 1 then 'Allocation does not resolve to exactly one tenant invoice'
      when coalesce(allocation ->> 'amount', '') !~ '^[0-9]+([.][0-9]{1,2})?$' then 'Allocation amount is not a positive two-decimal value'
      when (allocation ->> 'amount')::numeric <= 0 then 'Allocation amount must be positive'
      when invoice is null then 'Allocation invoice snapshot is missing'
      when nullif(allocation ->> 'invoice', '') is not null
        and trim(allocation ->> 'invoice') <> trim(coalesce(invoice ->> 'invoice', '')) then 'Allocation invoice number differs from the linked invoice'
      when lower(trim(coalesce(receipt ->> 'client', ''))) <> lower(trim(coalesce(invoice ->> 'client', ''))) then 'Payment client differs from the linked invoice client'
      when upper(trim(coalesce(receipt ->> 'currency', invoice ->> 'currency', ''))) <> upper(trim(coalesce(invoice ->> 'currency', ''))) then 'Payment currency differs from the linked invoice currency'
    end as issue
  from resolved_allocations
  where invoice_id is null or invoice_id_count <> 1
     or coalesce(allocation ->> 'amount', '') !~ '^[0-9]+([.][0-9]{1,2})?$'
     or ((allocation ->> 'amount') ~ '^[0-9]+([.][0-9]{1,2})?$' and (allocation ->> 'amount')::numeric <= 0)
     or invoice is null
     or (nullif(allocation ->> 'invoice', '') is not null and trim(allocation ->> 'invoice') <> trim(coalesce(invoice ->> 'invoice', '')))
     or lower(trim(coalesce(receipt ->> 'client', ''))) <> lower(trim(coalesce(invoice ->> 'client', '')))
     or upper(trim(coalesce(receipt ->> 'currency', invoice ->> 'currency', ''))) <> upper(trim(coalesce(invoice ->> 'currency', '')))
),
allocation_totals as (
  select tenant_id, payment_id,
    sum((allocation ->> 'amount')::numeric) as allocated,
    max((receipt ->> 'received')::numeric) as received
  from resolved_allocations
  where coalesce(allocation ->> 'amount', '') ~ '^[0-9]+([.][0-9]{1,2})?$'
  group by tenant_id, payment_id
),
total_issues as (
  select tenant_id, payment_id, 'Allocation total does not equal the payment receipt amount' as issue
  from allocation_totals
  where abs(allocated - received) > 0.0000001
),
duplicate_ids as (
  select tenant_id, receipt ->> 'id' as payment_id,
    'Duplicate payment receipt ID in workspace JSON' as issue
  from receipts
  group by tenant_id, receipt ->> 'id'
  having count(*) > 1
),
bank_match_issues as (
  select b.tenant_id, b.matched_collection_id as payment_id,
    'Matched bank row has no matching workspace receipt' as issue
  from public.bank_statement_rows b
  where b.status = 'Matched'
    and not exists (
      select 1
      from workspaces w
      cross join lateral jsonb_array_elements(w.collections) r(value)
      where w.tenant_id = b.tenant_id and r.value ->> 'id' = b.matched_collection_id
    )
)
select tenant_id, payment_id, issue from register_issues
union all
select tenant_id, payment_id, issue from receipt_issues
union all
select tenant_id, payment_id, issue from allocation_issues
union all
select tenant_id, payment_id, issue from total_issues
union all
select tenant_id, payment_id, issue from duplicate_ids
union all
select tenant_id, payment_id, issue from bank_match_issues
order by tenant_id, payment_id nulls first, issue;
 or abs((receipt ->> 'amount')::numeric - (receipt ->> 'received')::numeric) > 0.0000001) then 'Split payment amount does not equal its receipt total'
      when coalesce(receipt ->> 'receivedDate', '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}([T].*)?$' then 'Receipt date is missing or invalid'
      when coalesce(receipt ->> 'paymentMethod', '') not in ('Bank Transfer', 'UPI', 'Cheque', 'Cash', 'Other') then 'Payment method is unsupported'
      when receipt ->> 'paymentMethod' in ('Bank Transfer', 'UPI', 'Cheque')
        and nullif(trim(receipt ->> 'paymentReference'), '') is null then 'Payment reference is required for the selected method'
      when nullif(receipt ->> 'voidedAt', '') is not null
        and (nullif(receipt ->> 'voidedBy', '') is null or char_length(trim(coalesce(receipt ->> 'voidReason', ''))) not between 8 and 500)
        then 'Voided receipt lacks actor or a valid reason'
    end as issue
  from receipts
  where nullif(trim(receipt ->> 'id'), '') is null
     or coalesce(receipt ->> 'received', '') !~ '^[0-9]+([.][0-9]{1,2})?$'
     or coalesce(receipt ->> 'receivedDate', '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}([T].*)?$'
     or coalesce(receipt ->> 'paymentMethod', '') not in ('Bank Transfer', 'UPI', 'Cheque', 'Cash', 'Other')
     or (receipt ->> 'paymentMethod' in ('Bank Transfer', 'UPI', 'Cheque') and nullif(trim(receipt ->> 'paymentReference'), '') is null)
     or (nullif(receipt ->> 'voidedAt', '') is not null
       and (nullif(receipt ->> 'voidedBy', '') is null or char_length(trim(coalesce(receipt ->> 'voidReason', ''))) not between 8 and 500))
),
allocation_input as (
  select
    r.tenant_id,
    r.invoices,
    r.receipt,
    a.value as allocation,
    jsonb_typeof(r.receipt -> 'allocations') = 'array' as is_split
  from receipts r
  cross join lateral jsonb_array_elements(
    case when jsonb_typeof(r.receipt -> 'allocations') = 'array'
      then r.receipt -> 'allocations'
      else jsonb_build_array(jsonb_build_object(
        'invoiceId', r.receipt ->> 'invoiceId',
        'invoice', r.receipt ->> 'invoice',
        'amount', r.receipt ->> 'received'
      ))
    end
  ) a(value)
),
resolved_allocations as (
  select
    a.tenant_id,
    a.receipt ->> 'id' as payment_id,
    a.receipt,
    a.allocation,
    a.is_split,
    case
      when a.is_split then nullif(trim(a.allocation ->> 'invoiceId'), '')
      else coalesce(
        nullif(trim(a.allocation ->> 'invoiceId'), ''),
        (select min(i.value ->> 'id')
         from jsonb_array_elements(a.invoices) i(value)
         where trim(coalesce(i.value ->> 'invoice', '')) = trim(coalesce(a.allocation ->> 'invoice', '')))
      )
    end as invoice_id,
    (select count(*) from jsonb_array_elements(a.invoices) i(value)
     where i.value ->> 'id' = case
       when a.is_split then nullif(trim(a.allocation ->> 'invoiceId'), '')
       else coalesce(
         nullif(trim(a.allocation ->> 'invoiceId'), ''),
         (select min(j.value ->> 'id')
          from jsonb_array_elements(a.invoices) j(value)
          where trim(coalesce(j.value ->> 'invoice', '')) = trim(coalesce(a.allocation ->> 'invoice', '')))
       )
     end) as invoice_id_count,
    (select value from jsonb_array_elements(a.invoices) i(value)
     where i.value ->> 'id' = case
       when a.is_split then nullif(trim(a.allocation ->> 'invoiceId'), '')
       else coalesce(
         nullif(trim(a.allocation ->> 'invoiceId'), ''),
         (select min(j.value ->> 'id')
          from jsonb_array_elements(a.invoices) j(value)
          where trim(coalesce(j.value ->> 'invoice', '')) = trim(coalesce(a.allocation ->> 'invoice', '')))
       )
     end limit 1) as invoice
  from allocation_input a
),
allocation_issues as (
  select tenant_id, payment_id,
    case
      when invoice_id is null or invoice_id_count <> 1 then 'Allocation does not resolve to exactly one tenant invoice'
      when coalesce(allocation ->> 'amount', '') !~ '^[0-9]+([.][0-9]{1,2})?$' then 'Allocation amount is not a positive two-decimal value'
      when (allocation ->> 'amount')::numeric <= 0 then 'Allocation amount must be positive'
      when invoice is null then 'Allocation invoice snapshot is missing'
      when nullif(allocation ->> 'invoice', '') is not null
        and trim(allocation ->> 'invoice') <> trim(coalesce(invoice ->> 'invoice', '')) then 'Allocation invoice number differs from the linked invoice'
      when lower(trim(coalesce(receipt ->> 'client', ''))) <> lower(trim(coalesce(invoice ->> 'client', ''))) then 'Payment client differs from the linked invoice client'
      when upper(trim(coalesce(receipt ->> 'currency', invoice ->> 'currency', ''))) <> upper(trim(coalesce(invoice ->> 'currency', ''))) then 'Payment currency differs from the linked invoice currency'
    end as issue
  from resolved_allocations
  where invoice_id is null or invoice_id_count <> 1
     or coalesce(allocation ->> 'amount', '') !~ '^[0-9]+([.][0-9]{1,2})?$'
     or ((allocation ->> 'amount') ~ '^[0-9]+([.][0-9]{1,2})?$' and (allocation ->> 'amount')::numeric <= 0)
     or invoice is null
     or (nullif(allocation ->> 'invoice', '') is not null and trim(allocation ->> 'invoice') <> trim(coalesce(invoice ->> 'invoice', '')))
     or lower(trim(coalesce(receipt ->> 'client', ''))) <> lower(trim(coalesce(invoice ->> 'client', '')))
     or upper(trim(coalesce(receipt ->> 'currency', invoice ->> 'currency', ''))) <> upper(trim(coalesce(invoice ->> 'currency', '')))
),
allocation_totals as (
  select tenant_id, payment_id,
    sum((allocation ->> 'amount')::numeric) as allocated,
    max((receipt ->> 'received')::numeric) as received
  from resolved_allocations
  where coalesce(allocation ->> 'amount', '') ~ '^[0-9]+([.][0-9]{1,2})?$'
  group by tenant_id, payment_id
),
total_issues as (
  select tenant_id, payment_id, 'Allocation total does not equal the payment receipt amount' as issue
  from allocation_totals
  where abs(allocated - received) > 0.0000001
),
duplicate_ids as (
  select tenant_id, receipt ->> 'id' as payment_id,
    'Duplicate payment receipt ID in workspace JSON' as issue
  from receipts
  group by tenant_id, receipt ->> 'id'
  having count(*) > 1
),
bank_match_issues as (
  select b.tenant_id, b.matched_collection_id as payment_id,
    'Matched bank row has no matching workspace receipt' as issue
  from public.bank_statement_rows b
  where b.status = 'Matched'
    and not exists (
      select 1
      from workspaces w
      cross join lateral jsonb_array_elements(w.collections) r(value)
      where w.tenant_id = b.tenant_id and r.value ->> 'id' = b.matched_collection_id
    )
)
select tenant_id, payment_id, issue from register_issues
union all
select tenant_id, payment_id, issue from receipt_issues
union all
select tenant_id, payment_id, issue from allocation_issues
union all
select tenant_id, payment_id, issue from total_issues
union all
select tenant_id, payment_id, issue from duplicate_ids
union all
select tenant_id, payment_id, issue from bank_match_issues
order by tenant_id, payment_id nulls first, issue;
 or abs((receipt ->> 'amount')::numeric - (receipt ->> 'received')::numeric) > 0.0000001))
     or coalesce(receipt ->> 'receivedDate', '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}([T].*)?$'
     or coalesce(receipt ->> 'paymentMethod', '') not in ('Bank Transfer', 'UPI', 'Cheque', 'Cash', 'Other')
     or (receipt ->> 'paymentMethod' in ('Bank Transfer', 'UPI', 'Cheque') and nullif(trim(receipt ->> 'paymentReference'), '') is null)
     or (nullif(receipt ->> 'voidedAt', '') is not null
       and (nullif(receipt ->> 'voidedBy', '') is null or char_length(trim(coalesce(receipt ->> 'voidReason', ''))) not between 8 and 500))
),
allocation_input as (
  select
    r.tenant_id,
    r.invoices,
    r.receipt,
    a.value as allocation,
    jsonb_typeof(r.receipt -> 'allocations') = 'array' as is_split
  from receipts r
  cross join lateral jsonb_array_elements(
    case when jsonb_typeof(r.receipt -> 'allocations') = 'array'
      then r.receipt -> 'allocations'
      else jsonb_build_array(jsonb_build_object(
        'invoiceId', r.receipt ->> 'invoiceId',
        'invoice', r.receipt ->> 'invoice',
        'amount', r.receipt ->> 'received'
      ))
    end
  ) a(value)
),
resolved_allocations as (
  select
    a.tenant_id,
    a.receipt ->> 'id' as payment_id,
    a.receipt,
    a.allocation,
    a.is_split,
    case
      when a.is_split then nullif(trim(a.allocation ->> 'invoiceId'), '')
      else coalesce(
        nullif(trim(a.allocation ->> 'invoiceId'), ''),
        (select min(i.value ->> 'id')
         from jsonb_array_elements(a.invoices) i(value)
         where trim(coalesce(i.value ->> 'invoice', '')) = trim(coalesce(a.allocation ->> 'invoice', '')))
      )
    end as invoice_id,
    (select count(*) from jsonb_array_elements(a.invoices) i(value)
     where i.value ->> 'id' = case
       when a.is_split then nullif(trim(a.allocation ->> 'invoiceId'), '')
       else coalesce(
         nullif(trim(a.allocation ->> 'invoiceId'), ''),
         (select min(j.value ->> 'id')
          from jsonb_array_elements(a.invoices) j(value)
          where trim(coalesce(j.value ->> 'invoice', '')) = trim(coalesce(a.allocation ->> 'invoice', '')))
       )
     end) as invoice_id_count,
    (select value from jsonb_array_elements(a.invoices) i(value)
     where i.value ->> 'id' = case
       when a.is_split then nullif(trim(a.allocation ->> 'invoiceId'), '')
       else coalesce(
         nullif(trim(a.allocation ->> 'invoiceId'), ''),
         (select min(j.value ->> 'id')
          from jsonb_array_elements(a.invoices) j(value)
          where trim(coalesce(j.value ->> 'invoice', '')) = trim(coalesce(a.allocation ->> 'invoice', '')))
       )
     end limit 1) as invoice
  from allocation_input a
),
allocation_issues as (
  select tenant_id, payment_id,
    case
      when invoice_id is null or invoice_id_count <> 1 then 'Allocation does not resolve to exactly one tenant invoice'
      when coalesce(allocation ->> 'amount', '') !~ '^[0-9]+([.][0-9]{1,2})?$' then 'Allocation amount is not a positive two-decimal value'
      when (allocation ->> 'amount')::numeric <= 0 then 'Allocation amount must be positive'
      when invoice is null then 'Allocation invoice snapshot is missing'
      when nullif(allocation ->> 'invoice', '') is not null
        and trim(allocation ->> 'invoice') <> trim(coalesce(invoice ->> 'invoice', '')) then 'Allocation invoice number differs from the linked invoice'
      when lower(trim(coalesce(receipt ->> 'client', ''))) <> lower(trim(coalesce(invoice ->> 'client', ''))) then 'Payment client differs from the linked invoice client'
      when upper(trim(coalesce(receipt ->> 'currency', invoice ->> 'currency', ''))) <> upper(trim(coalesce(invoice ->> 'currency', ''))) then 'Payment currency differs from the linked invoice currency'
    end as issue
  from resolved_allocations
  where invoice_id is null or invoice_id_count <> 1
     or coalesce(allocation ->> 'amount', '') !~ '^[0-9]+([.][0-9]{1,2})?$'
     or ((allocation ->> 'amount') ~ '^[0-9]+([.][0-9]{1,2})?$' and (allocation ->> 'amount')::numeric <= 0)
     or invoice is null
     or (nullif(allocation ->> 'invoice', '') is not null and trim(allocation ->> 'invoice') <> trim(coalesce(invoice ->> 'invoice', '')))
     or lower(trim(coalesce(receipt ->> 'client', ''))) <> lower(trim(coalesce(invoice ->> 'client', '')))
     or upper(trim(coalesce(receipt ->> 'currency', invoice ->> 'currency', ''))) <> upper(trim(coalesce(invoice ->> 'currency', '')))
),
allocation_totals as (
  select tenant_id, payment_id,
    sum((allocation ->> 'amount')::numeric) as allocated,
    max((receipt ->> 'received')::numeric) as received
  from resolved_allocations
  where coalesce(allocation ->> 'amount', '') ~ '^[0-9]+([.][0-9]{1,2})?$'
  group by tenant_id, payment_id
),
total_issues as (
  select tenant_id, payment_id, 'Allocation total does not equal the payment receipt amount' as issue
  from allocation_totals
  where abs(allocated - received) > 0.0000001
),
duplicate_ids as (
  select tenant_id, receipt ->> 'id' as payment_id,
    'Duplicate payment receipt ID in workspace JSON' as issue
  from receipts
  group by tenant_id, receipt ->> 'id'
  having count(*) > 1
),
bank_match_issues as (
  select b.tenant_id, b.matched_collection_id as payment_id,
    'Matched bank row has no matching workspace receipt' as issue
  from public.bank_statement_rows b
  where b.status = 'Matched'
    and not exists (
      select 1
      from workspaces w
      cross join lateral jsonb_array_elements(w.collections) r(value)
      where w.tenant_id = b.tenant_id and r.value ->> 'id' = b.matched_collection_id
    )
)
select tenant_id, payment_id, issue from register_issues
union all
select tenant_id, payment_id, issue from receipt_issues
union all
select tenant_id, payment_id, issue from allocation_issues
union all
select tenant_id, payment_id, issue from total_issues
union all
select tenant_id, payment_id, issue from duplicate_ids
union all
select tenant_id, payment_id, issue from bank_match_issues
order by tenant_id, payment_id nulls first, issue;
 then 'Receipt amount is not a positive two-decimal value'
      when (receipt ->> 'received') ~ '^[0-9]+([.][0-9]{1,2})?      when coalesce(receipt ->> 'receivedDate', '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}([T].*)?$' then 'Receipt date is missing or invalid'
      when coalesce(receipt ->> 'paymentMethod', '') not in ('Bank Transfer', 'UPI', 'Cheque', 'Cash', 'Other') then 'Payment method is unsupported'
      when receipt ->> 'paymentMethod' in ('Bank Transfer', 'UPI', 'Cheque')
        and nullif(trim(receipt ->> 'paymentReference'), '') is null then 'Payment reference is required for the selected method'
      when nullif(receipt ->> 'voidedAt', '') is not null
        and (nullif(receipt ->> 'voidedBy', '') is null or char_length(trim(coalesce(receipt ->> 'voidReason', ''))) not between 8 and 500)
        then 'Voided receipt lacks actor or a valid reason'
    end as issue
  from receipts
  where nullif(trim(receipt ->> 'id'), '') is null
     or coalesce(receipt ->> 'received', '') !~ '^[0-9]+([.][0-9]{1,2})?$'
     or coalesce(receipt ->> 'receivedDate', '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}([T].*)?$'
     or coalesce(receipt ->> 'paymentMethod', '') not in ('Bank Transfer', 'UPI', 'Cheque', 'Cash', 'Other')
     or (receipt ->> 'paymentMethod' in ('Bank Transfer', 'UPI', 'Cheque') and nullif(trim(receipt ->> 'paymentReference'), '') is null)
     or (nullif(receipt ->> 'voidedAt', '') is not null
       and (nullif(receipt ->> 'voidedBy', '') is null or char_length(trim(coalesce(receipt ->> 'voidReason', ''))) not between 8 and 500))
),
allocation_input as (
  select
    r.tenant_id,
    r.invoices,
    r.receipt,
    a.value as allocation,
    jsonb_typeof(r.receipt -> 'allocations') = 'array' as is_split
  from receipts r
  cross join lateral jsonb_array_elements(
    case when jsonb_typeof(r.receipt -> 'allocations') = 'array'
      then r.receipt -> 'allocations'
      else jsonb_build_array(jsonb_build_object(
        'invoiceId', r.receipt ->> 'invoiceId',
        'invoice', r.receipt ->> 'invoice',
        'amount', r.receipt ->> 'received'
      ))
    end
  ) a(value)
),
resolved_allocations as (
  select
    a.tenant_id,
    a.receipt ->> 'id' as payment_id,
    a.receipt,
    a.allocation,
    a.is_split,
    case
      when a.is_split then nullif(trim(a.allocation ->> 'invoiceId'), '')
      else coalesce(
        nullif(trim(a.allocation ->> 'invoiceId'), ''),
        (select min(i.value ->> 'id')
         from jsonb_array_elements(a.invoices) i(value)
         where trim(coalesce(i.value ->> 'invoice', '')) = trim(coalesce(a.allocation ->> 'invoice', '')))
      )
    end as invoice_id,
    (select count(*) from jsonb_array_elements(a.invoices) i(value)
     where i.value ->> 'id' = case
       when a.is_split then nullif(trim(a.allocation ->> 'invoiceId'), '')
       else coalesce(
         nullif(trim(a.allocation ->> 'invoiceId'), ''),
         (select min(j.value ->> 'id')
          from jsonb_array_elements(a.invoices) j(value)
          where trim(coalesce(j.value ->> 'invoice', '')) = trim(coalesce(a.allocation ->> 'invoice', '')))
       )
     end) as invoice_id_count,
    (select value from jsonb_array_elements(a.invoices) i(value)
     where i.value ->> 'id' = case
       when a.is_split then nullif(trim(a.allocation ->> 'invoiceId'), '')
       else coalesce(
         nullif(trim(a.allocation ->> 'invoiceId'), ''),
         (select min(j.value ->> 'id')
          from jsonb_array_elements(a.invoices) j(value)
          where trim(coalesce(j.value ->> 'invoice', '')) = trim(coalesce(a.allocation ->> 'invoice', '')))
       )
     end limit 1) as invoice
  from allocation_input a
),
allocation_issues as (
  select tenant_id, payment_id,
    case
      when invoice_id is null or invoice_id_count <> 1 then 'Allocation does not resolve to exactly one tenant invoice'
      when coalesce(allocation ->> 'amount', '') !~ '^[0-9]+([.][0-9]{1,2})?$' then 'Allocation amount is not a positive two-decimal value'
      when (allocation ->> 'amount')::numeric <= 0 then 'Allocation amount must be positive'
      when invoice is null then 'Allocation invoice snapshot is missing'
      when nullif(allocation ->> 'invoice', '') is not null
        and trim(allocation ->> 'invoice') <> trim(coalesce(invoice ->> 'invoice', '')) then 'Allocation invoice number differs from the linked invoice'
      when lower(trim(coalesce(receipt ->> 'client', ''))) <> lower(trim(coalesce(invoice ->> 'client', ''))) then 'Payment client differs from the linked invoice client'
      when upper(trim(coalesce(receipt ->> 'currency', invoice ->> 'currency', ''))) <> upper(trim(coalesce(invoice ->> 'currency', ''))) then 'Payment currency differs from the linked invoice currency'
    end as issue
  from resolved_allocations
  where invoice_id is null or invoice_id_count <> 1
     or coalesce(allocation ->> 'amount', '') !~ '^[0-9]+([.][0-9]{1,2})?$'
     or ((allocation ->> 'amount') ~ '^[0-9]+([.][0-9]{1,2})?$' and (allocation ->> 'amount')::numeric <= 0)
     or invoice is null
     or (nullif(allocation ->> 'invoice', '') is not null and trim(allocation ->> 'invoice') <> trim(coalesce(invoice ->> 'invoice', '')))
     or lower(trim(coalesce(receipt ->> 'client', ''))) <> lower(trim(coalesce(invoice ->> 'client', '')))
     or upper(trim(coalesce(receipt ->> 'currency', invoice ->> 'currency', ''))) <> upper(trim(coalesce(invoice ->> 'currency', '')))
),
allocation_totals as (
  select tenant_id, payment_id,
    sum((allocation ->> 'amount')::numeric) as allocated,
    max((receipt ->> 'received')::numeric) as received
  from resolved_allocations
  where coalesce(allocation ->> 'amount', '') ~ '^[0-9]+([.][0-9]{1,2})?$'
  group by tenant_id, payment_id
),
total_issues as (
  select tenant_id, payment_id, 'Allocation total does not equal the payment receipt amount' as issue
  from allocation_totals
  where abs(allocated - received) > 0.0000001
),
duplicate_ids as (
  select tenant_id, receipt ->> 'id' as payment_id,
    'Duplicate payment receipt ID in workspace JSON' as issue
  from receipts
  group by tenant_id, receipt ->> 'id'
  having count(*) > 1
),
bank_match_issues as (
  select b.tenant_id, b.matched_collection_id as payment_id,
    'Matched bank row has no matching workspace receipt' as issue
  from public.bank_statement_rows b
  where b.status = 'Matched'
    and not exists (
      select 1
      from workspaces w
      cross join lateral jsonb_array_elements(w.collections) r(value)
      where w.tenant_id = b.tenant_id and r.value ->> 'id' = b.matched_collection_id
    )
)
select tenant_id, payment_id, issue from register_issues
union all
select tenant_id, payment_id, issue from receipt_issues
union all
select tenant_id, payment_id, issue from allocation_issues
union all
select tenant_id, payment_id, issue from total_issues
union all
select tenant_id, payment_id, issue from duplicate_ids
union all
select tenant_id, payment_id, issue from bank_match_issues
order by tenant_id, payment_id nulls first, issue;
 and (receipt ->> 'received')::numeric <= 0 then 'Receipt amount must be positive'
      when jsonb_typeof(receipt -> 'allocations') = 'array' and (jsonb_array_length(receipt -> 'allocations') < 1 or jsonb_array_length(receipt -> 'allocations') > 50) then 'Split payment must contain between one and 50 allocations'
      when jsonb_typeof(receipt -> 'allocations') = 'array' and (coalesce(receipt ->> 'amount', '') !~ '^[0-9]+([.][0-9]{1,2})?      when coalesce(receipt ->> 'receivedDate', '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}([T].*)?$' then 'Receipt date is missing or invalid'
      when coalesce(receipt ->> 'paymentMethod', '') not in ('Bank Transfer', 'UPI', 'Cheque', 'Cash', 'Other') then 'Payment method is unsupported'
      when receipt ->> 'paymentMethod' in ('Bank Transfer', 'UPI', 'Cheque')
        and nullif(trim(receipt ->> 'paymentReference'), '') is null then 'Payment reference is required for the selected method'
      when nullif(receipt ->> 'voidedAt', '') is not null
        and (nullif(receipt ->> 'voidedBy', '') is null or char_length(trim(coalesce(receipt ->> 'voidReason', ''))) not between 8 and 500)
        then 'Voided receipt lacks actor or a valid reason'
    end as issue
  from receipts
  where nullif(trim(receipt ->> 'id'), '') is null
     or coalesce(receipt ->> 'received', '') !~ '^[0-9]+([.][0-9]{1,2})?$'
     or coalesce(receipt ->> 'receivedDate', '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}([T].*)?$'
     or coalesce(receipt ->> 'paymentMethod', '') not in ('Bank Transfer', 'UPI', 'Cheque', 'Cash', 'Other')
     or (receipt ->> 'paymentMethod' in ('Bank Transfer', 'UPI', 'Cheque') and nullif(trim(receipt ->> 'paymentReference'), '') is null)
     or (nullif(receipt ->> 'voidedAt', '') is not null
       and (nullif(receipt ->> 'voidedBy', '') is null or char_length(trim(coalesce(receipt ->> 'voidReason', ''))) not between 8 and 500))
),
allocation_input as (
  select
    r.tenant_id,
    r.invoices,
    r.receipt,
    a.value as allocation,
    jsonb_typeof(r.receipt -> 'allocations') = 'array' as is_split
  from receipts r
  cross join lateral jsonb_array_elements(
    case when jsonb_typeof(r.receipt -> 'allocations') = 'array'
      then r.receipt -> 'allocations'
      else jsonb_build_array(jsonb_build_object(
        'invoiceId', r.receipt ->> 'invoiceId',
        'invoice', r.receipt ->> 'invoice',
        'amount', r.receipt ->> 'received'
      ))
    end
  ) a(value)
),
resolved_allocations as (
  select
    a.tenant_id,
    a.receipt ->> 'id' as payment_id,
    a.receipt,
    a.allocation,
    a.is_split,
    case
      when a.is_split then nullif(trim(a.allocation ->> 'invoiceId'), '')
      else coalesce(
        nullif(trim(a.allocation ->> 'invoiceId'), ''),
        (select min(i.value ->> 'id')
         from jsonb_array_elements(a.invoices) i(value)
         where trim(coalesce(i.value ->> 'invoice', '')) = trim(coalesce(a.allocation ->> 'invoice', '')))
      )
    end as invoice_id,
    (select count(*) from jsonb_array_elements(a.invoices) i(value)
     where i.value ->> 'id' = case
       when a.is_split then nullif(trim(a.allocation ->> 'invoiceId'), '')
       else coalesce(
         nullif(trim(a.allocation ->> 'invoiceId'), ''),
         (select min(j.value ->> 'id')
          from jsonb_array_elements(a.invoices) j(value)
          where trim(coalesce(j.value ->> 'invoice', '')) = trim(coalesce(a.allocation ->> 'invoice', '')))
       )
     end) as invoice_id_count,
    (select value from jsonb_array_elements(a.invoices) i(value)
     where i.value ->> 'id' = case
       when a.is_split then nullif(trim(a.allocation ->> 'invoiceId'), '')
       else coalesce(
         nullif(trim(a.allocation ->> 'invoiceId'), ''),
         (select min(j.value ->> 'id')
          from jsonb_array_elements(a.invoices) j(value)
          where trim(coalesce(j.value ->> 'invoice', '')) = trim(coalesce(a.allocation ->> 'invoice', '')))
       )
     end limit 1) as invoice
  from allocation_input a
),
allocation_issues as (
  select tenant_id, payment_id,
    case
      when invoice_id is null or invoice_id_count <> 1 then 'Allocation does not resolve to exactly one tenant invoice'
      when coalesce(allocation ->> 'amount', '') !~ '^[0-9]+([.][0-9]{1,2})?$' then 'Allocation amount is not a positive two-decimal value'
      when (allocation ->> 'amount')::numeric <= 0 then 'Allocation amount must be positive'
      when invoice is null then 'Allocation invoice snapshot is missing'
      when nullif(allocation ->> 'invoice', '') is not null
        and trim(allocation ->> 'invoice') <> trim(coalesce(invoice ->> 'invoice', '')) then 'Allocation invoice number differs from the linked invoice'
      when lower(trim(coalesce(receipt ->> 'client', ''))) <> lower(trim(coalesce(invoice ->> 'client', ''))) then 'Payment client differs from the linked invoice client'
      when upper(trim(coalesce(receipt ->> 'currency', invoice ->> 'currency', ''))) <> upper(trim(coalesce(invoice ->> 'currency', ''))) then 'Payment currency differs from the linked invoice currency'
    end as issue
  from resolved_allocations
  where invoice_id is null or invoice_id_count <> 1
     or coalesce(allocation ->> 'amount', '') !~ '^[0-9]+([.][0-9]{1,2})?$'
     or ((allocation ->> 'amount') ~ '^[0-9]+([.][0-9]{1,2})?$' and (allocation ->> 'amount')::numeric <= 0)
     or invoice is null
     or (nullif(allocation ->> 'invoice', '') is not null and trim(allocation ->> 'invoice') <> trim(coalesce(invoice ->> 'invoice', '')))
     or lower(trim(coalesce(receipt ->> 'client', ''))) <> lower(trim(coalesce(invoice ->> 'client', '')))
     or upper(trim(coalesce(receipt ->> 'currency', invoice ->> 'currency', ''))) <> upper(trim(coalesce(invoice ->> 'currency', '')))
),
allocation_totals as (
  select tenant_id, payment_id,
    sum((allocation ->> 'amount')::numeric) as allocated,
    max((receipt ->> 'received')::numeric) as received
  from resolved_allocations
  where coalesce(allocation ->> 'amount', '') ~ '^[0-9]+([.][0-9]{1,2})?$'
  group by tenant_id, payment_id
),
total_issues as (
  select tenant_id, payment_id, 'Allocation total does not equal the payment receipt amount' as issue
  from allocation_totals
  where abs(allocated - received) > 0.0000001
),
duplicate_ids as (
  select tenant_id, receipt ->> 'id' as payment_id,
    'Duplicate payment receipt ID in workspace JSON' as issue
  from receipts
  group by tenant_id, receipt ->> 'id'
  having count(*) > 1
),
bank_match_issues as (
  select b.tenant_id, b.matched_collection_id as payment_id,
    'Matched bank row has no matching workspace receipt' as issue
  from public.bank_statement_rows b
  where b.status = 'Matched'
    and not exists (
      select 1
      from workspaces w
      cross join lateral jsonb_array_elements(w.collections) r(value)
      where w.tenant_id = b.tenant_id and r.value ->> 'id' = b.matched_collection_id
    )
)
select tenant_id, payment_id, issue from register_issues
union all
select tenant_id, payment_id, issue from receipt_issues
union all
select tenant_id, payment_id, issue from allocation_issues
union all
select tenant_id, payment_id, issue from total_issues
union all
select tenant_id, payment_id, issue from duplicate_ids
union all
select tenant_id, payment_id, issue from bank_match_issues
order by tenant_id, payment_id nulls first, issue;
 or abs((receipt ->> 'amount')::numeric - (receipt ->> 'received')::numeric) > 0.0000001) then 'Split payment amount does not equal its receipt total'
      when coalesce(receipt ->> 'receivedDate', '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}([T].*)?$' then 'Receipt date is missing or invalid'
      when coalesce(receipt ->> 'paymentMethod', '') not in ('Bank Transfer', 'UPI', 'Cheque', 'Cash', 'Other') then 'Payment method is unsupported'
      when receipt ->> 'paymentMethod' in ('Bank Transfer', 'UPI', 'Cheque')
        and nullif(trim(receipt ->> 'paymentReference'), '') is null then 'Payment reference is required for the selected method'
      when nullif(receipt ->> 'voidedAt', '') is not null
        and (nullif(receipt ->> 'voidedBy', '') is null or char_length(trim(coalesce(receipt ->> 'voidReason', ''))) not between 8 and 500)
        then 'Voided receipt lacks actor or a valid reason'
    end as issue
  from receipts
  where nullif(trim(receipt ->> 'id'), '') is null
     or coalesce(receipt ->> 'received', '') !~ '^[0-9]+([.][0-9]{1,2})?$'
     or coalesce(receipt ->> 'receivedDate', '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}([T].*)?$'
     or coalesce(receipt ->> 'paymentMethod', '') not in ('Bank Transfer', 'UPI', 'Cheque', 'Cash', 'Other')
     or (receipt ->> 'paymentMethod' in ('Bank Transfer', 'UPI', 'Cheque') and nullif(trim(receipt ->> 'paymentReference'), '') is null)
     or (nullif(receipt ->> 'voidedAt', '') is not null
       and (nullif(receipt ->> 'voidedBy', '') is null or char_length(trim(coalesce(receipt ->> 'voidReason', ''))) not between 8 and 500))
),
allocation_input as (
  select
    r.tenant_id,
    r.invoices,
    r.receipt,
    a.value as allocation,
    jsonb_typeof(r.receipt -> 'allocations') = 'array' as is_split
  from receipts r
  cross join lateral jsonb_array_elements(
    case when jsonb_typeof(r.receipt -> 'allocations') = 'array'
      then r.receipt -> 'allocations'
      else jsonb_build_array(jsonb_build_object(
        'invoiceId', r.receipt ->> 'invoiceId',
        'invoice', r.receipt ->> 'invoice',
        'amount', r.receipt ->> 'received'
      ))
    end
  ) a(value)
),
resolved_allocations as (
  select
    a.tenant_id,
    a.receipt ->> 'id' as payment_id,
    a.receipt,
    a.allocation,
    a.is_split,
    case
      when a.is_split then nullif(trim(a.allocation ->> 'invoiceId'), '')
      else coalesce(
        nullif(trim(a.allocation ->> 'invoiceId'), ''),
        (select min(i.value ->> 'id')
         from jsonb_array_elements(a.invoices) i(value)
         where trim(coalesce(i.value ->> 'invoice', '')) = trim(coalesce(a.allocation ->> 'invoice', '')))
      )
    end as invoice_id,
    (select count(*) from jsonb_array_elements(a.invoices) i(value)
     where i.value ->> 'id' = case
       when a.is_split then nullif(trim(a.allocation ->> 'invoiceId'), '')
       else coalesce(
         nullif(trim(a.allocation ->> 'invoiceId'), ''),
         (select min(j.value ->> 'id')
          from jsonb_array_elements(a.invoices) j(value)
          where trim(coalesce(j.value ->> 'invoice', '')) = trim(coalesce(a.allocation ->> 'invoice', '')))
       )
     end) as invoice_id_count,
    (select value from jsonb_array_elements(a.invoices) i(value)
     where i.value ->> 'id' = case
       when a.is_split then nullif(trim(a.allocation ->> 'invoiceId'), '')
       else coalesce(
         nullif(trim(a.allocation ->> 'invoiceId'), ''),
         (select min(j.value ->> 'id')
          from jsonb_array_elements(a.invoices) j(value)
          where trim(coalesce(j.value ->> 'invoice', '')) = trim(coalesce(a.allocation ->> 'invoice', '')))
       )
     end limit 1) as invoice
  from allocation_input a
),
allocation_issues as (
  select tenant_id, payment_id,
    case
      when invoice_id is null or invoice_id_count <> 1 then 'Allocation does not resolve to exactly one tenant invoice'
      when coalesce(allocation ->> 'amount', '') !~ '^[0-9]+([.][0-9]{1,2})?$' then 'Allocation amount is not a positive two-decimal value'
      when (allocation ->> 'amount')::numeric <= 0 then 'Allocation amount must be positive'
      when invoice is null then 'Allocation invoice snapshot is missing'
      when nullif(allocation ->> 'invoice', '') is not null
        and trim(allocation ->> 'invoice') <> trim(coalesce(invoice ->> 'invoice', '')) then 'Allocation invoice number differs from the linked invoice'
      when lower(trim(coalesce(receipt ->> 'client', ''))) <> lower(trim(coalesce(invoice ->> 'client', ''))) then 'Payment client differs from the linked invoice client'
      when upper(trim(coalesce(receipt ->> 'currency', invoice ->> 'currency', ''))) <> upper(trim(coalesce(invoice ->> 'currency', ''))) then 'Payment currency differs from the linked invoice currency'
    end as issue
  from resolved_allocations
  where invoice_id is null or invoice_id_count <> 1
     or coalesce(allocation ->> 'amount', '') !~ '^[0-9]+([.][0-9]{1,2})?$'
     or ((allocation ->> 'amount') ~ '^[0-9]+([.][0-9]{1,2})?$' and (allocation ->> 'amount')::numeric <= 0)
     or invoice is null
     or (nullif(allocation ->> 'invoice', '') is not null and trim(allocation ->> 'invoice') <> trim(coalesce(invoice ->> 'invoice', '')))
     or lower(trim(coalesce(receipt ->> 'client', ''))) <> lower(trim(coalesce(invoice ->> 'client', '')))
     or upper(trim(coalesce(receipt ->> 'currency', invoice ->> 'currency', ''))) <> upper(trim(coalesce(invoice ->> 'currency', '')))
),
allocation_totals as (
  select tenant_id, payment_id,
    sum((allocation ->> 'amount')::numeric) as allocated,
    max((receipt ->> 'received')::numeric) as received
  from resolved_allocations
  where coalesce(allocation ->> 'amount', '') ~ '^[0-9]+([.][0-9]{1,2})?$'
  group by tenant_id, payment_id
),
total_issues as (
  select tenant_id, payment_id, 'Allocation total does not equal the payment receipt amount' as issue
  from allocation_totals
  where abs(allocated - received) > 0.0000001
),
duplicate_ids as (
  select tenant_id, receipt ->> 'id' as payment_id,
    'Duplicate payment receipt ID in workspace JSON' as issue
  from receipts
  group by tenant_id, receipt ->> 'id'
  having count(*) > 1
),
bank_match_issues as (
  select b.tenant_id, b.matched_collection_id as payment_id,
    'Matched bank row has no matching workspace receipt' as issue
  from public.bank_statement_rows b
  where b.status = 'Matched'
    and not exists (
      select 1
      from workspaces w
      cross join lateral jsonb_array_elements(w.collections) r(value)
      where w.tenant_id = b.tenant_id and r.value ->> 'id' = b.matched_collection_id
    )
)
select tenant_id, payment_id, issue from register_issues
union all
select tenant_id, payment_id, issue from receipt_issues
union all
select tenant_id, payment_id, issue from allocation_issues
union all
select tenant_id, payment_id, issue from total_issues
union all
select tenant_id, payment_id, issue from duplicate_ids
union all
select tenant_id, payment_id, issue from bank_match_issues
order by tenant_id, payment_id nulls first, issue;
