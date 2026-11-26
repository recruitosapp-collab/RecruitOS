-- Read-only client identity preflight before the normalized Client CRM migration.
-- Run after the tenant workspace and payment allocation migrations, only in a
-- disposable non-production database. Output contains issue codes and counts only.

do $$
begin
  if to_regclass('public.workspace_stores') is null or to_regclass('public.payments') is null then
    raise exception 'Apply the tenant workspace and payment ledger migrations before client registry preflight.';
  end if;
end;
$$;

with workspace_rows as (
  select tenant_id, payload,
    jsonb_typeof(payload) = 'object' and jsonb_typeof(payload -> 'clients') = 'array' as client_register_valid,
    jsonb_typeof(payload #> '{workspaceData,Invoices}') = 'array' as invoice_register_valid
  from public.workspace_stores where store_key = 'workspace'
),
client_counts as (
  select tenant_id, jsonb_array_length(payload -> 'clients') as row_count
  from workspace_rows where client_register_valid
),
client_rows as (
  select w.tenant_id, item.value
  from workspace_rows w
  cross join lateral jsonb_array_elements(
    case when w.client_register_valid and jsonb_array_length(w.payload -> 'clients') <= 10000
      then w.payload -> 'clients' else '[]'::jsonb end
  ) item(value)
),
client_values as (
  select tenant_id, value,
    nullif(trim(value ->> 'id'), '') as client_id,
    nullif(trim(value ->> 'recordCode'), '') as client_code,
    nullif(trim(value ->> 'company'), '') as company_name,
    nullif(trim(value ->> 'status'), '') as client_status
  from client_rows
),
invoice_rows as (
  select w.tenant_id, item.value
  from workspace_rows w
  cross join lateral jsonb_array_elements(
    case when w.invoice_register_valid and jsonb_array_length(w.payload #> '{workspaceData,Invoices}') <= 10000
      then w.payload #> '{workspaceData,Invoices}' else '[]'::jsonb end
  ) item(value)
),
invoice_values as (
  select tenant_id, nullif(trim(value ->> 'clientId'), '') as client_id,
    nullif(trim(value ->> 'client'), '') as client_name
  from invoice_rows
),
duplicate_client_ids as (
  select tenant_id, client_id from client_values
  where client_id is not null group by tenant_id, client_id having count(*) > 1
),
duplicate_client_codes as (
  select tenant_id, lower(client_code) as client_code from client_values
  where client_code is not null group by tenant_id, lower(client_code) having count(*) > 1
),
payment_rows as (
  select tenant_id, client_id from public.payments where client_id is not null
),
issue_rows as (
  select 'blocker'::text as severity, 'workspace_client_register_invalid'::text as code
  from workspace_rows where client_register_valid is not true
  union all
  select 'blocker', 'client_registry_record_limit_exceeded' from client_counts where row_count > 10000
  union all
  select 'blocker', 'client_id_missing_or_invalid' from client_values where client_id is null or char_length(client_id) > 120
  union all
  select 'blocker', 'client_company_name_missing' from client_values where company_name is null or char_length(company_name) > 200
  union all
  select 'blocker', 'client_status_invalid' from client_values where client_status is null or client_status not in ('Lead', 'Active', 'Paused', 'Inactive')
  union all
  select 'blocker', 'client_id_duplicate' from duplicate_client_ids
  union all
  select 'blocker', 'client_code_duplicate' from duplicate_client_codes
  union all
  select 'warning', 'invoice_client_id_requires_manual_mapping' from invoice_values where client_id is null
  union all
  select 'blocker', 'invoice_client_reference_missing' from invoice_values i
  where i.client_id is not null and not exists (
    select 1 from client_values c where c.tenant_id = i.tenant_id and c.client_id = i.client_id
  )
  union all
  select 'blocker', 'invoice_client_snapshot_mismatch' from invoice_values i
  join client_values c on c.tenant_id = i.tenant_id and c.client_id = i.client_id
  where lower(coalesce(i.client_name, '')) <> lower(c.company_name)
  union all
  select 'blocker', 'payment_client_reference_missing' from payment_rows p
  where not exists (
    select 1 from client_values c where c.tenant_id = p.tenant_id and c.client_id = p.client_id
  )
)
select severity, code, count(*) as affected_records
from issue_rows
group by severity, code
order by case severity when 'blocker' then 1 when 'warning' then 2 else 3 end, code;
