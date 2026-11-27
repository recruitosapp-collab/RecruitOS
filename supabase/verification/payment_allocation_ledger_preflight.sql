-- Read-only legacy receipt preflight before the first normalized payment projection.
-- Run after the bank statement migration and before enabling the payment ledger.
-- Each result identifies a condition that would make the first atomic projection fail closed.

with workspaces as (
  select tenant_id,
    case when jsonb_typeof(payload #> '{workspaceData,Collections}') = 'array'
      then payload #> '{workspaceData,Collections}' else '[]'::jsonb end as collections,
    case when jsonb_typeof(payload #> '{workspaceData,Invoices}') = 'array'
      then payload #> '{workspaceData,Invoices}' else '[]'::jsonb end as invoices,
    jsonb_typeof(payload #> '{workspaceData,Collections}') as collections_type,
    jsonb_typeof(payload #> '{workspaceData,Invoices}') as invoices_type
  from public.workspace_stores where store_key = 'workspace'
),
receipts_raw as (
  select w.tenant_id, w.invoices, r.value as receipt
  from workspaces w cross join lateral jsonb_array_elements(w.collections) r(value)
),
receipts as (
  select *,
    case when coalesce(receipt ->> 'received', '') ~ '^[0-9]+([.][0-9]{1,2})?$'
      then (receipt ->> 'received')::numeric end as received_amount,
    case when coalesce(receipt ->> 'amount', '') ~ '^[0-9]+([.][0-9]{1,2})?$'
      then (receipt ->> 'amount')::numeric end as payment_amount,
    case when jsonb_typeof(receipt -> 'allocations') = 'array'
      then jsonb_array_length(receipt -> 'allocations') else 0 end as allocation_count
  from receipts_raw
),
allocations_raw as (
  select r.tenant_id, r.invoices, r.receipt, r.received_amount, a.value as allocation,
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
allocations as (
  select a.*,
    case when coalesce(allocation ->> 'amount', '') ~ '^[0-9]+([.][0-9]{1,2})?$'
      then (allocation ->> 'amount')::numeric end as allocation_amount,
    case when is_split then nullif(trim(allocation ->> 'invoiceId'), '')
      else coalesce(
        nullif(trim(allocation ->> 'invoiceId'), ''),
        (select min(i.value ->> 'id') from jsonb_array_elements(invoices) i(value)
         where trim(coalesce(i.value ->> 'invoice', '')) = trim(coalesce(allocation ->> 'invoice', '')))
      ) end as invoice_id,
    case when not is_split and nullif(trim(allocation ->> 'invoiceId'), '') is null
      then (select count(*) from jsonb_array_elements(invoices) i(value)
        where trim(coalesce(i.value ->> 'invoice', '')) = trim(coalesce(allocation ->> 'invoice', '')))
      else 1 end as invoice_number_matches
  from allocations_raw a
),
allocations_checked as (
  select a.*,
    (select count(*) from jsonb_array_elements(a.invoices) i(value)
     where i.value ->> 'id' = a.invoice_id) as invoice_id_matches
  from allocations a
),
issues as (
  select tenant_id, null::text as payment_id,
    'Collections or Invoices register is missing or is not an array' as issue
  from workspaces
  where collections_type is distinct from 'array' or invoices_type is distinct from 'array'

  union all
  select tenant_id, receipt ->> 'id',
    case
      when nullif(trim(receipt ->> 'id'), '') is null then 'Payment receipt ID is missing'
      when received_amount is null or received_amount <= 0 then 'Receipt amount must be positive with at most two decimals'
      when coalesce(receipt ->> 'receivedDate', '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}([T].*)?$' then 'Receipt date is missing or invalid'
      when coalesce(receipt ->> 'paymentMethod', '') not in ('Bank Transfer', 'UPI', 'Cheque', 'Cash', 'Other') then 'Payment method is unsupported'
      when receipt ->> 'paymentMethod' in ('Bank Transfer', 'UPI', 'Cheque')
        and nullif(trim(receipt ->> 'paymentReference'), '') is null then 'Payment reference is required for this method'
      when jsonb_typeof(receipt -> 'allocations') = 'array' and (allocation_count < 1 or allocation_count > 50)
        then 'Split payment must contain between one and 50 allocations'
      when jsonb_typeof(receipt -> 'allocations') = 'array'
        and (payment_amount is null or abs(payment_amount - received_amount) > 0.0000001)
        then 'Split payment amount does not equal its receipt total'
      when coalesce(receipt ->> 'status', '') = 'Voided'
        and (nullif(receipt ->> 'voidedAt', '') is null or nullif(receipt ->> 'voidedBy', '') is null
          or char_length(trim(coalesce(receipt ->> 'voidReason', ''))) not between 8 and 500)
        then 'Voided receipt lacks actor, timestamp or a valid reason'
    end
  from receipts
  where nullif(trim(receipt ->> 'id'), '') is null
     or received_amount is null or received_amount <= 0
     or coalesce(receipt ->> 'receivedDate', '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}([T].*)?$'
     or coalesce(receipt ->> 'paymentMethod', '') not in ('Bank Transfer', 'UPI', 'Cheque', 'Cash', 'Other')
     or (receipt ->> 'paymentMethod' in ('Bank Transfer', 'UPI', 'Cheque') and nullif(trim(receipt ->> 'paymentReference'), '') is null)
     or (jsonb_typeof(receipt -> 'allocations') = 'array' and (allocation_count < 1 or allocation_count > 50))
     or (jsonb_typeof(receipt -> 'allocations') = 'array' and (payment_amount is null or abs(payment_amount - received_amount) > 0.0000001))
     or (coalesce(receipt ->> 'status', '') = 'Voided'
       and (nullif(receipt ->> 'voidedAt', '') is null or nullif(receipt ->> 'voidedBy', '') is null
         or char_length(trim(coalesce(receipt ->> 'voidReason', ''))) not between 8 and 500))

  union all
  select tenant_id, receipt ->> 'id', 'Duplicate payment receipt ID in workspace JSON'
  from receipts
  group by tenant_id, receipt ->> 'id'
  having count(*) > 1

  union all
  select tenant_id, receipt ->> 'id', 'Allocation does not resolve to exactly one tenant invoice'
  from allocations_checked
  where invoice_id is null or invoice_id_matches <> 1 or invoice_number_matches <> 1

  union all
  select tenant_id, receipt ->> 'id', 'Allocation amount must be positive with at most two decimals'
  from allocations_checked
  where allocation_amount is null or allocation_amount <= 0

  union all
  select tenant_id, payment_id, 'Payment allocations do not sum to the receipt amount'
  from (
    select tenant_id, receipt ->> 'id' as payment_id,
      sum(coalesce(allocation_amount, 0)) as allocated,
      max(received_amount) as received
    from allocations_checked group by tenant_id, receipt ->> 'id'
  ) totals
  where abs(allocated - received) > 0.0000001

  union all
  select b.tenant_id, b.matched_collection_id, 'Matched bank row has no workspace receipt'
  from public.bank_statement_rows b
  where b.status = 'Matched'
    and not exists (
      select 1 from workspaces w
      cross join lateral jsonb_array_elements(w.collections) r(value)
      where w.tenant_id = b.tenant_id and r.value ->> 'id' = b.matched_collection_id
    )

  union all
  select b.tenant_id, b.matched_collection_id, 'Matched bank row references a voided payment receipt'
  from public.bank_statement_rows b
  join workspaces w on w.tenant_id = b.tenant_id
  cross join lateral jsonb_array_elements(w.collections) r(value)
  where b.status = 'Matched'
    and r.value ->> 'id' = b.matched_collection_id
    and (nullif(r.value ->> 'voidedAt', '') is not null or coalesce(r.value ->> 'status', '') = 'Voided')

  union all
  select e.tenant_id, e.collection_id, 'Bank statement event has no workspace receipt'
  from public.bank_statement_events e
  where nullif(e.collection_id, '') is not null
    and not exists (
      select 1 from workspaces w
      cross join lateral jsonb_array_elements(w.collections) r(value)
      where w.tenant_id = e.tenant_id and r.value ->> 'id' = e.collection_id
    )
)
select tenant_id, payment_id, issue
from issues
order by tenant_id, payment_id nulls first, issue;
