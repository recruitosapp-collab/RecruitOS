-- Read-only preflight for the normalized invoice/client finance cutover.
-- Run after the payment-allocation ledger prerequisites are present, only in a
-- disposable non-production PostgreSQL project. The result contains counts and
-- issue codes only; it does not return invoice or client names.

do $$
begin
  if to_regclass('public.workspace_stores') is null
     or to_regclass('public.payments') is null
     or to_regclass('public.payment_allocations') is null then
    raise exception 'Apply the prerequisite tenant, bank-statement and payment-ledger migrations in a disposable project before this preflight.';
  end if;
end;
$$;

with workspace_rows as (
  select
    tenant_id,
    payload,
    (
      jsonb_typeof(payload) = 'object'
      and jsonb_typeof(payload #> '{workspaceData,Invoices}') = 'array'
    ) as invoice_register_valid
  from public.workspace_stores
  where store_key = 'workspace'
),
invoice_rows as (
  select w.tenant_id, item.value
  from workspace_rows w
  cross join lateral jsonb_array_elements(
    case
      when w.invoice_register_valid
       and jsonb_array_length(w.payload #> '{workspaceData,Invoices}') <= 10000
        then w.payload #> '{workspaceData,Invoices}'
      else '[]'::jsonb
    end
  ) as item(value)
),
payment_counts as (
  select tenant_id, count(*) as row_count
  from public.payments
  group by tenant_id
),
payment_rows as (
  select p.*
  from public.payments p
  join payment_counts c on c.tenant_id = p.tenant_id
  where c.row_count <= 10000
),
allocation_counts as (
  select tenant_id, count(*) as row_count
  from public.payment_allocations
  group by tenant_id
),
allocation_rows as (
  select a.*
  from public.payment_allocations a
  join allocation_counts c on c.tenant_id = a.tenant_id
  where c.row_count <= 500000
),
invoice_values as (
  select
    tenant_id,
    value,
    nullif(trim(value ->> 'id'), '') as invoice_id,
    nullif(trim(value ->> 'invoice'), '') as invoice_number,
    nullif(trim(value ->> 'clientId'), '') as client_id,
    nullif(trim(value ->> 'client'), '') as client_name,
    upper(nullif(trim(value ->> 'currency'), '')) as currency,
    nullif(trim(value ->> 'status'), '') as status,
    nullif(trim(value ->> 'amount'), '') as amount_text,
    nullif(trim(value ->> 'subtotal'), '') as subtotal_text,
    nullif(trim(value ->> 'gstAmount'), '') as gst_text,
    nullif(trim(value ->> 'tdsAmount'), '') as tds_text
  from invoice_rows
),
duplicate_invoice_ids as (
  select tenant_id, invoice_id
  from invoice_values
  where invoice_id is not null
  group by tenant_id, invoice_id
  having count(*) > 1
),
duplicate_invoice_numbers as (
  select tenant_id, lower(invoice_number) as invoice_number
  from invoice_values
  where invoice_number is not null
  group by tenant_id, lower(invoice_number)
  having count(*) > 1
),
conflicting_client_names as (
  select tenant_id, client_id
  from invoice_values
  where client_id is not null and client_name is not null
  group by tenant_id, client_id
  having count(distinct lower(client_name)) > 1
),
allocation_totals as (
  select tenant_id, payment_id, sum(amount_minor)::numeric as allocated_minor, count(*) as allocation_count
  from allocation_rows
  group by tenant_id, payment_id
),
issue_rows as (
  select 'blocker'::text as severity, 'workspace_invoice_register_invalid'::text as code
  from workspace_rows where invoice_register_valid is not true

  union all
  select 'blocker', 'invoice_registry_record_limit_exceeded'
  from workspace_rows
  where invoice_register_valid
    and jsonb_array_length(payload #> '{workspaceData,Invoices}') > 10000

  union all
  select 'blocker', 'payment_registry_record_limit_exceeded'
  from payment_counts where row_count > 10000

  union all
  select 'blocker', 'payment_allocation_registry_record_limit_exceeded'
  from allocation_counts where row_count > 500000

  union all
  select 'blocker', 'invoice_id_missing_or_invalid'
  from invoice_values where invoice_id is null or char_length(invoice_id) > 120

  union all
  select 'blocker', 'invoice_id_duplicate'
  from duplicate_invoice_ids

  union all
  select 'blocker', 'invoice_number_missing_or_invalid'
  from invoice_values where invoice_number is null or char_length(invoice_number) > 120

  union all
  select 'blocker', 'invoice_number_duplicate'
  from duplicate_invoice_numbers

  union all
  select 'blocker', 'invoice_client_snapshot_missing'
  from invoice_values where client_name is null or char_length(client_name) > 200

  union all
  select 'warning', 'invoice_client_id_requires_manual_mapping'
  from invoice_values where client_id is null

  union all
  select 'blocker', 'client_id_conflicting_names'
  from conflicting_client_names

  union all
  select 'blocker', 'invoice_currency_invalid'
  from invoice_values where currency is null or currency !~ '^[A-Z]{3}$'

  union all
  select 'blocker', 'invoice_status_invalid'
  from invoice_values
  where status is null
     or status not in ('Draft', 'Pending Approval', 'Approved', 'Sent', 'Partially Paid', 'Paid', 'Overdue', 'Credited')

  union all
  select 'blocker', 'invoice_amount_invalid'
  from invoice_values
  where amount_text is null
     or length(amount_text) > 20
     or amount_text !~ '^-?(0|[1-9][0-9]*)(\.[0-9]{1,2})?$'
     or (case when amount_text ~ '^-?(0|[1-9][0-9]*)(\.[0-9]{1,2})?$' and length(amount_text) <= 20
              then amount_text::numeric < 0
              else false end)

  union all
  select 'blocker', 'issued_invoice_tax_snapshot_incomplete'
  from invoice_values
  where status in ('Sent', 'Partially Paid', 'Paid', 'Overdue', 'Credited')
    and (
      subtotal_text is null or subtotal_text !~ '^(0|[1-9][0-9]*)(\.[0-9]{1,2})?$'
      or gst_text is null or gst_text !~ '^(0|[1-9][0-9]*)(\.[0-9]{1,2})?$'
      or tds_text is null or tds_text !~ '^(0|[1-9][0-9]*)(\.[0-9]{1,2})?$'
    )

  union all
  select 'blocker', 'issued_invoice_amount_nonpositive'
  from invoice_values
  where status in ('Sent', 'Partially Paid', 'Paid', 'Overdue', 'Credited')
    and amount_text ~ '^(0|[1-9][0-9]*)(\.[0-9]{1,2})?$'
    and amount_text::numeric <= 0

  union all
  select 'blocker', 'allocation_invoice_missing'
  from allocation_rows a
  left join invoice_values i on i.tenant_id = a.tenant_id and i.invoice_id = a.invoice_id
  where i.invoice_id is null

  union all
  select 'blocker', 'allocation_invoice_number_mismatch'
  from allocation_rows a
  join invoice_values i on i.tenant_id = a.tenant_id and i.invoice_id = a.invoice_id
  where a.invoice_number_snapshot <> i.invoice_number

  union all
  select 'blocker', 'allocation_client_mismatch'
  from allocation_rows a
  join payment_rows p on p.tenant_id = a.tenant_id and p.payment_id = a.payment_id
  join invoice_values i on i.tenant_id = a.tenant_id and i.invoice_id = a.invoice_id
  where p.client_id is not null and i.client_id is not null and p.client_id <> i.client_id

  union all
  select 'blocker', 'allocation_currency_mismatch'
  from allocation_rows a
  join payment_rows p on p.tenant_id = a.tenant_id and p.payment_id = a.payment_id
  join invoice_values i on i.tenant_id = a.tenant_id and i.invoice_id = a.invoice_id
  where upper(p.currency) <> i.currency

  union all
  select 'blocker', 'payment_allocation_total_mismatch'
  from payment_rows p
  left join allocation_totals a on a.tenant_id = p.tenant_id and a.payment_id = p.payment_id
  where coalesce(a.allocated_minor, 0) <> p.amount_minor

  union all
  select 'blocker', 'payment_without_allocations'
  from payment_rows p
  left join allocation_totals a on a.tenant_id = p.tenant_id and a.payment_id = p.payment_id
  where coalesce(a.allocation_count, 0) = 0
)
select severity, code, count(*) as affected_records
from issue_rows
group by severity, code
order by case severity when 'blocker' then 1 when 'warning' then 2 else 3 end, code;
