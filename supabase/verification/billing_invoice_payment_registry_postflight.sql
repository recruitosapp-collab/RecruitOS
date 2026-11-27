-- Read-only verification for the normalized SaaS invoice/payment registry.
-- Run only in a disposable non-production database after the parent refund migration.
-- Only aggregate orphan counts are read; no invoice/customer values are returned.

with table_state as (
  select c.relname as object_name, c.relrowsecurity as rls_enabled,
    c.relforcerowsecurity as rls_forced,
    has_table_privilege('service_role', c.oid, 'SELECT') as service_select,
    has_table_privilege('anon', c.oid, 'SELECT') as anon_select,
    has_table_privilege('authenticated', c.oid, 'SELECT') as auth_select
  from pg_catalog.pg_class c
  join pg_catalog.pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public'
    and c.relname in ('billing_invoices', 'billing_payments', 'billing_refund_accounts')
    and c.relkind = 'r'
),
constraint_state as (
  select conname as object_name, convalidated as validated
  from pg_catalog.pg_constraint
  where conname in ('billing_payments_invoice_fk', 'billing_refund_accounts_invoice_fk', 'billing_refund_accounts_payment_fk')
),
function_state as (
  select p.proname || '(' || pg_catalog.pg_get_function_identity_arguments(p.oid) || ')' as object_name,
    p.prosecdef as security_definer, array_to_string(p.proconfig, ', ') as configured_path,
    has_function_privilege('service_role', p.oid, 'EXECUTE') as service_execute,
    has_function_privilege('anon', p.oid, 'EXECUTE') as anon_execute,
    has_function_privilege('authenticated', p.oid, 'EXECUTE') as auth_execute
  from pg_catalog.pg_proc p
  join pg_catalog.pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and p.proname in ('recruitos_register_billing_invoice', 'recruitos_register_billing_payment')
),
trigger_state as (
  select t.tgname as object_name,
    case t.tgenabled when 'O' then 'enabled' when 'D' then 'disabled' else t.tgenabled::text end as trigger_status
  from pg_catalog.pg_trigger t
  join pg_catalog.pg_class c on c.oid = t.tgrelid
  join pg_catalog.pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public'
    and c.relname in ('billing_invoices', 'billing_payments', 'billing_refund_accounts')
    and not t.tgisinternal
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
  case when rls_enabled and rls_forced and service_select and not anon_select and not auth_select then 'PASS' else 'FAIL' end as status,
  'RLS=' || rls_enabled || '; forced=' || rls_forced || '; service_select=' || service_select as detail
from table_state
union all
select 'constraint', object_name, case when validated then 'PASS' else 'REVIEW' end, 'validated=' || validated
from constraint_state
union all
select 'function', object_name,
  case when security_definer and configured_path like '%search_path=pg_catalog, pg_temp%'
    and service_execute and not anon_execute and not auth_execute then 'PASS' else 'FAIL' end,
  'definer=' || security_definer || '; path=' || coalesce(configured_path, 'unset')
from function_state
union all
select 'trigger', object_name, case when trigger_status = 'enabled' then 'PASS' else 'FAIL' end, trigger_status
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
