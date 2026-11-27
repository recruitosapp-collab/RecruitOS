-- Read-only verification for the normalized SaaS invoice/payment registry.
-- Run only after the parent refund-ledger migration and this migration in a disposable DB.
-- Aggregate orphan counts only; no invoice/customer values are returned.

with expected_tables(object_name) as (
  values ('billing_invoices'::text), ('billing_payments'), ('billing_refund_accounts')
),
table_state as (
  select e.object_name, c.oid is not null as object_exists,
    coalesce(c.relrowsecurity, false) as rls_enabled,
    coalesce(c.relforcerowsecurity, false) as rls_forced,
    has_table_privilege('service_role', c.oid, 'SELECT') as service_select,
    has_table_privilege('anon', c.oid, 'SELECT') as anon_select,
    has_table_privilege('authenticated', c.oid, 'SELECT') as auth_select
  from expected_tables e
  left join pg_catalog.pg_namespace n on n.nspname = 'public'
  left join pg_catalog.pg_class c on c.relname = e.object_name and c.relnamespace = n.oid and c.relkind = 'r'
),
expected_constraints(object_name, table_name) as (
  values ('billing_payments_invoice_fk'::text, 'billing_payments'::text),
    ('billing_refund_accounts_invoice_fk', 'billing_refund_accounts'),
    ('billing_refund_accounts_payment_fk', 'billing_refund_accounts')
),
constraint_state as (
  select e.object_name, c.oid is not null as object_exists, coalesce(c.convalidated, false) as validated
  from expected_constraints e
  left join pg_catalog.pg_namespace n on n.nspname = 'public'
  left join pg_catalog.pg_class r on r.relname = e.table_name and r.relnamespace = n.oid
  left join pg_catalog.pg_constraint c on c.conname = e.object_name and c.conrelid = r.oid
),
expected_functions(object_name) as (
  values ('recruitos_register_billing_invoice'::text), ('recruitos_register_billing_payment')
),
function_state as (
  select e.object_name, p.oid is not null as object_exists, coalesce(p.prosecdef, false) as security_definer,
    array_to_string(p.proconfig, ', ') as configured_path,
    has_function_privilege('service_role', p.oid, 'EXECUTE') as service_execute,
    has_function_privilege('anon', p.oid, 'EXECUTE') as anon_execute,
    has_function_privilege('authenticated', p.oid, 'EXECUTE') as auth_execute
  from expected_functions e
  left join pg_catalog.pg_namespace n on n.nspname = 'public'
  left join pg_catalog.pg_proc p on p.proname = e.object_name and p.pronamespace = n.oid
),
expected_triggers(object_name, table_name) as (
  values ('billing_invoices_append_only'::text, 'billing_invoices'::text),
    ('billing_payments_append_only', 'billing_payments'),
    ('billing_refund_accounts_source_guard', 'billing_refund_accounts')
),
trigger_state as (
  select e.object_name, t.oid is not null as object_exists,
    case t.tgenabled when 'O' then 'enabled' when 'D' then 'disabled' else t.tgenabled::text end as trigger_status
  from expected_triggers e
  left join pg_catalog.pg_namespace n on n.nspname = 'public'
  left join pg_catalog.pg_class c on c.relname = e.table_name and c.relnamespace = n.oid
  left join pg_catalog.pg_trigger t on t.tgname = e.object_name and t.tgrelid = c.oid and not t.tgisinternal
),
orphan_counts as (
  select
    (select count(*) from public.billing_refund_accounts a
      left join public.billing_invoices i on i.tenant_id = a.tenant_id and i.id = a.invoice_id
      where i.id is null) as missing_invoice,
    (select count(*) from public.billing_refund_accounts a
      left join public.billing_payments p on p.tenant_id = a.tenant_id and p.invoice_id = a.invoice_id
        and p.payment_reference = a.payment_reference
      where p.payment_reference is null) as missing_payment,
    (select count(*) from public.billing_refund_accounts a
      join public.billing_payments p on p.tenant_id = a.tenant_id and p.invoice_id = a.invoice_id
        and p.payment_reference = a.payment_reference
      where a.currency is distinct from p.currency
        or a.paid_amount_paise is distinct from p.paid_amount_paise
        or a.gst_amount_paise is distinct from p.gst_amount_paise) as mismatched_snapshot
)
select 'table'::text as object_type, object_name,
  case when not object_exists then 'FAIL'
    when rls_enabled and rls_forced and service_select and not anon_select and not auth_select then 'PASS'
    else 'FAIL' end as status,
  'exists=' || object_exists || '; RLS=' || rls_enabled || '; forced=' || rls_forced as detail
from table_state
union all
select 'constraint', object_name,
  case when not object_exists then 'FAIL' when validated then 'PASS' else 'REVIEW' end,
  'exists=' || object_exists || '; validated=' || validated
from constraint_state
union all
select 'function', object_name,
  case when not object_exists then 'FAIL'
    when security_definer and configured_path like '%search_path=pg_catalog, pg_temp%'
      and service_execute and not anon_execute and not auth_execute then 'PASS'
    else 'FAIL' end,
  'exists=' || object_exists || '; definer=' || security_definer || '; path=' || coalesce(configured_path, 'unset')
from function_state
union all
select 'trigger', object_name,
  case when not object_exists then 'FAIL' when trigger_status = 'enabled' then 'PASS' else 'FAIL' end,
  'exists=' || object_exists || '; state=' || coalesce(trigger_status, 'missing')
from trigger_state
union all
select 'data', 'refund_accounts_missing_invoice', case when missing_invoice = 0 then 'PASS' else 'FAIL' end, 'count=' || missing_invoice
from orphan_counts
union all
select 'data', 'refund_accounts_missing_payment', case when missing_payment = 0 then 'PASS' else 'FAIL' end, 'count=' || missing_payment
from orphan_counts
union all
select 'data', 'refund_accounts_mismatched_snapshot', case when mismatched_snapshot = 0 then 'PASS' else 'FAIL' end, 'count=' || mismatched_snapshot
from orphan_counts
order by object_type, object_name
